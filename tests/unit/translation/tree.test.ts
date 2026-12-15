import { describe, expect, it } from 'vitest'

import type { ResolvedPageBlock, RichText } from '@/content/types'
import {
  mapAlerts,
  mapNavigation,
  mapPageBlocks,
  mapPageHead,
  mapPageLinks,
  mapPost,
  mapRichText,
  mapSearchResults,
  translateTree,
} from '@/lib/translation/tree'

/**
 * Walking a page's content for translation (Phase 7 PR 2). ONE walk serves both passes: handed a
 * function that returns each string unchanged it collects them; handed the translations it puts
 * them back — so what is collected and what is replaced can never disagree. Only words a visitor
 * reads are walked: never addresses, ids or file names.
 */

const para = (...children: unknown[]) =>
  ({ kind: 'paragraph', children }) as unknown as RichText[number]
const t = (text: string, marks: ('strong' | 'em')[] = []) => ({ kind: 'text', text, marks })

/** Records every string it is handed, returns it unchanged. */
const collect = () => {
  const seen: string[] = []
  return { seen, fn: (s: string) => (seen.push(s), s) }
}
/** "Translates" by upper-casing words outside tags, as an engine keeps tags. */
const shout = (s: string) =>
  s.replace(/(^|>)([^<]*)/g, (_m, a: string, b: string) => a + b.toUpperCase())

describe('mapRichText', () => {
  const doc: RichText = [
    { kind: 'heading', level: 2, children: [t('Lunch')] } as never,
    para(t('Bring your '), t('lunch', ['strong']), t('.')),
    {
      kind: 'list',
      ordered: false,
      items: [
        {
          children: [t('Milk')],
          list: { kind: 'list', ordered: true, items: [{ children: [t('Cold')], list: null }] },
        },
      ],
    } as never,
    { kind: 'quote', children: [t('Eat well.')] } as never,
    { kind: 'rule' },
    {
      kind: 'image',
      id: '3',
      image: { src: '/a.jpg', width: 1, height: 1, alt: 'A tray of food', srcSet: '' },
      size: 'full',
      position: 'block',
    },
    para({
      kind: 'link',
      href: '/m',
      newTab: false,
      ariaLabel: 'Menu, PDF',
      children: [t('Menu')],
    }),
  ]

  it('collects each paragraph whole, with its tags; list items, quotes, alt text and link labels', () => {
    const { seen, fn } = collect()
    mapRichText(doc, fn)
    expect(seen).toEqual([
      'Lunch',
      'Bring your <t1>lunch</t1>.',
      'Milk',
      'Cold',
      'Eat well.',
      'A tray of food',
      '<t1>Menu</t1>',
      'Menu, PDF',
    ])
  })

  it('collecting changes nothing', () => {
    expect(mapRichText(doc, collect().fn)).toEqual(doc)
  })

  it('puts translations back in the same structure', () => {
    const out = mapRichText(doc, shout)
    expect(out[1]).toEqual(para(t('BRING YOUR '), t('LUNCH', ['strong']), t('.')))
    expect(
      (out[2] as { items: { children: unknown[]; list: { items: { children: unknown[] }[] } }[] })
        .items[0]!.list.items[0]!.children,
    ).toEqual([t('COLD')])
    expect((out[5] as { image: { alt: string; src: string } }).image).toMatchObject({
      alt: 'A TRAY OF FOOD',
      src: '/a.jpg',
    })
    expect(out[6]).toEqual(
      para({
        kind: 'link',
        href: '/m',
        newTab: false,
        ariaLabel: 'MENU, PDF',
        children: [t('MENU')],
      }),
    )
  })

  it('a paragraph whose translation lost its tags stays English', () => {
    const out = mapRichText(
      [para(t('Bring your '), t('lunch', ['strong']))],
      () => 'Trae tu almuerzo',
    )
    expect(out).toEqual([para(t('Bring your '), t('lunch', ['strong']))])
  })
})

describe('mapPageBlocks', () => {
  const blocks: ResolvedPageBlock[] = [
    { id: '1', kind: 'richText', content: [para(t('Hello'))] },
    {
      id: '2',
      kind: 'callToAction',
      heading: 'Enroll',
      text: 'Start here',
      href: '/enroll',
      linkLabel: 'Begin',
      newTab: false,
    },
    {
      id: '3',
      kind: 'accordion',
      heading: 'FAQ',
      items: [{ heading: 'When?', content: [para(t('Monday'))] }],
    },
    {
      id: '4',
      kind: 'cardGrid',
      heading: null,
      cards: [{ title: 'Buses', text: null, href: '/bus' }],
    },
    {
      id: '5',
      kind: 'embed',
      provider: 'youtube',
      src: 'https://y/e',
      href: 'https://y',
      title: 'Welcome video',
    } as never,
    { id: '6', kind: 'divider' },
    { id: '7', kind: 'childPageNav', heading: 'In this section' },
    {
      id: '8',
      kind: 'image',
      image: { src: '/g.jpg', width: 1, height: 1, alt: 'The gym', srcSet: '' },
      caption: 'Our gym',
    },
    {
      id: '9',
      kind: 'hero',
      images: [
        { src: '/h.jpg', width: 1, height: 1, alt: 'Students', srcSet: '' },
        { src: '/t.jpg', width: 1, height: 1, alt: 'Our team', srcSet: '' },
      ],
      heading: 'Welcome',
      subheading: null,
      href: '/about',
      linkLabel: 'About us',
      newTab: false,
    },
    {
      id: '10',
      kind: 'columns',
      heading: 'Two ways',
      columns: [
        {
          heading: 'Left',
          blocks: [
            {
              id: '11',
              kind: 'callToAction',
              heading: null,
              text: null,
              href: '/x',
              linkLabel: 'Go',
              newTab: false,
            },
          ],
        },
      ],
    },
    { id: '12', kind: 'feed', heading: 'News', items: [], moreHref: '/news', layout: 'list' },
    {
      id: '13',
      kind: 'staffList',
      heading: 'Staff',
      maxColumns: 2,
      emailDisplay: 'address',
      staff: [],
    },
    { id: '14', kind: 'documentList', heading: 'Forms', documents: [], contactName: 'School A' },
    {
      id: '15',
      kind: 'quickTiles',
      heading: 'Quick links',
      tiles: [{ label: 'Lunch menu', href: '/lunch', icon: 'lunch', newTab: false }],
    },
  ]

  it('collects every word a visitor reads — and no address, id or file', () => {
    const { seen, fn } = collect()
    mapPageBlocks(blocks, fn)
    expect(seen).toEqual([
      'Hello',
      'Enroll',
      'Start here',
      'Begin',
      'FAQ',
      'When?',
      'Monday',
      'Buses',
      'Welcome video',
      'In this section',
      'The gym',
      'Our gym',
      'Students',
      'Our team',
      'Welcome',
      'About us',
      'Two ways',
      'Left',
      'Go',
      'News',
      'Staff',
      'Forms',
      'Quick links',
      'Lunch menu',
    ])
  })

  it('collecting changes nothing', () => {
    expect(mapPageBlocks(blocks, collect().fn)).toEqual(blocks)
  })

  it('puts translations back and leaves addresses alone', () => {
    const out = mapPageBlocks(blocks, shout)
    expect(out[1]).toMatchObject({ heading: 'ENROLL', linkLabel: 'BEGIN', href: '/enroll' })
    expect(out[9]).toMatchObject({
      heading: 'TWO WAYS',
      columns: [{ heading: 'LEFT', blocks: [{ linkLabel: 'GO', href: '/x' }] }],
    })
    expect(out[7]).toMatchObject({ caption: 'OUR GYM', image: { alt: 'THE GYM', src: '/g.jpg' } })
    expect(out[8]).toMatchObject({
      images: [{ alt: 'STUDENTS' }, { alt: 'OUR TEAM', src: '/t.jpg' }],
    })
    expect(out.find((block) => block.kind === 'quickTiles')).toMatchObject({
      heading: 'QUICK LINKS',
      tiles: [{ label: 'LUNCH MENU', href: '/lunch', icon: 'lunch' }],
    })
  })
})

describe('mapPageBlocks — the numbers band (Jason, 2026-12-15)', () => {
  it('its words, and a figure only when it has words: "$41 million" but never "26,000"', () => {
    const { seen, fn } = collect()
    mapPageBlocks(
      [
        {
          kind: 'numbersBand',
          id: 'n',
          heading: 'By the numbers',
          background: null,
          figures: [
            { id: 'a', value: '26,000', label: 'students', icon: 'people' },
            { id: 'b', value: '$41 million', label: 'in scholarships', icon: null },
          ],
        },
      ],
      fn,
    )
    expect(seen).toEqual(['By the numbers', 'students', '$41 million', 'in scholarships'])
  })
})

describe('translateTree', () => {
  it('collects, translates once, and puts back', async () => {
    const calls: string[][] = []
    const out = await translateTree(
      [
        {
          id: '1',
          kind: 'callToAction',
          heading: 'Enroll',
          text: 'Enroll',
          href: '/e',
          linkLabel: 'Go',
          newTab: false,
        },
      ] as ResolvedPageBlock[],
      mapPageBlocks,
      async (texts) => {
        calls.push([...texts])
        return new Map(texts.map((s) => [s, `¡${s}!`]))
      },
    )
    expect(calls).toEqual([['Enroll', 'Enroll', 'Go']])
    expect(out[0]).toMatchObject({ heading: '¡Enroll!', text: '¡Enroll!', linkLabel: '¡Go!' })
  })

  it('nothing to translate: the translator is not called', async () => {
    let called = false
    await translateTree(
      [{ id: '1', kind: 'divider' }] as ResolvedPageBlock[],
      mapPageBlocks,
      async () => {
        called = true
        return new Map()
      },
    )
    expect(called).toBe(false)
  })
})

describe('mapPageHead — what the <head> describes', () => {
  const page = {
    id: '1',
    title: 'Lunch',
    path: '/lunch',
    seo: { title: 'School lunch', description: null },
    layout: [
      { id: 'a', kind: 'richText', content: [para(t('Hot meals daily.'))] },
      {
        id: 'b',
        kind: 'callToAction',
        heading: 'Pay',
        text: null,
        href: '/pay',
        linkLabel: 'Pay now',
        newTab: false,
      },
    ],
  } as never

  it('collects the title, the SEO title and description, and the Text sections the description falls back to', () => {
    const { seen, fn } = collect()
    mapPageHead(page, fn)
    expect(seen).toEqual(['Lunch', 'School lunch', 'Hot meals daily.'])
  })

  it('puts them back; the rest of the page is untouched', () => {
    const out = mapPageHead(page, shout) as unknown as {
      title: string
      seo: { title: string; description: null }
      path: string
      layout: { content?: unknown; linkLabel?: string }[]
    }
    expect(out.title).toBe('LUNCH')
    expect(out.seo).toEqual({ title: 'SCHOOL LUNCH', description: null })
    expect(out.path).toBe('/lunch')
    expect(out.layout[1]!.linkLabel).toBe('Pay now')
  })
})

describe('mapNavigation — a site’s menus (Phase 7 PR 2b)', () => {
  const nav = {
    primary: [{ id: '1', label: 'About', href: '/about', newTab: false }],
    utility: [{ id: '2', label: 'Staff email', href: 'https://mail.example.org', newTab: true }],
    footer: [{ id: '3', label: 'Privacy', href: '/privacy', newTab: false }],
    join: [{ id: '4', label: 'Careers', href: 'https://jobs.example.org', newTab: true }],
  }

  it('collects every label, menu by menu, and no address', () => {
    const { seen, fn } = collect()
    mapNavigation(nav, fn)
    expect(seen).toEqual(['About', 'Staff email', 'Privacy', 'Careers'])
  })

  it('puts them back, addresses untouched', () => {
    const out = mapNavigation(nav, shout)
    expect(out.primary[0]).toEqual({ id: '1', label: 'ABOUT', href: '/about', newTab: false })
    expect(out.utility[0]).toMatchObject({ label: 'STAFF EMAIL', href: 'https://mail.example.org' })
  })
})

describe('mapAlerts — the alert banners (Phase 7 PR 5; Jason, 2026-12-09)', () => {
  // Alerts translate as any other words do: no separate template library.
  const alerts = [
    {
      id: '1',
      severity: 'emergency',
      text: 'All schools are closed today.',
      link: { href: 'https://example.org/closures', label: 'Closure details' },
      dismissible: false,
      version: '2026-12-09',
    },
    {
      id: '2',
      severity: 'info',
      text: 'Picture day is Friday.',
      link: { href: '/pictures', label: null },
      dismissible: true,
      version: 'v',
    },
    {
      id: '3',
      severity: 'warning',
      text: 'Buses run late.',
      link: null,
      dismissible: true,
      version: 'w',
    },
  ] as const

  it('collects each message and link label, and no address, id or setting', () => {
    const { seen, fn } = collect()
    mapAlerts(alerts as never, fn)
    expect(seen).toEqual([
      'All schools are closed today.',
      'Closure details',
      'Picture day is Friday.',
      'Buses run late.',
    ])
  })

  it('puts them back; a missing label stays missing (the bar says "More information")', () => {
    const out = mapAlerts(alerts as never, shout)
    expect(out[0]).toEqual({
      ...alerts[0],
      text: 'ALL SCHOOLS ARE CLOSED TODAY.',
      link: { href: 'https://example.org/closures', label: 'CLOSURE DETAILS' },
    })
    expect(out[1]?.link).toEqual({ href: '/pictures', label: null })
    expect(out[2]).toEqual({ ...alerts[2], text: 'BUSES RUN LATE.' })
  })
})

describe('mapPageLinks — a page’s child pages, as a section menu lists them', () => {
  it('translates the titles, not the paths', () => {
    const out = mapPageLinks(
      [{ id: '9', title: 'Bus routes', path: '/about/bus-routes' }] as never,
      shout,
    )
    expect(out).toEqual([{ id: '9', title: 'BUS ROUTES', path: '/about/bus-routes' }])
  })
})

describe('the data in sections (Phase 7 PR 2c)', () => {
  const blocks: ResolvedPageBlock[] = [
    {
      id: 'f',
      kind: 'feed',
      heading: null,
      moreHref: '/news',
      items: [
        {
          id: '1',
          title: 'Picture day',
          href: '/news/picture-day',
          date: null,
          summary: 'Wear a smile.',
          thumbnail: { src: '/p.jpg', width: 1, height: 1, alt: '', srcSet: '' },
        },
      ],
    },
    {
      id: 'c',
      kind: 'calendar',
      heading: null,
      calendars: [{ id: '3', name: 'District', href: 'webcal://x' }],
      feedOrigin: 'webcal://x',
      display: 'list',
      limit: 5,
      events: [
        {
          key: 'e1',
          eventId: 'e1',
          calendarId: '3',
          title: 'Board meeting',
          location: 'District office',
          notes: [para(t('Open to the public.'))],
          allDay: false,
          start: '2026-12-10T23:00:00.000Z',
          end: null,
          startDate: '2026-12-10',
          endDate: '2026-12-10',
          dateLabel: 'Thursday, December 10, 2026',
          timeLabel: '6:00 PM',
        },
      ],
    },
    {
      id: 'd',
      kind: 'documentList',
      heading: null,
      contactName: 'School A',
      documents: [
        {
          id: '7',
          title: 'Supply list',
          href: '/files/7',
          fileType: 'PDF',
          fileSize: '40 KB',
          description: 'For grades 3 to 5.',
          unchecked: true,
        },
      ],
    },
  ] as never

  it('collects feed items, events and documents — never calendar names, dates or file details', () => {
    const { seen, fn } = collect()
    mapPageBlocks(blocks, fn)
    expect(seen).toEqual([
      'Picture day',
      'Wear a smile.',
      '',
      'Board meeting',
      'District office',
      'Open to the public.',
      'Supply list',
      'For grades 3 to 5.',
    ])
  })

  it('puts them back; links, dates and files untouched', () => {
    const out = mapPageBlocks(blocks, shout) as unknown as [
      { items: { title: string; href: string }[] },
      { events: { title: string; location: string; dateLabel: string }[] },
      { documents: { title: string; description: string; fileType: string }[] },
    ]
    expect(out[0].items[0]).toMatchObject({ title: 'PICTURE DAY', href: '/news/picture-day' })
    expect(out[1].events[0]).toMatchObject({
      title: 'BOARD MEETING',
      location: 'DISTRICT OFFICE',
      dateLabel: 'Thursday, December 10, 2026',
    })
    expect(out[2].documents[0]).toMatchObject({
      title: 'SUPPLY LIST',
      description: 'FOR GRADES 3 TO 5.',
      fileType: 'PDF',
    })
  })
})

describe('mapPost — an announcement', () => {
  const post = {
    id: '1',
    tenantId: '3',
    title: 'Picture day',
    slug: 'picture-day',
    excerpt: 'Smile.',
    body: [para(t('Thursday in the gym.'))],
    publishedDate: null,
    boardId: null,
    tagIds: [],
    image: { src: '/p.jpg', width: 1, height: 1, alt: 'The gym', srcSet: '' },
    homeHostname: 'a.localhost',
  }

  it('collects its headline, summary, words and image alt — not its address', () => {
    const { seen, fn } = collect()
    mapPost(post as never, fn)
    expect(seen).toEqual(['Picture day', 'Smile.', 'Thursday in the gym.', 'The gym'])
  })

  it('puts them back', () => {
    const out = mapPost(post as never, shout)
    expect(out).toMatchObject({ title: 'PICTURE DAY', excerpt: 'SMILE.', slug: 'picture-day' })
    expect(out.image).toMatchObject({ alt: 'THE GYM' })
  })
})

describe('mapSearchResults — what a search found', () => {
  const results = [
    {
      id: 'page-1',
      kind: 'page',
      title: 'Enrollment',
      href: '/enrollment',
      siteName: null,
      snippet: [{ text: 'enrollment', match: true }],
      event: { when: 'Thursday', location: 'Gym' },
      file: null,
    },
  ]

  it('translates the title and an event’s place; the snippet stays the English that matched', () => {
    const { seen, fn } = collect()
    mapSearchResults(results as never, fn)
    expect(seen).toEqual(['Enrollment', 'Gym'])
    const out = mapSearchResults(results as never, shout)
    expect(out[0]).toMatchObject({
      title: 'ENROLLMENT',
      href: '/enrollment',
      snippet: [{ text: 'enrollment', match: true }],
      event: { location: 'GYM' },
    })
  })
})
