// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import type { ContactBlock, MenuLink, QuickLink, SchoolGroup, SocialLink } from '@/content/types'

import { renderComponent } from '../../helpers/render'

/**
 * The header and footer (`03` §5, `07` §3).
 *
 * Semantics only — landmarks, names, the current-page marker, locale prefixes. Contrast,
 * focus appearance and RTL mirroring are checked where a layout engine exists, by the
 * Storybook axe gate over these components' stories.
 */

const link = (label: string, href: string, newTab = false): MenuLink => ({
  id: label,
  label,
  href,
  newTab,
})

const primary = [link('About', '/about'), link('Calendar', '/calendar')]
const utility = [link('Staff email', 'https://outlook.office.com', true)]
const footer = [link('Contact', '/contact'), link('Call the office', 'tel:+18435550100')]

describe('SiteHeader', () => {
  describe('the primary logo (Jason, 2026-11-18)', () => {
    const logo = {
      src: '/api/resources/file/logo.png',
      srcSet: '',
      width: 200,
      height: 80,
      alt: 'Dakota District 2',
    }

    it('sits inside the link home, beside the name, which alone names the link', () => {
      const { getByRole, container } = renderComponent(
        <SiteHeader
          siteName="School A"
          logo={logo}
          primary={primary}
          utility={utility}
          currentPath="/"
          locale="en"
          locales={['en']}
        />,
      )
      const home = getByRole('link', { name: 'School A' })
      const img = home.querySelector('img')
      expect(img?.getAttribute('src')).toBe('/api/resources/file/logo.png')
      // The name is right beside it, in the same link: the logo's own alt would be read twice.
      expect(img?.getAttribute('alt')).toBe('')
      expect(container.querySelectorAll('header img')).toHaveLength(1)
    })

    it('no logo: the name alone', () => {
      const { container } = renderComponent(
        <SiteHeader
          siteName="School A"
          logo={null}
          primary={primary}
          utility={utility}
          currentPath="/"
          locale="en"
          locales={['en']}
        />,
      )
      expect(container.querySelector('header img')).toBeNull()
    })
  })

  it('is the banner landmark, holding the site name as a link home', () => {
    const { getByRole } = renderComponent(
      <SiteHeader
        siteName="School A"
        primary={primary}
        utility={utility}
        currentPath="/"
        locale="en"
        locales={['en']}
      />,
    )

    const banner = getByRole('banner')
    const home = getByRole('link', { name: 'School A' })
    expect(banner.contains(home)).toBe(true)
    expect(home.getAttribute('href')).toBe('/')
  })

  /**
   * Site search (2026-11-16, Phase 6 D): in every header — since 2026-12-10 behind a search icon
   * that opens it over the page (Jason), a GET form to the results page.
   */
  it('opens a named search landmark that sends the words to /search, in the visitor’s language', () => {
    const header = (locale: string) =>
      renderComponent(
        <SiteHeader
          siteName="School A"
          primary={primary}
          utility={[]}
          currentPath="/"
          locale={locale}
          locales={['en', 'es']}
        />,
      )
    const { getByRole, getAllByRole } = header('en')
    // The icon: a button named for what it does, announcing that it opens a dialog.
    const openers = getAllByRole('button', { name: 'Search this site', hidden: true })
    expect(openers.length).toBe(2) // the phone's and the wide screen's — CSS shows one
    for (const opener of openers) expect(opener.getAttribute('aria-haspopup')).toBe('dialog')
    // The overlay it opens holds the form — closed until then, so hidden.
    const search = getByRole('search', { name: 'Site search', hidden: true })
    expect(getByRole('banner').contains(search)).toBe(true)
    expect(search.closest('dialog')).not.toBeNull()
    expect(search.getAttribute('action')).toBe('/search')
    expect(search.getAttribute('method')).toBe('get')
    const field = getByRole('searchbox', { name: 'Search this site', hidden: true })
    expect(field.getAttribute('name')).toBe('q')
    expect(getByRole('button', { name: 'Search', hidden: true })).toBeTruthy()
    const spanish = header('es').container.querySelector('form[role="search"]')
    expect(spanish?.getAttribute('action')).toBe('/es/search')
  })

  it('a phone’s hamburger, named Menu, discloses the menu panel right after its controls', () => {
    const { getByRole } = renderComponent(
      <SiteHeader
        siteName="School A"
        primary={primary}
        utility={utility}
        currentPath="/"
        locale="en"
        locales={['en']}
      />,
    )
    const menu = getByRole('button', { name: 'Menu' })
    expect(menu.getAttribute('aria-expanded')).toBe('false')
    const panel = document.getElementById(menu.getAttribute('aria-controls') ?? '')
    expect(panel).not.toBeNull()
    // The hamburger, then the panel (Jason, 2026-12-10).
    expect(menu.parentElement?.nextElementSibling).toBe(panel)
    // The phone's search icon waits at the top of the open menu (Jason, 2026-12-11).
    const phoneSearch = panel?.querySelector(
      '[data-placement="phone"][aria-label="Search this site"]',
    )
    expect(phoneSearch).not.toBeNull()
  })

  describe('the Our schools quick link (Jason, 2026-12-10)', () => {
    const groups: SchoolGroup[] = [
      {
        level: 'elementary',
        schools: [{ id: '1', name: 'Beech Hill Elementary', href: 'https://bhe.example.org/' }],
      },
      {
        level: 'middle',
        schools: [{ id: '2', name: 'Alston Middle', href: 'https://ams.example.org/' }],
      },
      { level: 'other', schools: [{ id: '3', name: 'Unsorted', href: 'https://u.example.org/' }] },
    ]
    const quick: QuickLink[] = [...utility, { kind: 'schools', id: 's', label: 'Our schools' }]
    const header = (schools: SchoolGroup[]) =>
      renderComponent(
        <SiteHeader
          siteName="DDTwo"
          primary={primary}
          utility={quick}
          schools={schools}
          currentPath="/"
          locale="en"
          locales={['en']}
        />,
      )

    it('is a button among the quick links that opens a dialog, in its place', () => {
      const { getByRole } = header(groups)
      const nav = getByRole('navigation', { name: 'Quick links' })
      const items = [...nav.querySelectorAll('li')].map((li) => li.textContent)
      expect(items).toEqual(['Staff email (opens in a new window)', 'Our schools'])
      const opener = getByRole('button', { name: 'Our schools' })
      expect(nav.contains(opener)).toBe(true)
      expect(opener.getAttribute('aria-haspopup')).toBe('dialog')
    })

    it('opens a dialog named for the link, the schools under a heading per level, as links', () => {
      const { getByRole } = header(groups)
      // jsdom gives a closed <dialog> no role; find it by its title, and check that names it.
      const title = getByRole('heading', { level: 2, name: 'Our schools', hidden: true })
      const dialog = title.closest('dialog') as HTMLDialogElement
      expect(dialog.getAttribute('aria-labelledby')).toBe(title.id)
      const headings = [...dialog.querySelectorAll('h3')].map((h) => h.textContent)
      expect(headings).toEqual(['Elementary schools', 'Middle schools', 'Other schools'])
      const school = getByRole('link', { name: 'Alston Middle', hidden: true })
      expect(dialog.contains(school)).toBe(true)
      expect(school.getAttribute('href')).toBe('https://ams.example.org/')
      // A dialog title is h2; levels sit under it.
      expect(dialog.querySelector('h2')?.textContent).toBe('Our schools')
    })

    it('with no schools to list, the link is not shown at all — a button to an empty dialog is a dead end', () => {
      const { queryByRole } = header([])
      expect(queryByRole('button', { name: 'Our schools' })).toBeNull()
      expect(queryByRole('heading', { name: 'Our schools', hidden: true })).toBeNull()
    })
  })

  it('the second line: under the name on a wide screen, at the top of the phone menu; a link to the district only when it has one', () => {
    const withLine = (href: string | null) =>
      renderComponent(
        <SiteHeader
          siteName="School A"
          secondLine={{ text: 'A DDTwo School', href }}
          primary={primary}
          utility={[]}
          currentPath="/"
          locale="en"
          locales={['en']}
        />,
      )
    const linked = withLine('https://ddtwo.example.org')
    // Two copies, one per layout — CSS shows the one that sits in order (Jason, 2026-12-11).
    const copies = linked.getAllByRole('link', { name: 'A DDTwo School' })
    expect(
      copies.map((a) => a.closest('[data-placement]')?.getAttribute('data-placement')),
    ).toEqual(['desktop', 'phone'])
    for (const a of copies) expect(a.getAttribute('href')).toBe('https://ddtwo.example.org')
    // The phone's copy opens with the menu: it is in the panel the hamburger controls.
    const menu = linked.getByRole('button', { name: 'Menu' })
    const panel = document.getElementById(menu.getAttribute('aria-controls') ?? '')
    expect(panel?.contains(copies[1] ?? null)).toBe(true)
    expect(panel?.contains(copies[0] ?? null)).toBe(false)
    linked.unmount()
    const plain = withLine(null)
    for (const text of plain.getAllByText('A DDTwo School')) expect(text.closest('a')).toBeNull()
  })

  it('a school’s level is its own element — the phone puts it on a line — and the name still reads whole', () => {
    const { getByRole } = renderComponent(
      <SiteHeader
        siteName="Summerville High School"
        primary={[]}
        utility={[]}
        currentPath="/"
        locale="en"
        locales={['en']}
      />,
    )
    const home = getByRole('link', { name: 'Summerville High School' })
    expect(home.querySelector('span span span')?.textContent).toBe('High School')
  })

  it('the site name is NOT a heading — the page title is the only h1 (`07` §3)', () => {
    const { queryAllByRole } = renderComponent(
      <SiteHeader
        siteName="School A"
        primary={primary}
        utility={[]}
        currentPath="/"
        locale="en"
        locales={['en']}
      />,
    )
    expect(queryAllByRole('heading')).toEqual([])
  })

  it('names each navigation landmark distinctly', () => {
    const { getByRole } = renderComponent(
      <SiteHeader
        siteName="School A"
        primary={primary}
        utility={utility}
        currentPath="/"
        locale="en"
        locales={['en']}
      />,
    )

    expect(getByRole('navigation', { name: 'Main' })).toBeTruthy()
    expect(getByRole('navigation', { name: 'Quick links' })).toBeTruthy()
  })

  it('renders no landmark for an empty menu — an empty <nav> is a dead end in the landmark list', () => {
    const { queryAllByRole, getByRole } = renderComponent(
      <SiteHeader
        siteName="School A"
        primary={[]}
        utility={[]}
        currentPath="/"
        locale="en"
        locales={['en']}
      />,
    )

    expect(queryAllByRole('navigation')).toEqual([])
    // A brand-new tenant still gets a header with its name in it.
    expect(getByRole('link', { name: 'School A' })).toBeTruthy()
  })

  it('marks the current page, and only the current page', () => {
    const { getByRole } = renderComponent(
      <SiteHeader
        siteName="School A"
        primary={primary}
        utility={[]}
        currentPath="/about"
        locale="en"
        locales={['en']}
      />,
    )

    expect(getByRole('link', { name: 'About' }).getAttribute('aria-current')).toBe('page')
    expect(getByRole('link', { name: 'Calendar' }).getAttribute('aria-current')).toBeNull()
  })

  it('does not mark a parent as the current page — /about is not /about/staff', () => {
    const { getByRole } = renderComponent(
      <SiteHeader
        siteName="School A"
        primary={primary}
        utility={[]}
        currentPath="/about/staff"
        locale="en"
        locales={['en']}
      />,
    )
    expect(getByRole('link', { name: 'About' }).getAttribute('aria-current')).toBeNull()
  })

  it('prefixes site paths with the locale, and leaves every other destination alone', () => {
    const { getByRole } = renderComponent(
      <SiteHeader
        siteName="School A"
        primary={primary}
        utility={utility}
        currentPath="/about"
        locale="es"
        locales={['en', 'es']}
      />,
    )

    expect(getByRole('link', { name: 'School A' }).getAttribute('href')).toBe('/es')
    expect(getByRole('link', { name: 'About' }).getAttribute('href')).toBe('/es/about')
    // Still the current page: the comparison is on the page's path, not the prefixed href.
    expect(getByRole('link', { name: 'About' }).getAttribute('aria-current')).toBe('page')
    expect(getByRole('link', { name: /Staff email/ }).getAttribute('href')).toBe(
      'https://outlook.office.com',
    )
  })

  it('announces a new tab and couples rel to target, through Link', () => {
    const { getByRole } = renderComponent(
      <SiteHeader
        siteName="School A"
        primary={[]}
        utility={utility}
        currentPath="/"
        locale="en"
        locales={['en']}
      />,
    )

    const staffEmail = getByRole('link', { name: /Staff email.*opens in a new window/i })
    expect(staffEmail.getAttribute('target')).toBe('_blank')
    expect(staffEmail.getAttribute('rel')).toBe('noopener noreferrer')
  })

  describe('language switcher (`08` §6)', () => {
    const header = (locales: string[], locale = 'en', currentPath = '/about') =>
      renderComponent(
        <SiteHeader
          siteName="School A"
          primary={primary}
          utility={utility}
          currentPath={currentPath}
          locale={locale}
          locales={locales}
        />,
      )

    /**
     * It is site chrome, not page content: a visitor who cannot read the page has to find it
     * without reading the page, so it sits in the banner with the other ways around the site.
     */
    it('is a named navigation landmark inside the banner', () => {
      const { getByRole } = header(['en', 'es'])
      expect(getByRole('banner').contains(getByRole('navigation', { name: 'Language' }))).toBe(true)
    })

    it('lists each language in its own script, with lang and hreflang, pointing at this page', () => {
      const { getByRole } = header(['en', 'es', 'ar'])
      const nav = getByRole('navigation', { name: 'Language' })

      const links = [...nav.querySelectorAll('a')].map((a) => ({
        text: a.textContent,
        href: a.getAttribute('href'),
        lang: a.getAttribute('lang'),
        hrefLang: a.getAttribute('hreflang'),
      }))
      expect(links).toEqual([
        { text: 'English', href: '/about', lang: 'en', hrefLang: 'en' },
        { text: 'Español', href: '/es/about', lang: 'es', hrefLang: 'es' },
        { text: 'العربية', href: '/ar/about', lang: 'ar', hrefLang: 'ar' },
      ])
    })

    it('marks the language being read as current, and only that one', () => {
      const { getByRole } = header(['en', 'es'], 'es')
      const nav = getByRole('navigation', { name: 'Language' })
      expect(nav.querySelector('[aria-current]')?.textContent).toBe('Español')
      expect(nav.querySelectorAll('[aria-current]')).toHaveLength(1)
    })

    /**
     * A drop-down (Jason, 2026-12-08): a button showing the language being read opens the list.
     * `<details>`/`<summary>` — a button to assistive technology, expanded or collapsed, working
     * by keyboard and with no JavaScript. Not a <select> that navigates on change (WCAG 3.2.2).
     */
    it('is a drop-down: a closed button naming the language being read, in its own script', () => {
      const { getByRole } = header(['en', 'es', 'ar'], 'es')
      const nav = getByRole('navigation', { name: 'Language' })
      const details = nav.querySelector('details')
      expect(details).not.toBeNull()
      expect(details!.open).toBe(false)
      const summary = details!.querySelector('summary')!
      expect(summary.textContent).toBe('Español')
      expect(summary.querySelector('[lang]')?.getAttribute('lang')).toBe('es')
      // The list is inside it.
      expect(details!.querySelectorAll('a')).toHaveLength(3)
    })

    it('has no <select> — changing one must not change the page by itself (WCAG 3.2.2)', () => {
      const { getByRole } = header(['en', 'es'])
      expect(getByRole('navigation', { name: 'Language' }).querySelector('select')).toBeNull()
    })

    it('renders nothing for a site with one language — one language is not a choice', () => {
      const { queryByRole } = header(['en'])
      expect(queryByRole('navigation', { name: 'Language' })).toBeNull()
    })
  })
})

describe('SiteFooter', () => {
  it('is the contentinfo landmark; the district’s links are a navigation named by its Resources heading', () => {
    const { getByRole } = renderComponent(
      <SiteFooter siteName="School A" links={footer} currentPath="/" locale="en" />,
    )

    const contentinfo = getByRole('contentinfo')
    const nav = getByRole('navigation', { name: 'Resources' })
    expect(contentinfo.contains(nav)).toBe(true)
    expect(getByRole('heading', { level: 2, name: 'Resources' }).closest('nav')).toBe(nav)
    expect(contentinfo.textContent).toContain('School A')
  })

  it('marks a link that opens a new tab with an arrow, and says so in words', () => {
    const { getByRole } = renderComponent(
      <SiteFooter
        siteName="School A"
        links={[link('Submit a tech ticket', 'https://help.example.org', true)]}
        currentPath="/"
        locale="en"
      />,
    )
    const ticket = getByRole('link', { name: /Submit a tech ticket/ })
    expect(ticket.getAttribute('target')).toBe('_blank')
    expect(ticket.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
  })

  it('renders no navigation landmark when it has no links', () => {
    const { queryAllByRole, getByRole } = renderComponent(
      <SiteFooter siteName="School A" links={[]} currentPath="/" locale="en" />,
    )
    expect(queryAllByRole('navigation')).toEqual([])
    expect(getByRole('contentinfo')).toBeTruthy()
  })

  it('leaves tel: and mailto: destinations unprefixed in a non-English locale', () => {
    const { getByRole } = renderComponent(
      <SiteFooter siteName="School A" links={footer} currentPath="/" locale="ar" />,
    )
    expect(getByRole('link', { name: 'Contact' }).getAttribute('href')).toBe('/ar/contact')
    expect(getByRole('link', { name: 'Call the office' }).getAttribute('href')).toBe(
      'tel:+18435550100',
    )
  })

  describe('contact block and social links (`03` §5)', () => {
    const contact: ContactBlock = {
      address: ['123 Main Street', 'Summerville, SC 29483'],
      phone: { text: '(843) 555-0100', href: 'tel:8435550100' },
      fax: '(843) 555-0101',
      email: { text: 'office@dd2.example', href: 'mailto:office@dd2.example' },
    }
    const social: SocialLink[] = [
      { id: 's1', platform: 'facebook', label: 'Facebook', href: 'https://www.facebook.com/dd2' },
    ]

    /**
     * "123 Main Street" on an Arabic page read "Main Street 123" (Jason saw it, 2026-12-08): the
     * bidi algorithm moves a line's leading number. Each line is isolated in a <bdi>, which keeps
     * its own direction inside the page's (`08` §7).
     */
    it('isolates each address line, so its numbers stay where they are on a right-to-left page', () => {
      const { container } = renderComponent(
        <SiteFooter siteName="School A" links={[]} contact={contact} currentPath="/" locale="ar" />,
      )
      const lines = [...container.querySelectorAll('address bdi')].map((el) => el.textContent)
      expect(lines).toEqual(['123 Main Street', 'Summerville, SC 29483'])
    })

    it('renders the address as an <address>, one line per line, with dialable and mailable links', () => {
      const { container, getByRole } = renderComponent(
        <SiteFooter siteName="School A" links={[]} contact={contact} currentPath="/" locale="ar" />,
      )

      const address = container.querySelector('address')
      expect(address?.textContent).toContain('123 Main Street')
      expect(address?.textContent).toContain('Summerville, SC 29483')
      // Never locale-prefixed: neither is a path on this site.
      expect(getByRole('link', { name: '(843) 555-0100' }).getAttribute('href')).toBe(
        'tel:8435550100',
      )
      expect(getByRole('link', { name: 'office@dd2.example' }).getAttribute('href')).toBe(
        'mailto:office@dd2.example',
      )
    })

    it('a fax number is labelled, and text, not a link: nothing dials a fax from a page', () => {
      const { container, queryByRole } = renderComponent(
        <SiteFooter siteName="School A" links={[]} contact={contact} currentPath="/" locale="en" />,
      )
      const fax = [...container.querySelectorAll('address span')].find((el) =>
        el.textContent?.startsWith('Fax'),
      )
      expect(fax?.textContent).toBe('Fax: (843) 555-0101')
      expect(queryByRole('link', { name: /555-0101/ })).toBeNull()
      // Its digits kept left-to-right on a right-to-left page, as the phone's are.
      expect(fax?.querySelector('[dir="ltr"]')?.textContent).toBe('(843) 555-0101')
    })

    it('a fax alone is still contact details', () => {
      const { container } = renderComponent(
        <SiteFooter
          siteName="School A"
          links={[]}
          contact={{ address: [], phone: null, fax: '(843) 555-0101', email: null }}
          currentPath="/"
          locale="en"
        />,
      )
      expect(container.querySelector('address')?.textContent).toContain('Fax: (843) 555-0101')
    })

    it('keeps a phone number and an email address left-to-right on a right-to-left page', () => {
      const { getByRole } = renderComponent(
        <SiteFooter siteName="School A" links={[]} contact={contact} currentPath="/" locale="ar" />,
      )
      // Without it the bidi algorithm reorders "(843) 555-0100" into something undialable.
      expect(getByRole('link', { name: '(843) 555-0100' }).closest('[dir="ltr"]')).not.toBeNull()
    })

    it('renders no <address> for an empty contact block', () => {
      const { container } = renderComponent(
        <SiteFooter
          siteName="School A"
          links={[]}
          contact={{ address: [], phone: null, fax: null, email: null }}
          currentPath="/"
          locale="en"
        />,
      )
      expect(container.querySelector('address')).toBeNull()
    })

    it('names the social links as their own landmark, and renders none when there are none', () => {
      const { getByRole, queryByRole, rerender } = renderComponent(
        <SiteFooter
          siteName="School A"
          links={footer}
          social={social}
          currentPath="/"
          locale="es"
        />,
      )

      const nav = getByRole('navigation', { name: 'Social media' })
      expect(nav.querySelector('a')?.getAttribute('href')).toBe('https://www.facebook.com/dd2')
      // An icon only (Jason, 2026-12-10): the link is named in words, the drawing silent.
      const facebook = getByRole('link', { name: 'School A on Facebook' })
      expect(facebook.textContent).toBe('')
      expect(facebook.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')

      rerender(<SiteFooter siteName="School A" links={footer} currentPath="/" locale="es" />)
      expect(queryByRole('navigation', { name: 'Social media' })).toBeNull()
    })
  })

  it('labels the address Visit us and the phone, fax and email Contact us, in one <address>', () => {
    const { container } = renderComponent(
      <SiteFooter
        siteName="School A"
        links={[]}
        contact={{
          address: ['1 Elm St'],
          phone: { text: '(843) 555-0100', href: 'tel:8435550100' },
          fax: null,
          email: null,
        }}
        currentPath="/"
        locale="en"
      />,
    )
    const labels = [...container.querySelectorAll('address strong')].map((el) => el.textContent)
    expect(labels).toEqual(['Visit us', 'Contact us'])
    expect(container.querySelectorAll('address')).toHaveLength(1)
  })

  it('every platform has a drawing, ParentSquare included', () => {
    const platforms = ['facebook', 'instagram', 'x', 'youtube', 'linkedin', 'parentsquare'] as const
    const { getAllByRole } = renderComponent(
      <SiteFooter
        siteName="DDTwo"
        links={[]}
        social={platforms.map((platform) => ({
          id: platform,
          platform,
          label: platform,
          href: `https://${platform}.example.org/`,
        }))}
        currentPath="/"
        locale="en"
      />,
    )
    const links = getAllByRole('link')
    expect(links).toHaveLength(6)
    for (const a of links) expect(a.querySelector('svg path, svg rect, svg circle')).not.toBeNull()
  })

  it('the secondary logo sits beside the name, silent — the name beside it says it (Jason, 2026-12-11)', () => {
    const { container } = renderComponent(
      <SiteFooter
        siteName="Summerville High School"
        secondaryLogo={{ src: '/shs.png', srcSet: '', width: 80, height: 80, alt: 'SHS' }}
        links={[]}
        currentPath="/"
        locale="en"
      />,
    )
    const img = container.querySelector('footer img')
    expect(img?.getAttribute('alt')).toBe('')
    expect(img?.getAttribute('src')).toBe('/shs.png')
    expect(img?.parentElement?.textContent).toContain('Summerville High School')
  })

  it('Join us: a navigation named by its heading, before Resources (Jason, 2026-12-11)', () => {
    const { getByRole, getAllByRole } = renderComponent(
      <SiteFooter
        siteName="School A"
        join={[
          link('Student registration', 'https://ddtwo.example.org/registration'),
          link('Careers', 'https://jobs.example.org', true),
        ]}
        links={footer}
        currentPath="/"
        locale="en"
      />,
    )
    const join = getByRole('navigation', { name: 'Join us' })
    expect([...join.querySelectorAll('a')].map((a) => a.textContent)).toEqual([
      'Student registration',
      'Careers (opens in a new window)',
    ])
    const names = getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(names).toEqual(['Join us', 'Resources'])
  })

  it('no Join us links: no empty landmark and no heading', () => {
    const { queryByRole } = renderComponent(
      <SiteFooter siteName="School A" links={footer} currentPath="/" locale="en" />,
    )
    expect(queryByRole('navigation', { name: 'Join us' })).toBeNull()
    expect(queryByRole('heading', { name: 'Join us' })).toBeNull()
  })
})
