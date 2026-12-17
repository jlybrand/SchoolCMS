import { describe, expect, it } from 'vitest'

import { COLUMN_LAYOUTS } from '@/lib/column-layouts'
import { toPageBlocks } from '@/content/blocks'

/**
 * The Payload `layout` array -> DD2 block mapper (`02` §11, ADR-5, `03` §3).
 *
 * The same boundary as `rich-text.ts`, one level up: Payload's block rows carry `blockType`
 * discriminators and Lexical editor state, and every component downstream must see DD2
 * domain blocks instead. Test-first per CLAUDE.md — mappers are on the mandatory list.
 *
 * THE DEFENSIVE PROPERTY IS THE POINT. This runs at build and revalidate time across a
 * `layout` array whose shape changes every time a block is added, renamed, or removed from
 * the register (`03` §3.1). A block type this mapper does not recognise — one deleted from
 * the schema, or one from a future version rendered by an older deploy — must become
 * nothing. A build that throws on one unknown block takes twenty-eight sites with it.
 */

const lexical = (...children: unknown[]) => ({ root: { type: 'root', children } })
const paragraph = (value: string) => ({
  type: 'paragraph',
  children: [{ type: 'text', text: value, format: 0 }],
})

describe('toPageBlocks — shape', () => {
  it('returns an empty array for a page with no layout', () => {
    expect(toPageBlocks(undefined)).toEqual([])
    expect(toPageBlocks(null)).toEqual([])
    expect(toPageBlocks([])).toEqual([])
  })

  it('never throws on malformed input', () => {
    for (const value of ['string', 42, {}, [null], [42], [{}], [[]]]) {
      expect(() => toPageBlocks(value)).not.toThrow()
    }
  })

  it('preserves author order', () => {
    const result = toPageBlocks([
      { blockType: 'callToAction', id: 'a', href: '/one', linkLabel: 'One' },
      { blockType: 'richText', id: 'b', content: lexical(paragraph('Middle')) },
      { blockType: 'callToAction', id: 'c', href: '/two', linkLabel: 'Two' },
    ])
    expect(result.map((block) => block.id)).toEqual(['a', 'b', 'c'])
  })

  /**
   * The forward-compatibility case. A deploy rendering content authored against a newer
   * schema must drop what it cannot render and keep what it can, rather than failing the
   * build for the whole tenant.
   */
  it('drops an unrecognised block type and keeps its neighbours', () => {
    const result = toPageBlocks([
      { blockType: 'richText', id: 'a', content: lexical(paragraph('Before')) },
      { blockType: 'someBlockFromTheFuture', id: 'b', headline: 'Unknown' },
      { blockType: 'richText', id: 'c', content: lexical(paragraph('After')) },
    ])
    expect(result.map((block) => block.id)).toEqual(['a', 'c'])
  })

  /**
   * Ids come from Payload's array rows and are the render key. A row without one still has
   * to render — it is content — so an id is synthesised from position rather than dropping
   * the block or emitting a duplicate key.
   */
  it('synthesises an id when a row has none', () => {
    const result = toPageBlocks([
      { blockType: 'richText', content: lexical(paragraph('One')) },
      { blockType: 'richText', content: lexical(paragraph('Two')) },
    ])
    expect(result).toHaveLength(2)
    expect(new Set(result.map((block) => block.id)).size).toBe(2)
  })
})

describe('toPageBlocks — richText', () => {
  it('maps content through the rich-text mapper, not raw editor state', () => {
    const [block] = toPageBlocks([
      { blockType: 'richText', id: 'a', content: lexical(paragraph('Hello')) },
    ])
    expect(block).toEqual({
      kind: 'richText',
      id: 'a',
      content: [{ kind: 'paragraph', children: [{ kind: 'text', text: 'Hello', marks: [] }] }],
    })
  })

  /**
   * An empty rich-text block is dropped rather than rendered. `RichText` already returns
   * null for an empty document, so keeping it would put an addressable block in the layout
   * that renders nothing — invisible to the editor who left it there, and a gap in the
   * vertical rhythm the design system owns.
   */
  it('drops a block whose content is empty', () => {
    expect(toPageBlocks([{ blockType: 'richText', id: 'a', content: lexical() }])).toEqual([])
    expect(toPageBlocks([{ blockType: 'richText', id: 'a' }])).toEqual([])
  })
})

describe('toPageBlocks — callToAction', () => {
  it('maps a complete call to action', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'callToAction',
        id: 'a',
        heading: 'Enroll for the fall',
        text: 'Registration closes on 15 August.',
        href: '/enroll',
        linkLabel: 'Start enrollment',
        newTab: false,
      },
    ])
    expect(block).toEqual({
      kind: 'callToAction',
      id: 'a',
      heading: 'Enroll for the fall',
      text: 'Registration closes on 15 August.',
      href: '/enroll',
      linkLabel: 'Start enrollment',
      newTab: false,
    })
  })

  /**
   * The link IS the block. Without a destination there is nothing to call the reader to, and
   * a button-shaped element that goes nowhere is the failure `rich-text.ts` unwraps
   * href-less anchors to avoid — it looks actionable, is unfocusable, and announces nothing.
   */
  it('drops a call to action with no destination', () => {
    const rows = [
      { blockType: 'callToAction', id: 'a', linkLabel: 'Go' },
      { blockType: 'callToAction', id: 'b', href: '   ', linkLabel: 'Go' },
    ]
    expect(toPageBlocks(rows)).toEqual([])
  })

  /**
   * The same allowlist the menus use (`src/lib/href.ts`). The admin validates the field, but
   * a migration or a direct database write only has to get past one of the two checks — so the
   * mapper does not trust that the validator ran. A call to action whose destination is not
   * one of the four accepted shapes has no safe link to be, and the link is the block.
   */
  it.each([['javascript:alert(1)'], ['//evil.example/enroll'], ['enroll'], ['data:text/html,x']])(
    'drops a call to action whose destination is %j',
    (href) => {
      expect(toPageBlocks([{ blockType: 'callToAction', id: 'a', href, linkLabel: 'Go' }])).toEqual(
        [],
      )
    },
  )

  /**
   * WCAG 2.4.4 — a link's accessible name is what tells the reader where it goes. An unnamed
   * one is announced as "link" and nothing else, so it is dropped rather than rendered with
   * the URL as its label.
   */
  it('drops a call to action with no link label', () => {
    const rows = [
      { blockType: 'callToAction', id: 'a', href: '/enroll' },
      { blockType: 'callToAction', id: 'b', href: '/enroll', linkLabel: '  ' },
    ]
    expect(toPageBlocks(rows)).toEqual([])
  })

  /**
   * Heading and body text are optional in the domain even though the schema asks for a
   * heading: the words are the content and they survive, per `rich-text.ts`. A CTA that
   * lost its heading still renders its link rather than vanishing.
   */
  it('renders without a heading or body text', () => {
    const [block] = toPageBlocks([
      { blockType: 'callToAction', id: 'a', href: '/enroll', linkLabel: 'Enroll' },
    ])
    expect(block).toMatchObject({ heading: null, text: null, newTab: false })
  })

  it('trims surrounding whitespace', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'callToAction',
        id: 'a',
        heading: '  Enroll  ',
        href: '  /enroll  ',
        linkLabel: '  Start  ',
      },
    ])
    expect(block).toMatchObject({ heading: 'Enroll', href: '/enroll', linkLabel: 'Start' })
  })

  it('carries newTab through so the renderer can announce it', () => {
    const [block] = toPageBlocks([
      { blockType: 'callToAction', id: 'a', href: 'https://x.test', linkLabel: 'Go', newTab: true },
    ])
    expect(block).toMatchObject({ newTab: true })
  })
})

describe('toPageBlocks — accordion', () => {
  const item = (heading: string, body: string) => ({
    heading,
    content: lexical(paragraph(body)),
  })

  it('maps items in order', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'accordion',
        id: 'a',
        heading: 'Common questions',
        items: [item('When does the bus run?', 'From 6:45 a.m.'), item('Where?', 'Main lot.')],
      },
    ])

    expect(block).toMatchObject({ kind: 'accordion', heading: 'Common questions' })
    expect(block?.kind === 'accordion' && block.items.map((i) => i.heading)).toEqual([
      'When does the bus run?',
      'Where?',
    ])
  })

  /**
   * A disclosure whose question is blank is an unlabelled control, and one whose answer is
   * blank opens onto nothing. Both are dropped rather than rendered — the same reasoning as a
   * call to action with no destination.
   */
  it('drops an item with no heading or no content', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'accordion',
        id: 'a',
        items: [
          item('Kept', 'Answer.'),
          { heading: '  ', content: lexical(paragraph('Orphan answer.')) },
          { heading: 'No answer', content: lexical() },
        ],
      },
    ])
    expect(block?.kind === 'accordion' && block.items.map((i) => i.heading)).toEqual(['Kept'])
  })

  it('drops the block when no item survives', () => {
    expect(toPageBlocks([{ blockType: 'accordion', id: 'a', items: [] }])).toEqual([])
    expect(toPageBlocks([{ blockType: 'accordion', id: 'a' }])).toEqual([])
  })

  it('keeps the block without its own heading', () => {
    const [block] = toPageBlocks([{ blockType: 'accordion', id: 'a', items: [item('Q', 'A')] }])
    expect(block).toMatchObject({ heading: null })
  })
})

describe('toPageBlocks — cardGrid', () => {
  it('maps cards in order', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'cardGrid',
        id: 'a',
        heading: 'Programs',
        cards: [
          { title: 'Athletics', text: 'Fall sign-ups are open.', href: '/athletics' },
          { title: 'Arts' },
        ],
      },
    ])

    expect(block).toMatchObject({ kind: 'cardGrid', heading: 'Programs' })
    expect(block?.kind === 'cardGrid' && block.cards).toEqual([
      { title: 'Athletics', text: 'Fall sign-ups are open.', href: '/athletics' },
      { title: 'Arts', text: null, href: null },
    ])
  })

  /** The title is the card's name. Without one there is nothing to announce or link. */
  it('drops a card with no title', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'cardGrid',
        id: 'a',
        cards: [{ title: 'Kept' }, { text: 'Orphan blurb', href: '/x' }, { title: '  ' }],
      },
    ])
    expect(block?.kind === 'cardGrid' && block.cards.map((c) => c.title)).toEqual(['Kept'])
  })

  /**
   * Unlike a call to action, a card is content without its link — `href` is optional, and a
   * card can be a labelled fact. So an unsafe destination costs the card its link, not the
   * card: the words survive, per `rich-text.ts`, and the `javascript:` does not.
   */
  it('keeps a card whose destination is unsafe, without the link', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'cardGrid',
        id: 'a',
        cards: [
          { title: 'Script', href: 'javascript:alert(1)' },
          { title: 'Elsewhere', href: '//evil.example/x' },
          { title: 'Portal', href: '  https://portal.example/  ' },
        ],
      },
    ])
    expect(block?.kind === 'cardGrid' && block.cards.map((c) => c.href)).toEqual([
      null,
      null,
      'https://portal.example/',
    ])
  })

  it('drops the block when no card survives', () => {
    expect(toPageBlocks([{ blockType: 'cardGrid', id: 'a', cards: [] }])).toEqual([])
  })
})

describe('toPageBlocks — divider', () => {
  /**
   * The only block with no content to validate, so the only one that cannot be dropped for
   * being empty. It still needs an id, which is what the row supplies.
   */
  it('always survives', () => {
    expect(toPageBlocks([{ blockType: 'divider', id: 'a' }])).toEqual([
      { kind: 'divider', id: 'a' },
    ])
  })
})

describe('toPageBlocks — childPageNav', () => {
  /**
   * THE ONLY BLOCK WHOSE EMPTINESS THIS MAPPER CANNOT JUDGE.
   *
   * Every other block is dropped here when it has nothing to show, because everything it
   * shows is in its own row. A section menu's content is the page's children, which live in
   * other rows and are resolved by `src/content/pages.ts` — so the mapper cannot know whether
   * this one is empty, and the renderer owns the drop instead (see `src/blocks/ChildPageNav`).
   */
  it('survives with no fields of its own', () => {
    expect(toPageBlocks([{ blockType: 'childPageNav', id: 'a' }])).toEqual([
      { kind: 'childPageNav', id: 'a', heading: null },
    ])
  })

  it('carries its heading through', () => {
    const [block] = toPageBlocks([
      { blockType: 'childPageNav', id: 'a', heading: '  In this section  ' },
    ])
    expect(block).toEqual({ kind: 'childPageNav', id: 'a', heading: 'In this section' })
  })

  /**
   * No `children` field on the domain block, deliberately. The pages come from the page being
   * rendered and are threaded through `BlockList` as a prop — putting them on the block would
   * make this mapper need page context, which is what keeps it a pure function over JSON and
   * therefore reusable by the Phase 9 migration mappers (`10` §5).
   */
  it('never carries the child pages themselves', () => {
    const [block] = toPageBlocks([
      { blockType: 'childPageNav', id: 'a', children: [{ title: 'Injected', path: '/nope' }] },
    ])
    expect(Object.keys(block ?? {}).sort()).toEqual(['heading', 'id', 'kind'])
  })
})

describe('toPageBlocks — embed', () => {
  const ID = 'dQw4w9WgXcQ'

  it('normalizes the pasted URL rather than storing it', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'embed',
        id: 'a',
        url: `https://youtu.be/${ID}?t=30`,
        title: 'Board meeting, 12 August 2026',
      },
    ])

    expect(block).toEqual({
      kind: 'embed',
      id: 'a',
      provider: 'youtube',
      src: `https://www.youtube-nocookie.com/embed/${ID}?start=30`,
      href: `https://www.youtube.com/watch?v=${ID}`,
      title: 'Board meeting, 12 August 2026',
    })
  })

  /**
   * The block never carries the editor's string. `src` and `href` are built by
   * `src/lib/embed-url.ts` from constants — the allowlist applies to what is rendered, not to
   * what was typed (`02` §7, `07` §6).
   */
  it('never carries the raw url through to the renderer', () => {
    const [block] = toPageBlocks([
      { blockType: 'embed', id: 'a', url: `https://www.youtube.com/watch?v=${ID}`, title: 'T' },
    ])
    expect(Object.keys(block ?? {}).sort()).toEqual([
      'href',
      'id',
      'kind',
      'provider',
      'src',
      'title',
    ])
  })

  /** The providers past YouTube (Jason, 2026-12-02) map the same way, provider and all. */
  it('maps a Microsoft form', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'embed',
        id: 'a',
        url: 'https://forms.office.com/r/A1b2C3d4E5',
        title: 'Survey',
      },
    ])
    expect(block).toEqual({
      kind: 'embed',
      id: 'a',
      provider: 'microsoftForms',
      src: 'https://forms.office.com/r/A1b2C3d4E5?embed=true',
      href: 'https://forms.office.com/r/A1b2C3d4E5',
      title: 'Survey',
    })
  })

  /**
   * A frame pointing somewhere the district has not allowlisted is dropped, not rendered
   * empty. `07` §6 makes an embed DD2's accessibility obligation, and a vendor needs a current
   * VPAT before it can be one — so an unknown host is a policy failure, not a typo to display.
   */
  it('drops an embed whose host is not allowlisted', () => {
    const rows = [
      { blockType: 'embed', id: 'a', url: 'https://vimeo.com/123456789', title: 'T' },
      {
        blockType: 'embed',
        id: 'b',
        url: 'https://youtube.com.evil.test/watch?v=' + ID,
        title: 'T',
      },
      { blockType: 'embed', id: 'c', title: 'T' },
    ]
    expect(toPageBlocks(rows)).toEqual([])
  })

  /**
   * `07` §6 requires a title on every embed. Without one the frame is announced as "frame" and
   * nothing else, and a screen-reader user cannot tell what it holds — the same reasoning that
   * drops an unlabelled call to action (WCAG 4.1.2).
   */
  it('drops an embed with no title', () => {
    const rows = [
      { blockType: 'embed', id: 'a', url: `https://youtu.be/${ID}` },
      { blockType: 'embed', id: 'b', url: `https://youtu.be/${ID}`, title: '   ' },
    ]
    expect(toPageBlocks(rows)).toEqual([])
  })
})

/**
 * THE COUPLING BETWEEN THE TWO HALVES OF A BLOCK.
 *
 * A block is declared in `src/collections/blocks/` and rendered from `src/blocks/`, joined
 * only by the `blockType` string the mapper switches on. Nothing about that join is checked
 * by the compiler: the mapper's keys are string literals, so renaming a block's `slug` leaves
 * every other test in this file passing while the block silently stops rendering — present in
 * the admin, saved in the database, absent from the published page.
 *
 * These tests are that check. They import the real schema rather than restating it, so the
 * two halves cannot drift apart without one failing.
 */
/**
 * A news feed (Jason, 2026-10-28) — its SETTINGS only. The announcements are loaded by the
 * resolve pass (`src/content/resolve-blocks.ts`); this mapper stays pure so the migration can run
 * it with no CMS (`10` §5).
 */
describe('toPageBlocks — feed', () => {
  /** Jason, 2026-12-03: a feed starts with the title, linked — nothing else. */
  const SHOW_DEFAULT = {
    title: true,
    date: false,
    time: false,
    summary: false,
    thumbnail: false,
    link: true,
  }

  it('maps the heading, the boards, the tags and how many', () => {
    expect(
      toPageBlocks([
        {
          blockType: 'feed',
          id: 'f',
          heading: ' District news ',
          boards: [7, { id: 8, title: 'x' }],
          tags: [{ id: 3 }],
          limit: 4,
        },
      ]),
    ).toEqual([
      {
        kind: 'feed',
        id: 'f',
        heading: 'District news',
        boards: ['7', '8'],
        tags: ['3'],
        limit: 4,
        show: SHOW_DEFAULT,
        order: 'date',
        layout: 'list',
      },
    ])
  })

  it('no tags is no tag filter; no heading is null; the count defaults to 5', () => {
    expect(toPageBlocks([{ blockType: 'feed', id: 'f', boards: [7] }])).toEqual([
      {
        kind: 'feed',
        id: 'f',
        heading: null,
        boards: ['7'],
        tags: [],
        limit: 5,
        show: SHOW_DEFAULT,
        order: 'date',
        layout: 'list',
      },
    ])
  })

  /**
   * What a feed shows of each post, and in what order (Jason, 2026-12-03). A choice not stored —
   * a feed saved before the choices existed — is the form's default, so the page and the form agree.
   */
  // Bold Plus (Jason, 2026-12-14): a lead story with two beside it; phones the lead alone.
  it('a layout: the list, or a lead story — anything else is the list', () => {
    const layout = (value: unknown) =>
      (
        toPageBlocks([{ blockType: 'feed', id: 'f', boards: [7], layout: value }])[0] as {
          layout: string
        }
      ).layout
    expect(layout('lead')).toBe('lead')
    expect(layout('list')).toBe('list')
    expect(layout('magazine')).toBe('list')
    expect(layout(undefined)).toBe('list')
  })

  // Jason, 2026-12-14 ("I don't see the images populating"): a lead story is built around its
  // pictures, so it shows them whatever the Picture box says; the box still governs a list.
  it('a lead story always shows pictures; a list only when the Picture box is ticked', () => {
    const show = (layout: string, thumbnail: boolean) =>
      (
        toPageBlocks([
          { blockType: 'feed', id: 'f', boards: [7], layout, show: { thumbnail } },
        ])[0] as { show: { thumbnail: boolean } }
      ).show.thumbnail
    expect(show('lead', false)).toBe(true)
    expect(show('lead', true)).toBe(true)
    expect(show('list', false)).toBe(false)
    expect(show('list', true)).toBe(true)
  })

  it('maps what to show and the order', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'feed',
        id: 'f',
        boards: [7],
        show: {
          title: true,
          date: false,
          time: true,
          summary: false,
          thumbnail: false,
          link: false,
        },
        order: 'title',
      },
    ])
    expect(block).toMatchObject({
      show: { title: true, date: false, time: true, summary: false, thumbnail: false, link: false },
      order: 'title',
    })
  })

  it('a choice not stored (null) is the default — the title, linked; an unknown order is by date', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'feed',
        id: 'f',
        boards: [7],
        show: { title: null, date: null, time: null, summary: null, thumbnail: null, link: null },
        order: 'random',
      },
    ])
    expect(block).toMatchObject({ show: SHOW_DEFAULT, order: 'date' })
  })

  it('list order — as the district arranged each board (Jason, 2026-12-03)', () => {
    const [block] = toPageBlocks([{ blockType: 'feed', id: 'f', boards: [7], order: 'list' }])
    expect(block).toMatchObject({ order: 'list' })
  })

  it('no title means no link — there is nothing to click', () => {
    const [block] = toPageBlocks([
      { blockType: 'feed', id: 'f', boards: [7], show: { title: false, date: true, link: true } },
    ])
    expect(block).toMatchObject({ show: { title: false, link: false } })
  })

  it('showing nothing at all shows the title — an empty list item says nothing', () => {
    const none = { title: false, date: false, time: false, summary: false, thumbnail: false }
    const [block] = toPageBlocks([{ blockType: 'feed', id: 'f', boards: [7], show: none }])
    expect(block).toMatchObject({ show: { ...none, title: true, link: true } })
  })

  it.each([
    [0, 1],
    [-3, 1],
    [50, 10],
    [3.7, 3],
    ['4', 5],
  ])('keeps the count between 1 and 10 (%s → %s)', (limit, expected) => {
    const [block] = toPageBlocks([{ blockType: 'feed', id: 'f', boards: [7], limit }])
    expect(block).toMatchObject({ limit: expected })
  })

  it('a feed with no boards is DROPPED — it would mean "every board", which nobody chose', () => {
    expect(toPageBlocks([{ blockType: 'feed', id: 'f', boards: [] }])).toEqual([])
    expect(toPageBlocks([{ blockType: 'feed', id: 'f' }])).toEqual([])
  })
})

/**
 * A calendar (Jason, 2026-11-11) — its SETTINGS only, as for a feed. The events are loaded by the
 * resolve pass. Grid or list; a list has a number of events.
 */
describe('toPageBlocks — calendar', () => {
  it('maps the heading, the calendars, the view and how many', () => {
    expect(
      toPageBlocks([
        {
          blockType: 'calendar',
          id: 'c',
          heading: ' What’s on ',
          calendars: [4, { id: 5, label: 'District · District HS' }],
          display: 'list',
          limit: 8,
        },
      ]),
    ).toEqual([
      {
        kind: 'calendar',
        id: 'c',
        heading: 'What’s on',
        calendars: ['4', '5'],
        display: 'list',
        limit: 8,
        fullCalendarHref: null,
      },
    ])
  })

  it('a grid; no heading is null; the view defaults to a list of 5', () => {
    expect(
      toPageBlocks([{ blockType: 'calendar', id: 'c', calendars: [4], display: 'grid' }]),
    ).toEqual([
      {
        kind: 'calendar',
        id: 'c',
        heading: null,
        calendars: ['4'],
        display: 'grid',
        limit: 5,
        fullCalendarHref: null,
      },
    ])
    expect(
      toPageBlocks([{ blockType: 'calendar', id: 'c', calendars: [4], display: 'x' }]),
    ).toEqual([
      {
        kind: 'calendar',
        id: 'c',
        heading: null,
        calendars: ['4'],
        display: 'list',
        limit: 5,
        fullCalendarHref: null,
      },
    ])
  })

  // Bold Plus (Jason, 2026-12-14): the events row, paged, with a "Full calendar" link.
  it('a row of events, and a Full calendar link to a page or an address', () => {
    const paths = new Map([['9', '/calendar']])
    const [row] = toPageBlocks(
      [
        {
          blockType: 'calendar',
          id: 'c',
          calendars: [4],
          display: 'row',
          linkType: 'page',
          page: 9,
        },
      ],
      paths,
    )
    expect(row).toMatchObject({ display: 'row', fullCalendarHref: '/calendar' })
    const [address] = toPageBlocks([
      {
        blockType: 'calendar',
        id: 'c',
        calendars: [4],
        display: 'list',
        linkType: 'address',
        href: 'https://calendar.example.org',
      },
    ])
    expect(address).toMatchObject({ fullCalendarHref: 'https://calendar.example.org' })
    const [none] = toPageBlocks([
      { blockType: 'calendar', id: 'c', calendars: [4], display: 'row', linkType: 'none' },
    ])
    expect(none).toMatchObject({ fullCalendarHref: null })
  })

  it.each([
    [0, 1],
    [80, 50],
    [3.7, 3],
    ['4', 5],
  ])('keeps the count between 1 and 50 (%s → %s)', (limit, expected) => {
    const [block] = toPageBlocks([{ blockType: 'calendar', id: 'c', calendars: [4], limit }])
    expect(block).toMatchObject({ limit: expected })
  })

  it('a calendar block with no calendars is DROPPED — nobody chose what it shows', () => {
    expect(toPageBlocks([{ blockType: 'calendar', id: 'c', calendars: [] }])).toEqual([])
    expect(toPageBlocks([{ blockType: 'calendar', id: 'c' }])).toEqual([])
  })
})

/**
 * Columns (Jason, 2026-11-04): two or three columns, each holding other blocks. Nesting is
 * allowed; the heading levels inside follow from where the column sits (`columnLevels`), so the
 * district cannot produce a skipped level by placing blocks.
 */
describe('toPageBlocks — columns', () => {
  const text = (value: string) => ({ blockType: 'richText', content: lexical(paragraph(value)) })

  it('maps each column’s heading and its blocks, in order', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'columns',
        id: 'c1',
        heading: 'Get involved',
        columns: [
          { id: 'a', heading: 'Volunteer', content: [text('Help in class')] },
          { id: 'b', content: [text('Join the PTA'), { blockType: 'divider', id: 'd' }] },
        ],
      },
    ])
    expect(block).toMatchObject({ kind: 'columns', id: 'c1', heading: 'Get involved' })
    expect(block?.kind === 'columns' && block.columns.map((c) => c.heading)).toEqual([
      'Volunteer',
      null,
    ])
    expect(
      block?.kind === 'columns' && block.columns.map((c) => c.blocks.map((b) => b.kind)),
    ).toEqual([['richText'], ['richText', 'divider']])
  })

  it('keeps an empty column, so the others stay where the district put them', () => {
    const [block] = toPageBlocks([
      { blockType: 'columns', id: 'c', columns: [{ content: [text('Only')] }, { content: [] }] },
    ])
    expect(block?.kind === 'columns' && block.columns.length).toBe(2)
  })

  it('drops columns with nothing in any of them', () => {
    expect(
      toPageBlocks([
        { blockType: 'columns', id: 'c', columns: [{ content: [] }, { content: [] }] },
      ]),
    ).toEqual([])
    expect(toPageBlocks([{ blockType: 'columns', id: 'c', columns: [] }])).toEqual([])
  })

  it('maps blocks inside a column as it maps them anywhere — an unknown one becomes nothing', () => {
    const [block] = toPageBlocks([
      {
        blockType: 'columns',
        id: 'c',
        columns: [{ content: [text('Kept'), { blockType: 'retired', id: 'x' }] }, { content: [] }],
      },
    ])
    expect(block?.kind === 'columns' && block.columns[0]?.blocks.map((b) => b.kind)).toEqual([
      'richText',
    ])
  })

  it('takes at most three columns', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ content: [text(String(i))] }))
    const [block] = toPageBlocks([{ blockType: 'columns', id: 'c', columns: many }])
    expect(block?.kind === 'columns' && block.columns.length).toBe(3)
  })
})

describe('the block library and the mapper agree', () => {
  it('renders a complete row for every block type in the schema', async () => {
    const { blockLibrary } = await import('@/collections/blocks')

    /** One complete row per block slug. A new block with no entry here fails the next test. */
    const COMPLETE: Record<string, Record<string, unknown>> = {
      richText: { content: lexical(paragraph('Words')) },
      callToAction: { href: '/enroll', linkLabel: 'Enroll' },
      accordion: { items: [{ heading: 'Q', content: lexical(paragraph('A')) }] },
      cardGrid: { cards: [{ title: 'Card' }] },
      childPageNav: {},
      embed: { url: 'https://youtu.be/dQw4w9WgXcQ', title: 'A video' },
      divider: {},
      feed: { boards: [7] },
      calendar: { calendars: [4] },
      staffList: { group: 7 },
      schoolLeaders: {},
      image: { image: 12 },
      hero: { image: 12 },
      quickTiles: { tiles: [{ label: 'Lunch menu', linkType: 'address', href: '/lunch' }] },
      principalMessage: { message: 'Welcome back.' },
      boardCard: { calendar: 3 },
      schoolCard: {},
      numbersBand: {},
      meetingDates: { meetingType: 'sic' },
      meetings: { meetingType: 'pta' },
      documentList: { folder: 4 },
      table: { table: { cells: [[{ text: 'Period', href: '' }]] } },
      stateRequired: {},
      columns: {
        columns: [
          { content: [{ blockType: 'richText', content: lexical(paragraph('One')) }] },
          { content: [{ blockType: 'richText', content: lexical(paragraph('Two')) }] },
        ],
      },
    }

    for (const { slug } of COLUMN_LAYOUTS) COMPLETE[slug] = COMPLETE.columns!

    for (const block of blockLibrary) {
      const fixture = COMPLETE[block.slug]
      expect(fixture, `no complete fixture for block "${block.slug}"`).toBeDefined()

      const result = toPageBlocks([{ blockType: block.slug, id: block.slug, ...fixture }])
      expect(result, `block "${block.slug}" is declared but not mapped`).toHaveLength(1)
    }
  })
})

/**
 * Buttons and cards that point at a PAGE (Jason, 2026-10-29) store the page and take its path
 * today, as menu links do. A row saved before link types existed reads as an address.
 */
describe('toPageBlocks — links to a page', () => {
  const paths = new Map([['5', '/enroll']])
  const cta = (extra: Record<string, unknown>) => ({
    blockType: 'callToAction',
    id: 'c',
    heading: 'Enroll',
    linkLabel: 'Start enrollment',
    ...extra,
  })

  it("points a call to action at the page's current path", () => {
    const [block] = toPageBlocks([cta({ linkType: 'page', page: 5, href: '/stale' })], paths)
    expect(block).toMatchObject({ kind: 'callToAction', href: '/enroll' })
  })

  it('drops a call to action whose page has no current path — a button that goes nowhere', () => {
    expect(toPageBlocks([cta({ linkType: 'page', page: 99 })], paths)).toEqual([])
    expect(toPageBlocks([cta({ linkType: 'page', page: 5 })])).toEqual([])
  })

  it('keeps a call to action saved before link types existed', () => {
    const [block] = toPageBlocks([cta({ href: '/apply' })], paths)
    expect(block).toMatchObject({ href: '/apply' })
  })

  const cards = (...rows: Record<string, unknown>[]) => [
    {
      blockType: 'cardGrid',
      id: 'g',
      cards: rows.map((row, i) => ({ title: `Card ${i}`, ...row })),
    },
  ]
  const hrefs = (blocks: ReturnType<typeof toPageBlocks>) =>
    blocks[0]?.kind === 'cardGrid' ? blocks[0].cards.map((card) => card.href) : null

  it('links a card to a page, an address, or nothing', () => {
    const result = toPageBlocks(
      cards(
        { linkType: 'page', page: 5 },
        { linkType: 'address', href: '/athletics' },
        { linkType: 'none', href: '/ignored' },
        { href: '/legacy' },
        {},
      ),
      paths,
    )
    expect(hrefs(result)).toEqual(['/enroll', '/athletics', null, '/legacy', null])
  })

  it('keeps a card whose page has no current path, without its link', () => {
    expect(hrefs(toPageBlocks(cards({ linkType: 'page', page: 99 }), paths))).toEqual([null])
  })

  it('resolves page links in the words of a text block and an accordion', () => {
    const words = lexical({
      type: 'paragraph',
      children: [
        {
          type: 'link',
          fields: { linkType: 'internal', doc: { relationTo: 'pages', value: 5 } },
          children: [{ type: 'text', text: 'Enroll', format: 0 }],
        },
      ],
    })
    const [text, accordion] = toPageBlocks(
      [
        { blockType: 'richText', id: 't', content: words },
        { blockType: 'accordion', id: 'a', items: [{ heading: 'How?', content: words }] },
      ],
      paths,
    )
    expect(JSON.stringify(text)).toContain('"href":"/enroll"')
    expect(JSON.stringify(accordion)).toContain('"href":"/enroll"')
  })
})

/**
 * A staff list (Jason, 2026-11-13) — its SETTINGS only: the group or sub-group it shows. The
 * staff are loaded by the resolve pass (`listStaff`), as a calendar's events are.
 */
describe('toPageBlocks — staff list', () => {
  it('maps the heading and the group, by id', () => {
    expect(
      toPageBlocks([
        { blockType: 'staffList', id: 's', heading: '  Our counselors ', group: { id: 7 } },
      ]),
    ).toEqual([
      {
        kind: 'staffList',
        id: 's',
        heading: 'Our counselors',
        group: '7',
        maxColumns: 3,
        emailDisplay: 'address',
      },
    ])
    expect(toPageBlocks([{ blockType: 'staffList', id: 's', group: 7 }])).toEqual([
      {
        kind: 'staffList',
        id: 's',
        heading: null,
        group: '7',
        maxColumns: 3,
        emailDisplay: 'address',
      },
    ])
  })

  it('how to show an email, as school leaders (Jason, 2026-12-14): name, icon, or the address', () => {
    const shown = (emailDisplay: unknown) =>
      toPageBlocks([{ blockType: 'staffList', id: 's', group: 7, emailDisplay }])[0]
    expect(shown('name')).toMatchObject({ emailDisplay: 'name' })
    expect(shown('icon')).toMatchObject({ emailDisplay: 'icon' })
    expect(shown('address')).toMatchObject({ emailDisplay: 'address' })
    expect(shown('banner')).toMatchObject({ emailDisplay: 'address' })
    expect(shown(undefined)).toMatchObject({ emailDisplay: 'address' })
  })

  // Jason, 2026-11-13: "a maximum of n columns, whether there is one staff member or 500".
  it('the most people side by side: 1 to 4, 3 unless set, anything else 3', () => {
    const max = (maxColumns: unknown) =>
      (
        toPageBlocks([{ blockType: 'staffList', id: 's', group: 7, maxColumns }])[0] as {
          maxColumns: number
        }
      ).maxColumns
    expect([max('1'), max('2'), max('3'), max('4')]).toEqual([1, 2, 3, 4])
    expect([max(1), max(4)]).toEqual([1, 4])
    expect([max(undefined), max(null), max('5'), max('0'), max('two')]).toEqual([3, 3, 3, 3, 3])
  })

  it('a staff list with no group is DROPPED — nobody chose whose staff', () => {
    expect(toPageBlocks([{ blockType: 'staffList', id: 's' }])).toEqual([])
    expect(toPageBlocks([{ blockType: 'staffList', id: 's', group: null }])).toEqual([])
  })
})

/**
 * An image and a hero (Jason, 2026-11-13) — their SETTINGS: the library file they show, by id.
 * The image itself (address, sizes, alt) is loaded by the resolve pass. No image: dropped.
 */
describe('toPageBlocks — image', () => {
  it('maps the file and the caption', () => {
    expect(
      toPageBlocks([{ blockType: 'image', id: 'i', image: { id: 12 }, caption: '  The gym  ' }]),
    ).toEqual([{ kind: 'image', id: 'i', image: '12', caption: 'The gym' }])
    expect(toPageBlocks([{ blockType: 'image', id: 'i', image: 12 }])).toEqual([
      { kind: 'image', id: 'i', image: '12', caption: null },
    ])
  })

  it('no image chosen: dropped', () => {
    expect(toPageBlocks([{ blockType: 'image', id: 'i', caption: 'x' }])).toEqual([])
  })
})

/** A document list (Jason, 2026-11-16): one library folder; its documents come from the resolve pass. */
describe('toPageBlocks — document list', () => {
  it('its heading and folder, by id', () => {
    expect(
      toPageBlocks([{ blockType: 'documentList', id: 'd', heading: ' Forms ', folder: { id: 4 } }]),
    ).toEqual([{ kind: 'documentList', id: 'd', heading: 'Forms', folder: '4' }])
    expect(toPageBlocks([{ blockType: 'documentList', id: 'd', folder: 4 }])).toEqual([
      { kind: 'documentList', id: 'd', heading: null, folder: '4' },
    ])
  })

  it('no folder chosen: dropped', () => {
    expect(toPageBlocks([{ blockType: 'documentList', id: 'd', heading: 'Forms' }])).toEqual([])
  })
})

describe('toPageBlocks — hero', () => {
  it('an image alone is a hero — the words are optional (Jason)', () => {
    expect(toPageBlocks([{ blockType: 'hero', id: 'h', image: 12 }])).toEqual([
      {
        kind: 'hero',
        id: 'h',
        images: ['12'],
        heading: null,
        subheading: null,
        href: null,
        linkLabel: null,
        newTab: false,
      },
    ])
  })

  it('with a heading, a subheading and a button', () => {
    expect(
      toPageBlocks([
        {
          blockType: 'hero',
          id: 'h',
          image: 12,
          heading: ' Welcome ',
          subheading: 'Home of the Hawks',
          linkType: 'address',
          href: '/enroll',
          linkLabel: 'Start enrollment',
          newTab: true,
        },
      ]),
    ).toEqual([
      {
        kind: 'hero',
        id: 'h',
        images: ['12'],
        heading: 'Welcome',
        subheading: 'Home of the Hawks',
        href: '/enroll',
        linkLabel: 'Start enrollment',
        newTab: true,
      },
    ])
  })

  it('a button needs both its address and its words, or there is none', () => {
    const [noWords] = toPageBlocks([
      { blockType: 'hero', id: 'h', image: 12, linkType: 'address', href: '/enroll' },
    ])
    expect(noWords).toMatchObject({ href: null, linkLabel: null })
    const [nothing] = toPageBlocks([
      { blockType: 'hero', id: 'h', image: 12, linkType: 'none', linkLabel: 'Go' },
    ])
    expect(nothing).toMatchObject({ href: null, linkLabel: null })
  })

  it('no image: dropped', () => {
    expect(toPageBlocks([{ blockType: 'hero', id: 'h', heading: 'Welcome' }])).toEqual([])
  })

  // Jason, 2026-12-14 (Bold Plus): up to five photos, clicked through — the first, then "more".
  it('the first photo, then the more photos in order — five at most, gone ones skipped', () => {
    const images = (morePhotos: unknown) =>
      (
        toPageBlocks([{ blockType: 'hero', id: 'h', image: 12, morePhotos }])[0] as {
          images: string[]
        }
      ).images
    expect(images([{ image: 13 }, { image: { id: 14 } }])).toEqual(['12', '13', '14'])
    expect(images([{ image: null }, {}, { image: 15 }])).toEqual(['12', '15'])
    expect(images([20, 21, 22, 23, 24, 25].map((image) => ({ image })))).toEqual([
      '12',
      '20',
      '21',
      '22',
      '23',
    ])
    expect(images(undefined)).toEqual(['12'])
    expect(images('junk')).toEqual(['12'])
  })

  it('more photos without a first photo: dropped — the first is required', () => {
    expect(toPageBlocks([{ blockType: 'hero', id: 'h', morePhotos: [{ image: 13 }] }])).toEqual([])
  })
})

/**
 * Quick tiles (Jason, 2026-12-14; Bold Plus): icon tiles that link somewhere — Lunch menu, Bell
 * schedule, Enroll. A tile IS a link: no words or nowhere to go, and it is left out.
 */
describe('toPageBlocks — quick tiles', () => {
  const tiles = (rows: unknown[], extra: Record<string, unknown> = {}) =>
    toPageBlocks(
      [{ blockType: 'quickTiles', id: 'q', tiles: rows, ...extra }],
      new Map([['5', '/enroll']]),
    )

  it('each tile: its words, where it goes, its icon, and whether it opens a new tab', () => {
    expect(
      tiles(
        [
          { label: ' Lunch menu ', linkType: 'address', href: '/lunch', icon: 'lunch' },
          { label: 'Enroll', linkType: 'page', page: 5, icon: 'enroll', newTab: true },
        ],
        { heading: ' Quick links ' },
      ),
    ).toEqual([
      {
        kind: 'quickTiles',
        id: 'q',
        heading: 'Quick links',
        tiles: [
          { label: 'Lunch menu', href: '/lunch', icon: 'lunch', newTab: false },
          { label: 'Enroll', href: '/enroll', icon: 'enroll', newTab: true },
        ],
      },
    ])
  })

  it('an icon it does not know is the plain link icon', () => {
    const [block] = tiles([{ label: 'X', linkType: 'address', href: '/x', icon: 'rocket' }])
    expect(block).toMatchObject({ tiles: [{ icon: 'link' }] })
    const [none] = tiles([{ label: 'X', linkType: 'address', href: '/x' }])
    expect(none).toMatchObject({ tiles: [{ icon: 'link' }] })
  })

  it('a tile with no words, or nowhere to go, is left out; no tiles left, no section', () => {
    const [block] = tiles([
      { label: '', linkType: 'address', href: '/a' },
      { label: 'Gone', linkType: 'page', page: 99 },
      { label: 'Kept', linkType: 'address', href: '/kept' },
    ])
    expect(block).toMatchObject({ tiles: [{ label: 'Kept' }] })
    expect(tiles([{ label: 'Gone', linkType: 'none' }])).toEqual([])
    expect(toPageBlocks([{ blockType: 'quickTiles', id: 'q' }])).toEqual([])
  })
})

/**
 * A school's administrators (Jason, 2026-12-11): only a heading; the people are the site's own
 * approved list, read by the resolve pass.
 */
describe('toPageBlocks — school leaders', () => {
  it('maps the heading, and needs nothing else', () => {
    expect(
      toPageBlocks([{ blockType: 'schoolLeaders', id: 'l', heading: '  Our administrators ' }]),
    ).toEqual([
      { kind: 'schoolLeaders', id: 'l', heading: 'Our administrators', emailDisplay: 'address' },
    ])
    expect(toPageBlocks([{ blockType: 'schoolLeaders', id: 'l' }])).toEqual([
      { kind: 'schoolLeaders', id: 'l', heading: null, emailDisplay: 'address' },
    ])
  })

  it('how to show an email (Jason, 2026-12-14): the name, an icon, or the address — anything else, the address', () => {
    const shown = (emailDisplay: unknown) =>
      toPageBlocks([{ blockType: 'schoolLeaders', id: 'l', emailDisplay }])[0]
    expect(shown('name')).toMatchObject({ emailDisplay: 'name' })
    expect(shown('icon')).toMatchObject({ emailDisplay: 'icon' })
    expect(shown('address')).toMatchObject({ emailDisplay: 'address' })
    expect(shown('banner')).toMatchObject({ emailDisplay: 'address' })
    expect(shown(null)).toMatchObject({ emailDisplay: 'address' })
  })
})

/**
 * The Principal's message (Jason, 2026-12-14; Bold Plus): the principal — name, title, photo — from
 * the school's administrators list (resolved later), and here only what the section holds: its
 * heading, the message in paragraphs, a photo behind it, and an optional "read more" button.
 */
describe('toPageBlocks — principal’s message', () => {
  it('the message in paragraphs (a blank line between), the photo behind, a button', () => {
    expect(
      toPageBlocks([
        {
          blockType: 'principalMessage',
          id: 'p',
          heading: ' From the principal ',
          message: 'Welcome back, Eagles!\n\nThis year we start a new reading program.\n',
          background: 12,
          linkType: 'address',
          href: '/principal',
          linkLabel: 'Read the full message',
          newTab: false,
        },
      ]),
    ).toEqual([
      {
        kind: 'principalMessage',
        id: 'p',
        heading: 'From the principal',
        message: ['Welcome back, Eagles!', 'This year we start a new reading program.'],
        background: '12',
        href: '/principal',
        linkLabel: 'Read the full message',
        newTab: false,
      },
    ])
  })

  it('no heading, no photo, no button: still the message', () => {
    expect(toPageBlocks([{ blockType: 'principalMessage', id: 'p', message: 'Hello.' }])).toEqual([
      {
        kind: 'principalMessage',
        id: 'p',
        heading: null,
        message: ['Hello.'],
        background: null,
        href: null,
        linkLabel: null,
        newTab: false,
      },
    ])
  })

  it('a button needs its address and its words; no message at all, no section', () => {
    const [noWords] = toPageBlocks([
      { blockType: 'principalMessage', id: 'p', message: 'Hi.', linkType: 'address', href: '/x' },
    ])
    expect(noWords).toMatchObject({ href: null, linkLabel: null })
    expect(toPageBlocks([{ blockType: 'principalMessage', id: 'p', message: '  \n\n ' }])).toEqual(
      [],
    )
  })
})

/**
 * The Board of Trustees card (Jason, 2026-12-15; Bold Plus): the Board calendar its next meeting
 * comes from (resolved later), and links to the
 * agendas and minutes, the members and the recordings — each a page on the site or an address.
 */
describe('toPageBlocks — Board of Trustees card', () => {
  it('the calendar, and its links in their own order — a page by the path it has today', () => {
    expect(
      toPageBlocks(
        [
          {
            blockType: 'boardCard',
            id: 'b',
            heading: ' Our board ',
            calendar: { id: 3, name: 'Board' },
            watchMeetings: { linkType: 'address', href: 'https://video.example.org/board' },
            boardMembers: { linkType: 'page', page: 7, href: '/left-over' },
            agendas: { linkType: 'address', href: '/board/agendas' },
          },
        ],
        new Map([['7', '/board/members']]),
      ),
    ).toEqual([
      {
        kind: 'boardCard',
        id: 'b',
        heading: 'Our board',
        calendar: '3',
        links: [
          { kind: 'agendas', href: '/board/agendas' },
          { kind: 'boardMembers', href: '/board/members' },
          { kind: 'watchMeetings', href: 'https://video.example.org/board' },
        ],
      },
    ])
  })

  it('drops a link set to nothing, unsafe, or to a page that is not live', () => {
    expect(
      toPageBlocks([
        {
          blockType: 'boardCard',
          id: 'b',
          agendas: { linkType: 'address', href: '/agendas' },
          boardMembers: { linkType: 'page', page: 99 },
          watchMeetings: { linkType: 'address', href: 'javascript:alert(1)' },
        },
        {
          blockType: 'boardCard',
          id: 'c',
          calendar: 3,
          agendas: { linkType: 'none', href: '/left-over' },
        },
      ]),
    ).toEqual([
      {
        kind: 'boardCard',
        id: 'b',
        heading: null,
        calendar: null,
        links: [{ kind: 'agendas', href: '/agendas' }],
      },
      {
        kind: 'boardCard',
        id: 'c',
        heading: null,
        calendar: '3',
        links: [],
      },
    ])
  })

  it('no calendar and no links: no section', () => {
    expect(toPageBlocks([{ blockType: 'boardCard', id: 'b', heading: 'Board' }])).toEqual([])
  })
})

/**
 * The School card (Jason, 2026-12-15; Bold Plus): the section holds only its heading — what it
 * shows is the site's own, from Site settings (resolved later).
 */
describe('toPageBlocks — school card', () => {
  it('is its heading, trimmed, or none', () => {
    expect(
      toPageBlocks([
        { blockType: 'schoolCard', id: 'a', heading: ' Front office ' },
        { blockType: 'schoolCard', id: 'b' },
      ]),
    ).toEqual([
      { kind: 'schoolCard', id: 'a', heading: 'Front office' },
      { kind: 'schoolCard', id: 'b', heading: null },
    ])
  })
})

/**
 * The numbers band (Jason, 2026-12-15; Bold Plus): its heading and the photo behind it — the
 * figures are the site's own, from Site settings (resolved later).
 */
describe('toPageBlocks — numbers band', () => {
  it('is its heading and its photo, or neither', () => {
    expect(
      toPageBlocks([
        { blockType: 'numbersBand', id: 'a', heading: ' DDTwo by the numbers ', background: 12 },
        { blockType: 'numbersBand', id: 'b' },
      ]),
    ).toEqual([
      { kind: 'numbersBand', id: 'a', heading: 'DDTwo by the numbers', background: '12' },
      { kind: 'numbersBand', id: 'b', heading: null, background: null },
    ])
  })
})

/**
 * A section's width and height (Jason, 2026-12-15): fixed choices. What the design gives a section
 * is left out, so a section saved before the choice existed is exactly as it was.
 */
describe('toPageBlocks — a section’s width and height', () => {
  const rows = {
    hero: { image: 12 },
    quickTiles: { tiles: [{ label: 'Lunch', linkType: 'address', href: '/lunch' }] },
    principalMessage: { message: 'Hello.' },
    calendar: { calendars: [4], display: 'row' },
    numbersBand: {},
  }
  const look = (blockType: keyof typeof rows, over: object) => {
    const [block] = toPageBlocks([{ blockType, id: 'x', ...rows[blockType], ...over }])
    const { width, height } = block as { width?: string; height?: string }
    return { width, height }
  }

  it.each([
    ['hero', { width: 'contained' }, 'contained'],
    ['hero', { width: 'full' }, 'full'],
    ['principalMessage', { width: 'contained' }, 'contained'],
    ['principalMessage', { width: 'full' }, 'full'],
    ['quickTiles', { width: 'full' }, 'full'],
    ['calendar', { width: 'full' }, 'full'],
    ['numbersBand', { width: 'contained' }, 'contained'],
  ] as const)('%s takes %o', (blockType, over, width) => {
    expect(look(blockType, over).width).toBe(width)
  })

  it.each([
    ['hero', { width: 'standard' }],
    ['principalMessage', { width: 'standard' }],
    ['quickTiles', { width: 'contained' }],
    ['calendar', { width: 'contained' }],
    ['numbersBand', { width: 'full' }],
    ['hero', { width: 'enormous' }],
    ['hero', {}],
  ] as const)('%s with %o is as designed', (blockType, over) => {
    expect(look(blockType, over).width).toBeUndefined()
  })

  it('the hero and the numbers band take a height; medium is as designed', () => {
    for (const blockType of ['hero', 'numbersBand'] as const) {
      expect(look(blockType, { height: 'small' }).height).toBe('small')
      expect(look(blockType, { height: 'large' }).height).toBe('large')
      expect(look(blockType, { height: 'medium' }).height).toBeUndefined()
      expect(look(blockType, { height: '900px' }).height).toBeUndefined()
    }
  })

  it('a calendar’s width is its row’s: a list or a grid keeps its own', () => {
    expect(look('calendar', { display: 'grid', width: 'full' }).width).toBeUndefined()
  })
})

/** Meetings on a page (Jason, 2026-12-15): which type, and a heading; the meetings are loaded later. */
describe('toPageBlocks — meeting dates, and meetings', () => {
  it('a type of meeting and an optional heading', () => {
    expect(
      toPageBlocks([
        { blockType: 'meetingDates', id: 'a', meetingType: 'sic', heading: ' When we meet ' },
        { blockType: 'meetings', id: 'b', meetingType: 'other', districtType: { id: 4 } },
      ]),
    ).toEqual([
      { kind: 'meetingDates', id: 'a', heading: 'When we meet', type: 'sic', districtType: null },
      { kind: 'meetings', id: 'b', heading: null, type: 'other', districtType: '4' },
    ])
  })

  it('no type, or a district one with none chosen: dropped', () => {
    expect(
      toPageBlocks([
        { blockType: 'meetings', id: 'a' },
        { blockType: 'meetingDates', id: 'b', meetingType: 'other' },
        { blockType: 'meetings', id: 'c', meetingType: 'board' },
      ]),
    ).toEqual([])
  })
})
