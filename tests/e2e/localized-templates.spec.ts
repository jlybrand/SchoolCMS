import { expect, test, type Page } from '@playwright/test'

import { expectNoBlockingViolations } from './support/fixture-pages'
import { dropPost, makePost, type FixturePost } from './support/fixture-posts'

/**
 * EVERY TEMPLATE IN EVERY LANGUAGE (Phase 7 PR 6c; `06` §2.5, `08` §7) — the ten Tier 1 since 6b. The seed turns every Tier 1
 * language on with the fake engine (`[es] …`), so each public template is rendered in English and
 * all ten Tier 1 languages and checked for what a translation can break:
 *
 *   - `lang` and `dir` on `<html>` — Arabic right to left;
 *   - no sideways scrolling, on a desktop and on a phone — and none with every text 30% LONGER
 *     (translations run longer than English, Arabic and Portuguese most) or 30% SHORTER (CJK);
 *   - no critical or serious axe violation;
 *   - CJK: strict line breaking, no Latin word-breaking, the taller line height, and a font stack
 *     led by the language's own system faces;
 *   - not one web font downloaded — the CJK and Arabic stacks are system fonts, so a CJK page costs
 *     the LCP budget nothing more than English (`01` §6).
 *
 * No public component draws a directional icon (the calendar's month buttons are words), so there
 * is nothing to mirror; layout direction is held by logical properties (stylelint) and the
 * component axe gate in LTR and RTL.
 */

const LOCALES = ['en', 'es', 'zh-Hans', 'ko', 'pt', 'ar', 'fr', 'it', 'ru', 'tl', 'ja'] as const
type Locale = (typeof LOCALES)[number]

const prefixed = (locale: Locale, path: string) =>
  locale === 'en' ? path : `/${locale}${path === '/' ? '' : path}`

let post: FixturePost | null = null
let postPath = ''

test.use({ baseURL: `http://a.localhost:${Number(process.env.PORT ?? 3000)}` })

test.beforeAll(async () => {
  const admin = `http://localhost:${Number(process.env.PORT ?? 3000)}`
  post = await makePost(admin, { title: `Field day ${Date.now()}`, published: true })
  const { slug } = (await (await post.admin.get(`/api/posts/${post.id}?depth=0`)).json()) as {
    slug: string
  }
  postPath = `/news/${slug}`
})

test.afterAll(async () => {
  if (post) await dropPost(post)
})

const TEMPLATES: readonly { name: string; path: () => string }[] = [
  { name: 'the front page', path: () => '/' },
  { name: 'a page', path: () => '/about' },
  { name: 'a staff page', path: () => '/about/staff' },
  { name: 'the news list', path: () => '/news' },
  { name: 'an announcement', path: () => postPath },
  { name: 'search results', path: () => '/search?q=about' },
]

/** How far the page scrolls sideways, in pixels — 0 when nothing overflows. */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Every visible run of words, made `factor` times as long (repeating its own letters) or short. */
const resizeText = (page: Page, factor: number) =>
  page.evaluate((f) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const nodes: Text[] = []
    while (walker.nextNode()) {
      const node = walker.currentNode as Text
      const parent = node.parentElement
      if (!parent || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(parent.tagName)) continue
      if (/\p{L}/u.test(node.data)) nodes.push(node)
    }
    for (const node of nodes) {
      const text = node.data
      node.data =
        f >= 1
          ? text + text.slice(0, Math.ceil(text.length * (f - 1)))
          : text.slice(0, Math.max(1, Math.floor(text.length * f)))
    }
  }, factor)

for (const locale of LOCALES) {
  test.describe(`${locale}`, () => {
    for (const template of TEMPLATES) {
      test(`@a11y ${template.name}: direction, no sideways scroll at any text length, axe, no web fonts`, async ({
        page,
      }) => {
        const fonts: string[] = []
        page.on('response', (response) => {
          if (response.request().resourceType() === 'font') fonts.push(response.url())
        })
        const path = prefixed(locale, template.path())

        await page.setViewportSize({ width: 1280, height: 900 })
        const response = await page.goto(path)
        expect(response?.status(), path).toBe(200)
        const html = page.locator('html')
        await expect(html).toHaveAttribute('lang', locale)
        await expect(html).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr')
        expect(await sideways(page), `${path} on a desktop`).toBeLessThanOrEqual(0)
        await expectNoBlockingViolations(page, 'body')

        // A phone, then the words 30% longer, then 30% shorter.
        await page.setViewportSize({ width: 375, height: 800 })
        expect(await sideways(page), `${path} on a phone`).toBeLessThanOrEqual(0)
        await resizeText(page, 1.3)
        expect(await sideways(page), `${path} on a phone, words 30% longer`).toBeLessThanOrEqual(0)
        await page.reload()
        await resizeText(page, 0.7)
        expect(await sideways(page), `${path} on a phone, words 30% shorter`).toBeLessThanOrEqual(0)

        expect(fonts, 'web fonts downloaded').toEqual([])
      })
    }

    if (locale === 'zh-Hans' || locale === 'ko' || locale === 'ja') {
      test('CJK: strict line breaks, no Latin word-breaking, taller lines, its own faces first', async ({
        page,
      }) => {
        await page.goto(prefixed(locale, '/about'))
        const style = await page.evaluate(() => {
          const s = getComputedStyle(document.documentElement)
          return {
            lineBreak: s.lineBreak,
            wordBreak: s.wordBreak,
            lineHeight: parseFloat(s.lineHeight) / parseFloat(s.fontSize),
            fontFamily: s.fontFamily,
          }
        })
        expect(style.lineBreak).toBe('strict')
        expect(style.wordBreak).toBe('normal')
        expect(style.lineHeight).toBeCloseTo(1.8, 1)
        expect(style.fontFamily).toMatch(
          {
            'zh-Hans': /^system-ui, "PingFang SC"/,
            ko: /^system-ui, "Apple SD Gothic Neo"/,
            ja: /^system-ui, "Hiragino Sans"/,
          }[locale],
        )
      })
    }
  })
}
