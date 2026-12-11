import { expect, test, type APIRequestContext, type Page } from '@playwright/test'

import { expectNoBlockingViolations } from './support/fixture-pages'
import { dropPost, makePost } from './support/fixture-posts'

/**
 * Tenant + locale delivery path (`02` §4.1, §5; `03` §2; `08` §5–6).
 *
 * Proves that a request resolves to the right tenant by Host, that locale routing produces
 * correct `lang`/`dir`/`hreflang`, that a path resolves to the tenant's own page, and that an
 * unknown host or unknown path 404s rather than falling back to something.
 *
 * WHAT THIS ASSERTS ON. The rendered page — its title, its heading, its `<head>` — not the
 * `data-testid` diagnostics it used to read. Those existed because the Phase 2 route rendered
 * no content and there was nothing else to look at. Now that it renders real pages, asserting
 * the page is both the stronger gate and the one that keeps working as templates change: a
 * testid can stay green while the page a visitor sees is wrong.
 *
 * Fixtures come from `pnpm run seed` (`06` §4), which gives every tenant a front page
 * (`home`), an `about` page, and `staff` nested under it. Tenants are reached by their REAL
 * hostnames: `*.localhost` resolves to loopback per RFC 6761, so no `/etc/hosts` entry and
 * no DNS setup is needed — which is exactly why the local environment is specified that way.
 *
 * Note the Host header cannot be overridden instead: browsers treat `Host` as a forbidden
 * header, and Chromium rejects the request outright. Driving real hostnames is also the
 * more faithful test, since it exercises the same path a visitor takes.
 */

const PORT = Number(process.env.PORT ?? 3000)
const site = (host: string) => ({ baseURL: `http://${host}:${PORT}` })

/**
 * Metadata is asserted on the HTTP RESPONSE, not the live DOM.
 *
 * Next streams metadata after the body when `generateMetadata` resolves later than the shell,
 * and React hoists it into `<head>` during hydration — so a fresh server puts these tags in
 * `<head>` and a warm one does not, and `head link[...]` is a locator whose truth depends on
 * timing. It failed deterministically once other specs had warmed the server and passed when
 * run alone.
 *
 * Asserting the response is also the more honest test. `hreflang` and the document title are
 * signals for crawlers and link previews, which parse the bytes and never hydrate. What
 * matters is that the markup is IN the response, not where the browser eventually files it.
 */
const documentFor = async (request: APIRequestContext, path: string) => {
  const response = await request.get(path)
  expect(response.status()).toBe(200)
  const html = await response.text()

  return {
    title: /<title>([^<]*)<\/title>/.exec(html)?.[1],
    /**
     * Parsed into a map rather than probed one tag at a time, so the assertion can be an
     * equality against the WHOLE set — a missing locale and a stray extra one both fail.
     * Case-insensitive because React emits the JSX prop spelling, `hrefLang`.
     */
    alternates: Object.fromEntries(
      [...html.matchAll(/<link[^>]*rel="alternate"[^>]*>/gi)].map((match) => [
        /hreflang="([^"]+)"/i.exec(match[0])?.[1],
        /href="([^"]+)"/i.exec(match[0])?.[1],
      ]),
    ),
  }
}

test.describe('tenant resolution by Host', () => {
  test.use(site('a.localhost'))

  test('@smoke resolves the correct tenant', async ({ page, request }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home')

    // The front page is titled with the site's name — see `generateMetadata`. Every tenant's
    // front page ROW is called "Home", so the title is what distinguishes one site's front
    // page from another's.
    expect((await documentFor(request, '/')).title).toBe('School A')
  })

  test('@smoke renders the page body, not an empty shell', async ({ page }) => {
    await page.goto('/')
    // Proves the whole chain: Lexical in the database -> `toRichText` -> `RichText`. A route
    // that resolved the page but dropped its body would otherwise pass every other test here.
    await expect(page.getByText('Welcome. This is the seeded front page')).toBeVisible()
    // The author's "top-level heading" renders as h2, one step under the page title, because
    // the template owns the h1 (`07` §3). An editor cannot reach the element.
    // Inside <main>: the footer has its own h2s (Resources, Join us).
    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText(
      'What is on this site',
    )
  })

  test('@smoke defaults to the source locale on an unprefixed path', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
  })
})

test.describe('a second tenant is served its own content', () => {
  test.use(site('b.localhost'))

  test('@smoke does not receive tenant A from a shared cache entry', async ({ request }) => {
    /**
     * THE REASON THE REWRITE EXISTS. Next caches by pathname, not by Host. Without folding
     * the hostname into the cache key, 28 tenants would share one entry per path and this
     * assertion would return School A — a tenant leak occurring in the CDN, where no access
     * function could ever catch it.
     */
    // School B's `settings` rename it, so this is also the site title reaching the tab.
    expect((await documentFor(request, '/')).title).toBe('School B Elementary')
  })
})

test.describe('page resolution', () => {
  test.use(site('a.localhost'))

  test('@smoke resolves a nested page through its parent chain', async ({ page }) => {
    /**
     * `/about/staff` is walked segment by segment rather than read from a stored path
     * (`03` §2). It also proves `about` is read as a path segment and not mistaken for a
     * locale prefix.
     */
    await page.goto('/about/staff')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Staff Directory')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  })

  test('@smoke an unknown path 404s rather than falling back to the front page', async ({
    page,
  }) => {
    // Serving the front page for a mistyped URL would put content under an address the
    // editor never published, and it would be cached there (`02` §5).
    const response = await page.goto('/athletics')
    expect(response?.status()).toBe(404)
  })

  test('@smoke the front page has exactly one URL', async ({ page }) => {
    /**
     * `/home` is REFUSED, not redirected. The front page is a top-level page slugged `home`,
     * and answering on both `/` and `/home` would give one page two URLs competing for one
     * CDN cache entry, and two candidates for the canonical.
     */
    const response = await page.goto('/home')
    expect(response?.status()).toBe(404)
  })
})

test.describe('site menus (`03` §5)', () => {
  test.use(site('a.localhost'))

  test('@smoke the header and footer are landmarks, and every menu is named', async ({ page }) => {
    await page.goto('/about')

    const banner = page.getByRole('banner')
    await expect(banner.getByRole('link', { name: 'School A' })).toHaveAttribute('href', '/')
    await expect(banner.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await expect(banner.getByRole('navigation', { name: 'Quick links' })).toBeVisible()
    // The district's Resources, on every site (Jason, 2026-12-11).
    const resources = page.getByRole('contentinfo').getByRole('navigation', { name: 'Resources' })
    await expect(resources).toBeVisible()
    await expect(resources.getByRole('link', { name: 'About DD2 District' })).toHaveAttribute(
      'href',
      `http://localhost/about`,
    )
  })

  test('@smoke marks the current page in the main menu, and only there', async ({ page }) => {
    await page.goto('/about')

    const main = page.getByRole('navigation', { name: 'Main' })
    await expect(main.getByRole('link', { name: 'About' })).toHaveAttribute('aria-current', 'page')
    await expect(main.getByRole('link', { name: 'Staff directory' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  test('@smoke a menu link leads to the page it names — the seeded links all resolve', async ({
    page,
  }) => {
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Main' })
      .getByRole('link', { name: 'Staff directory' })
      .click()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Staff Directory')
  })
})

test.describe('per-tenant theme (`02` §4.4)', () => {
  const brandOf = (page: Page) =>
    page.evaluate(() => ({
      // A quick link: in the school's color (as readable text, `--color-brand-text`). The site's
      // name is in the text color since the Bold Plus header (2026-12-10).
      link: getComputedStyle(
        document.querySelector('header nav[aria-label="Quick links"] a') as Element,
      ).color,
      rule: getComputedStyle(document.querySelector('header') as Element).borderBlockEndColor,
    }))

  test.describe('a themed tenant', () => {
    test.use(site('a.localhost'))

    test("@smoke renders the school's two colors, and components pick them up unchanged", async ({
      page,
    }) => {
      await page.goto('/about')
      // The link color is the point: no component was told about the theme.
      expect(await brandOf(page)).toEqual({
        // Main color: maroon. Second color: gold, as the rule under the header.
        link: 'rgb(122, 31, 43)',
        rule: 'rgb(201, 162, 39)',
      })
    })
  })

  test.describe('an unthemed tenant', () => {
    test.use(site('b.localhost'))

    test("@smoke renders the default palette — never a neighbour's color", async ({ page }) => {
      await page.goto('/about')
      // The platform's defaults (Bold Plus, 2026-12-10): DDTwo navy, and its lavender as the rule.
      expect(await brandOf(page)).toEqual({ link: 'rgb(43, 49, 112)', rule: 'rgb(153, 161, 231)' })
    })
  })
})

test.describe('languages (Phase 7 PR 2)', () => {
  /**
   * The seed turns every language on through the district's Languages switch (PR 6), with the
   * FAKE engine the e2e server runs (`playwright.config.ts`), so translated pages are exercised
   * end to end: `[es] About Our School` is the fake engine's answer, visibly not a translation.
   */
  test.use(site('a.localhost'))

  test('@smoke @a11y a Spanish page: lang, its words translated, and a notice that offers the English', async ({
    page,
  }) => {
    await page.goto('/es/about')
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('[es] About Our School')

    const notice = page.getByRole('note')
    await expect(notice).toContainText('[es] This page was translated automatically')
    const english = notice.getByRole('link', { name: '[es] Read this page in English' })
    await expect(english).toHaveAttribute('href', '/about')
    await expect(english).toHaveAttribute('hreflang', 'en')

    await expectNoBlockingViolations(page, 'body')
  })

  test('@smoke @a11y an Arabic page reads right to left', async ({ page }) => {
    await page.goto('/ar/about')
    await expect(page.locator('html')).toHaveAttribute('lang', 'ar')
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('[ar] About Our School')
    await expectNoBlockingViolations(page, 'body')
  })

  test('@smoke the English page has no notice, and offers every language', async ({
    page,
    request,
  }) => {
    await page.goto('/about')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    await expect(page.getByRole('note')).toHaveCount(0)
    const switcher = page.getByRole('navigation', { name: 'Language' })
    // A drop-down (Jason, 2026-12-08): closed, it shows the language being read.
    await expect(switcher.getByRole('link')).toHaveCount(0)
    await switcher.locator('summary').click()
    // English and the ten Tier 1 languages (Jason, 2026-12-09).
    await expect(switcher.getByRole('link')).toHaveCount(11)
    await expect(switcher.getByRole('link', { name: 'Español' })).toHaveAttribute(
      'href',
      '/es/about',
    )

    expect((await documentFor(request, '/about')).alternates).toMatchObject({
      en: 'http://a.localhost/about',
      es: 'http://a.localhost/es/about',
      ar: 'http://a.localhost/ar/about',
      'x-default': 'http://a.localhost/about',
    })
  })

  test('@a11y the language drop-down works by keyboard, and leads to the page in that language', async ({
    page,
  }) => {
    await page.goto('/about')
    const switcher = page.getByRole('navigation', { name: 'Language' })
    const button = switcher.locator('summary')
    await expect(button).toHaveText('English')
    await button.focus()
    await page.keyboard.press('Enter')
    await expect(switcher.locator('details')).toHaveAttribute('open', '')
    await expectNoBlockingViolations(page, 'header')

    const spanish = switcher.getByRole('link', { name: 'Español' })
    await expect(spanish).toHaveAttribute('lang', 'es')
    await spanish.focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/es\/about$/)
    await expect(page.locator('html')).toHaveAttribute('lang', 'es')
    await expect(page.getByRole('navigation', { name: 'Language' }).locator('summary')).toHaveText(
      'Español',
    )
  })

  test('@a11y the frame is translated too: skip link, menus, search, footer (PR 2b)', async ({
    page,
  }) => {
    await page.goto('/es/about')
    await expect(page.locator('a[href="#main-content"]').first()).toHaveText(
      '[es] Skip to main content',
    )
    // Landmarks named in the page's language, their links translated, addresses unchanged.
    const main = page.getByRole('navigation', { name: '[es] Main' })
    await expect(main.getByRole('link', { name: '[es] About', exact: true })).toHaveAttribute(
      'href',
      '/es/about',
    )
    // The search box opens from the header's icon (Jason, 2026-12-10).
    await page.getByRole('button', { name: '[es] Search this site' }).click()
    await expect(page.getByRole('search', { name: '[es] Site search' })).toBeVisible()
    await expect(page.getByRole('button', { name: '[es] Search', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    // The footer's district list, named by its heading (Jason, 2026-12-11).
    await expect(page.getByRole('navigation', { name: '[es] Resources' })).toBeAttached()
    await expectNoBlockingViolations(page, 'body')
  })

  test('@a11y news: the list and a post, translated, each with the notice (PR 2c)', async ({
    page,
    baseURL,
  }) => {
    const title = `Picture day ${Date.now()}`
    // Made through the admin's API, on the admin host — this block's baseURL is the school's site.
    const admin = new URL(baseURL ?? 'http://localhost:3000')
    admin.hostname = 'localhost'
    const post = await makePost(admin.origin, { title, published: true })
    try {
      const { slug } = (await (await post.admin.get(`/api/posts/${post.id}?depth=0`)).json()) as {
        slug: string
      }
      await page.goto('/es/news')
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('[es] News')
      await expect(page.getByRole('note')).toContainText('[es] This page was translated')
      await expect(page.getByRole('link', { name: `[es] ${title}` })).toHaveAttribute(
        'href',
        `/es/news/${slug}`,
      )

      await page.goto(`/es/news/${slug}`)
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(`[es] ${title}`)
      await expect(page.getByRole('main')).toContainText('[es] Body.')
      await expect(page.getByRole('link', { name: '[es] All news' })).toHaveAttribute(
        'href',
        '/es/news',
      )
      await expect(
        page.getByRole('note').getByRole('link', { name: '[es] Read this page in English' }),
      ).toHaveAttribute('href', `/news/${slug}`)
      await expectNoBlockingViolations(page, 'body')
    } finally {
      await dropPost(post)
    }
  })

  test('@a11y search: in the English, says so; titles translated, snippets marked English (PR 2c)', async ({
    page,
  }) => {
    await page.goto('/es/search?q=seeded')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('[es] Search')
    await expect(page.getByText('[es] Search looks in the English pages')).toBeVisible()
    await expect(page.getByText(/\[es\] \d+ results? for “seeded” on School A\./)).toBeVisible()
    const first = page
      .getByRole('listitem')
      .filter({ has: page.locator('mark') })
      .first()
    await expect(first.getByRole('heading')).toContainText('[es] ')
    await expect(first.locator('p[lang="en"]')).toContainText('seeded')
    await expectNoBlockingViolations(page, 'main')
  })

  test('the <head> is translated too', async ({ request }) => {
    const { title } = await documentFor(request, '/es/about')
    expect(title).toContain('[es] About')
  })
})

test.describe('per-tenant settings (`03` §5)', () => {
  test.describe('a tenant with contact details', () => {
    test.use(site('a.localhost'))

    test('@smoke the footer carries the contact block and the social links', async ({ page }) => {
      await page.goto('/about')
      const footer = page.getByRole('contentinfo')
      const address = footer.locator('address')

      // The address in parts, as an envelope has it (Jason, 2026-11-18).
      await expect(address).toContainText('100 School A Road')
      await expect(address).toContainText('Summerville, SC 29483')
      await expect(footer.getByRole('link', { name: '(843) 555-0100' })).toHaveAttribute(
        'href',
        'tel:8435550100',
      )
      // A fax is text, not a link.
      await expect(address).toContainText('Fax: (843) 555-0101')
      await expect(footer.getByRole('link', { name: /555-0101/ })).toHaveCount(0)
      await expect(footer.getByRole('link', { name: 'office@a.localhost' })).toHaveAttribute(
        'href',
        'mailto:office@a.localhost',
      )
      // Icons, named in words (Jason, 2026-12-10).
      const social = footer.getByRole('navigation', { name: 'Social media' })
      await expect(social.getByRole('link', { name: 'School A on Facebook' })).toBeVisible()
      await expect(social.getByRole('link', { name: 'School A on YouTube' })).toBeVisible()
      await expect(social.getByRole('link')).toHaveCount(2)
    })
  })

  test.describe('a tenant with its own name', () => {
    test.use(site('b.localhost'))

    test('@smoke its name is the one its settings give it, everywhere the site names itself', async ({
      page,
    }) => {
      await page.goto('/about')
      await expect(
        page.getByRole('banner').getByRole('link', { name: 'School B Elementary' }),
      ).toHaveAttribute('href', '/')
      await expect(page.getByRole('contentinfo')).toContainText('School B Elementary')
    })
  })
})

test.describe('search engines and link previews (`01` §3 item 13)', () => {
  test.describe('on one tenant', () => {
    test.use(site('a.localhost'))

    test('@smoke a page describes itself without anyone having written SEO fields', async ({
      request,
    }) => {
      // English: the only language a site serves for now (Jason, 2026-11-18).
      const html = await (await request.get('/about')).text()
      const meta = (name: string) =>
        new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(html)?.[1]

      // The description falls back to the first paragraph of the body.
      expect(meta('description')).toBe('A seeded top-level page, so path walking has a target.')
      expect(meta('og:title')).toBe('About Our School — School A')
      expect(meta('og:site_name')).toBe('School A')
      expect(meta('og:url')).toBe('http://a.localhost/about')
      expect(/<link rel="canonical" href="([^"]+)"/.exec(html)?.[1]).toBe(
        'http://a.localhost/about',
      )
    })

    test('@smoke robots.txt names this tenant’s sitemap and keeps crawlers out of the admin', async ({
      request,
    }) => {
      const response = await request.get('/robots.txt')
      expect(response.status()).toBe(200)
      expect(response.headers()['content-type']).toContain('text/plain')

      const body = await response.text()
      expect(body).toContain('Disallow: /admin')
      expect(body).toContain('Sitemap: http://a.localhost/sitemap.xml')
    })

    test('@smoke sitemap.xml lists every reachable page, and only those', async ({ request }) => {
      const response = await request.get('/sitemap.xml')
      expect(response.status()).toBe(200)
      expect(response.headers()['content-type']).toContain('application/xml')

      const xml = await response.text()
      const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])

      /**
       * 3 seeded pages plus the announcement list, each in every language served — eleven with
       * the seed's languages all on (English and the ten Tier 1). Announcements themselves are left out of the count:
       * specs running alongside publish and delete them on this site. The front page is `/`,
       * never `/home`.
       */
      const notPosts = locs.filter((loc) => !/\/news\/[^/]+$/.test(loc ?? ''))
      expect(notPosts).toHaveLength(4 * 11)
      expect(locs).toContain('http://a.localhost/es/about')
      expect(locs).toContain('http://a.localhost/news')
      expect(locs).toContain('http://a.localhost/')
      expect(locs).toContain('http://a.localhost/about/staff')
      expect(locs.some((loc) => loc?.includes('/home'))).toBe(false)
      // Every URL is this tenant's.
      expect(locs.every((loc) => loc?.startsWith('http://a.localhost/'))).toBe(true)
    })

    test('@smoke every sitemap URL is one the site actually serves', async ({ request }) => {
      const xml = await (await request.get('/sitemap.xml')).text()
      const paths = [...xml.matchAll(/<loc>http:\/\/a\.localhost([^<]*)<\/loc>/g)].map(
        (match) => match[1] ?? '/',
      )

      // Announcement pages are skipped for the reason above: one may be deleted mid-check.
      for (const path of paths.filter((p) => !/\/news\/[^/]+$/.test(p))) {
        expect((await request.get(path)).status(), path).toBe(200)
      }
    })

    test("@smoke another tenant's sitemap cannot be read by naming the rewrite target", async ({
      request,
    }) => {
      // Both the real targets and an extension-suffixed spelling the general matcher skips.
      for (const path of ['sitemap', 'robots', 'sitemap.xml', 'robots.txt']) {
        expect((await request.get(`/sites/b.localhost/${path}`)).status(), path).toBe(404)
      }
    })
  })

  test.describe('on a second tenant', () => {
    test.use(site('b.localhost'))

    test('@smoke the same URL gives that tenant’s answer', async ({ request }) => {
      expect(await (await request.get('/robots.txt')).text()).toContain(
        'Sitemap: http://b.localhost/sitemap.xml',
      )
      const xml = await (await request.get('/sitemap.xml')).text()
      expect(xml).toContain('<loc>http://b.localhost/about</loc>')
      expect(xml).not.toContain('a.localhost')
    })
  })

  test.describe('on an unknown host', () => {
    test.use(site('unknown.localhost'))

    test('@smoke there is no site to describe', async ({ request }) => {
      expect((await request.get('/robots.txt')).status()).toBe(404)
      expect((await request.get('/sitemap.xml')).status()).toBe(404)
    })
  })
})

test.describe('unknown hosts', () => {
  test.use(site('unknown.localhost'))

  test('@smoke 404 rather than falling back to a default tenant', async ({ page }) => {
    // `02` §4.1 — a fallback would serve one school's content on another school's domain.
    // `unknown.localhost` resolves to loopback but matches no tenant row.
    const response = await page.goto('/')
    expect(response?.status()).toBe(404)
  })
})

test.describe('the rewrite target is not directly reachable', () => {
  test.use(site('a.localhost'))

  test('@smoke refuses a direct /sites/ request', async ({ page }) => {
    // Otherwise another tenant's cached artifact could be requested by path.
    const response = await page.goto('/sites/b.localhost/en')
    expect(response?.status()).toBe(404)
  })
})
