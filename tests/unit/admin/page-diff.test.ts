import { describe, expect, it } from 'vitest'

import {
  diffPage,
  diffContactInfo,
  diffPapers,
  diffReportCard,
  diffPost,
} from '@/admin/Approvals/page-diff'

/**
 * The inline diff the district approves from (`04` §4.2): "field-by-field for typed content
 * and as a rendered-HTML comparison for rich text".
 *
 * `live` is the published page (null when it has never been published); `proposed` is the
 * version waiting. The diff is what the reviewer reads before one click publishes, so what it
 * leaves out is as important as what it shows: an unchanged field is not listed, and the body
 * is compared block by block so a one-line edit to a long page reads as one line.
 */

const text = (value: string, format = 0) => ({ type: 'text', text: value, format })
const para = (...children: unknown[]) => ({ type: 'paragraph', children })
const heading = (value: string, tag = 'h2') => ({ type: 'heading', tag, children: [text(value)] })
const list = (...items: string[]) => ({
  type: 'list',
  listType: 'bullet',
  children: items.map((item) => ({ type: 'listitem', children: [text(item)] })),
})
const body = (...children: unknown[]) => ({ root: { type: 'root', children } })

const live = {
  title: 'Bus routes',
  slug: 'bus-routes',
  visibility: 'public',
  meta: { title: null, description: null },
}

/** The body diff is an announcement's: a page has no body, its words are Text sections. */
const words = {
  ...live,
  body: body(para(text('Buses leave at 3:15.')), para(text('Route 4 is cancelled.'))),
}

describe('diffPage — typed fields', () => {
  it('lists nothing when nothing changed', () => {
    expect(diffPage(live, live)).toEqual({ isNew: false, fields: [], body: null })
  })

  it('lists a changed title with before and after', () => {
    const diff = diffPage(live, { ...live, title: 'Bus routes and times' })
    expect(diff.fields).toEqual([
      { field: 'title', label: 'Title', before: 'Bus routes', after: 'Bus routes and times' },
    ])
  })

  it('names visibility in words, not stored values', () => {
    const diff = diffPage(live, { ...live, visibility: 'staff' })
    expect(diff.fields).toEqual([
      { field: 'visibility', label: 'Who can see it', before: 'Anyone', after: 'Staff only' },
    ])
  })

  it('names the page width in words (Jason, 2026-12-17)', () => {
    expect(diffPage(live, { ...live, pageWidth: 'full' }).fields).toEqual([
      { field: 'pageWidth', label: 'Page width', before: 'Contained', after: 'Full width' },
    ])
    // A new page mentions it only when it is full width.
    expect(diffPage(null, { ...live, pageWidth: 'full' }).fields).toContainEqual({
      field: 'pageWidth',
      label: 'Page width',
      before: null,
      after: 'Full width',
    })
    // A page saved before the choice existed is contained: nothing changed.
    expect(diffPage(live, { ...live, pageWidth: 'contained' }).fields).toEqual([])
  })

  it('shows the address as the path it will have', () => {
    const diff = diffPage(live, { ...live, slug: 'buses' })
    expect(diff.fields).toEqual([
      { field: 'slug', label: 'Address', before: '/bus-routes', after: '/buses' },
    ])
  })

  it('reads the search fields inside the meta group', () => {
    const diff = diffPage(live, {
      ...live,
      meta: { title: 'Bus routes', description: 'When the buses leave.' },
    })
    expect(diff.fields).toEqual([
      { field: 'meta.title', label: 'Title in search results', before: null, after: 'Bus routes' },
      {
        field: 'meta.description',
        label: 'Description in search results',
        before: null,
        after: 'When the buses leave.',
      },
    ])
  })

  it('treats empty and missing text as the same thing', () => {
    expect(diffPage({ ...live, meta: { title: '' } }, { ...live, meta: {} }).fields).toEqual([])
  })

  it("shows a moved page by the parent's title when it was populated", () => {
    const diff = diffPage(
      { ...live, parent: null },
      { ...live, parent: { id: 9, title: 'Transportation' } },
    )
    expect(diff.fields).toEqual([
      {
        field: 'parent',
        label: 'Placed under',
        before: 'Top of the site',
        after: 'Transportation',
      },
    ])
  })

  it('compares an unpopulated parent by id', () => {
    expect(
      diffPage({ ...live, parent: 9 }, { ...live, parent: { id: 9, title: 'X' } }).fields,
    ).toEqual([])
  })
})

describe('diffPost — the words, block by block', () => {
  it('a reworded paragraph reads as one removed and one added, the rest unchanged', () => {
    const diff = diffPost(words, {
      ...live,
      body: body(para(text('Buses leave at 3:15.')), para(text('Route 4 runs as normal.'))),
    })
    expect(diff.body).toEqual({
      unchanged: 1,
      changes: [
        { change: 'removed', kind: 'paragraph', lines: ['Route 4 is cancelled.'] },
        { change: 'added', kind: 'paragraph', lines: ['Route 4 runs as normal.'] },
      ],
    })
  })

  it('an inserted block is only an addition', () => {
    const diff = diffPost(words, {
      ...live,
      body: body(
        para(text('Buses leave at 3:15.')),
        heading('Early release'),
        para(text('Route 4 is cancelled.')),
      ),
    })
    expect(diff.body).toEqual({
      unchanged: 2,
      changes: [{ change: 'added', kind: 'heading', lines: ['Early release'] }],
    })
  })

  it('a list is shown item by item', () => {
    const diff = diffPost(
      { ...words, body: body() },
      { ...words, body: body(list('Route 1', 'Route 2')) },
    )
    expect(diff.body).toEqual({
      unchanged: 0,
      changes: [{ change: 'added', kind: 'list', lines: ['Route 1', 'Route 2'] }],
    })
  })

  it('a link keeps its destination visible — the reviewer must see where it goes', () => {
    const link = {
      type: 'link',
      fields: { url: 'https://example.org/forms' },
      children: [text('the form')],
    }
    const diff = diffPost(
      { ...words, body: body() },
      { ...words, body: body(para(text('Fill in '), link)) },
    )
    expect(diff.body?.changes).toEqual([
      {
        change: 'added',
        kind: 'paragraph',
        lines: ['Fill in the form (https://example.org/forms)'],
      },
    ])
  })

  it('formatting-only changes are not hidden — bold text counts as different', () => {
    const diff = diffPost(words, {
      ...live,
      body: body(para(text('Buses leave at 3:15.', 1)), para(text('Route 4 is cancelled.'))),
    })
    expect(diff.body?.changes.map((c) => c.change)).toEqual(['removed', 'added'])
  })

  it('an empty body on both sides is no body change', () => {
    expect(diffPost({ ...words, body: null }, { ...words, body: body() }).body).toBeNull()
  })

  it('a malformed body never throws — it reads as empty', () => {
    expect(() =>
      diffPost({ ...words, body: 'nonsense' }, { ...words, body: { root: 7 } }),
    ).not.toThrow()
  })
})

describe('diffPage — a page that has never been published', () => {
  it('is new, and lists what it will have, each field as an addition', () => {
    const diff = diffPage(null, { ...live, meta: {} })
    expect(diff.isNew).toBe(true)
    expect(diff.fields).toEqual([
      { field: 'title', label: 'Title', before: null, after: 'Bus routes' },
      { field: 'slug', label: 'Address', before: null, after: '/bus-routes' },
      { field: 'visibility', label: 'Who can see it', before: null, after: 'Anyone' },
      { field: 'parent', label: 'Placed under', before: null, after: 'Top of the site' },
    ])
    expect(diff.body).toBeNull()
  })
})

/**
 * An announcement's diff — the same shape, its own fields. The district-only ones (where it is
 * shared, its date) are absent for the reason pages leave out `layout`: a school cannot write
 * them, so they are never what a school is asking to publish.
 */
describe('diffPost', () => {
  const post = {
    title: 'Picture day',
    slug: 'picture-day',
    excerpt: 'Smile.',
    visibility: 'public',
    syndication: { scope: 'this-tenant' },
    publishedDate: '2026-10-01T00:00:00.000Z',
    body: body(para(text('Thursday.'))),
  }

  it('lists nothing when nothing changed', () => {
    expect(diffPost(post, post)).toEqual({ isNew: false, fields: [], body: null })
  })

  it('lists a changed headline and summary in words', () => {
    const diff = diffPost(post, { ...post, title: 'Picture day moved', excerpt: '' })
    expect(diff.fields).toEqual([
      { field: 'title', label: 'Headline', before: 'Picture day', after: 'Picture day moved' },
      { field: 'excerpt', label: 'Summary', before: 'Smile.', after: null },
    ])
  })

  it('a new announcement lists headline, address and who can see it, then its words', () => {
    const diff = diffPost(null, post)
    expect(diff.isNew).toBe(true)
    expect(diff.fields.map((f) => [f.label, f.after])).toEqual([
      ['Headline', 'Picture day'],
      ['Address', '/news/picture-day'],
      ['Board', null],
      ['Summary', 'Smile.'],
      ['Who can see it', 'Anyone'],
    ])
    expect(diff.body?.changes).toEqual([
      { change: 'added', kind: 'paragraph', lines: ['Thursday.'] },
    ])
  })

  it('names the board and the tags, not their ids', () => {
    const before = {
      ...post,
      board: { id: 7, title: 'SHS → News' },
      tags: [{ id: 1, title: 'High' }],
    }
    const after = {
      ...post,
      board: { id: 8, title: 'SHS → Athletics' },
      tags: [
        { id: 2, title: 'Sports' },
        { id: 1, title: 'High' },
      ],
    }
    expect(diffPost(before, after).fields).toEqual([
      { field: 'board', label: 'Board', before: 'SHS → News', after: 'SHS → Athletics' },
      { field: 'tags', label: 'Tags', before: 'High', after: 'High, Sports' },
    ])
  })

  /** The image (Jason, 2026-11-13), named by the library file's title, as the board is. */
  it('names a changed image by its title', () => {
    const before = { ...post, heroImage: { id: 12, title: 'Gym' } }
    const after = { ...post, heroImage: { id: 13, title: 'Field' } }
    expect(diffPost(before, after).fields).toEqual([
      { field: 'heroImage', label: 'Image', before: 'Gym', after: 'Field' },
    ])
    expect(diffPost(post, { ...post, heroImage: 13 }).fields).toEqual([
      { field: 'heroImage', label: 'Image', before: null, after: '#13' },
    ])
    expect(diffPost(before, { ...before, heroImage: 12 }).fields).toEqual([])
  })

  it('the order tags were ticked in is not a change', () => {
    const one = {
      ...post,
      tags: [
        { id: 1, title: 'High' },
        { id: 2, title: 'Sports' },
      ],
    }
    const two = {
      ...post,
      tags: [
        { id: 2, title: 'Sports' },
        { id: 1, title: 'High' },
      ],
    }
    expect(diffPost(one, two).fields).toEqual([])
  })

  /** Sending readers to a page (Jason, 2026-12-08), named by the page's title, as the board is. */
  it('names the page a post sends readers to, and when it stops', () => {
    const sends = { ...post, linkMode: 'redirect', linkTarget: { id: 40, title: 'Lunch menu' } }
    expect(diffPost(post, sends).fields).toEqual([
      { field: 'linkTarget', label: 'Sends readers to', before: null, after: 'Lunch menu' },
    ])
    expect(
      diffPost(sends, { ...sends, linkTarget: { id: 41, title: 'Bus routes' } }).fields,
    ).toEqual([
      { field: 'linkTarget', label: 'Sends readers to', before: 'Lunch menu', after: 'Bus routes' },
    ])
    expect(diffPost(sends, { ...sends, linkMode: 'none' }).fields).toEqual([
      { field: 'linkTarget', label: 'Sends readers to', before: 'Lunch menu', after: null },
    ])
    // A page left chosen on a post showing its own words is not a change.
    expect(diffPost(post, { ...post, linkMode: 'none', linkTarget: 40 }).fields).toEqual([])
  })

  it('a new post that sends readers on lists the page', () => {
    const diff = diffPost(null, {
      ...post,
      linkMode: 'redirect',
      linkTarget: { id: 40, title: 'Lunch menu' },
    })
    expect(diff.fields.map((f) => [f.label, f.after])).toContainEqual([
      'Sends readers to',
      'Lunch menu',
    ])
  })

  it('ignores the district-only fields', () => {
    const shared = { ...post, syndication: { scope: 'district-wide' }, publishedDate: null }
    expect(diffPost(post, shared).fields).toEqual([])
  })
})

/** A school's State Report Card in the queue (Jason, 2026-12-15): the old address and the new. */
describe('diffReportCard', () => {
  it('shows the address it was and the address it would be', () => {
    expect(
      diffReportCard(
        { url: 'https://screportcards.com/old' },
        { url: 'https://screportcards.com/new' },
      ),
    ).toEqual({
      isNew: false,
      fields: [
        {
          field: 'url',
          label: 'Report card address',
          before: 'https://screportcards.com/old',
          after: 'https://screportcards.com/new',
        },
      ],
      body: null,
    })
  })

  it('a first one is new', () => {
    expect(diffReportCard(null, { url: 'https://screportcards.com/a' })).toMatchObject({
      isNew: true,
      fields: [{ before: null, after: 'https://screportcards.com/a' }],
    })
  })
})

/** Contact information in the queue (Jason, 2026-12-15): each detail that changed, as visitors read it. */
describe('diffContactInfo', () => {
  const live = {
    street: '1 Alpha Road',
    city: 'Summerville',
    state: 'SC',
    zip: '29483',
    phone: '843-555-0100',
    officeHours: 'Monday–Friday\n8 to 4',
  }

  it('only what changed; the address as one', () => {
    const diff = diffContactInfo(live, { ...live, street: '2 Alpha Road', phone: '843-555-0199' })
    expect(diff.fields).toEqual([
      {
        field: 'address',
        label: 'Address',
        before: '1 Alpha Road, Summerville, SC 29483',
        after: '2 Alpha Road, Summerville, SC 29483',
      },
      { field: 'phone', label: 'Phone', before: '843-555-0100', after: '843-555-0199' },
    ])
  })

  it('a detail taken away is shown going', () => {
    const { officeHours: _gone, ...rest } = live
    expect(diffContactInfo(live, rest).fields).toEqual([
      { field: 'officeHours', label: 'Office hours', before: 'Monday–Friday, 8 to 4', after: null },
    ])
  })
})

/** A meeting's papers in the queue (Jason, 2026-12-15): the lines of the two texts that changed. */
describe('diffPapers', () => {
  const words = (...lines: string[]) => ({
    root: {
      type: 'root',
      version: 1,
      children: lines.map((text) => ({
        type: 'paragraph',
        version: 1,
        children: [{ type: 'text', text, version: 1 }],
      })),
    },
  })

  it('new ones: what they say', () => {
    const diff = diffPapers(null, { agenda: words('Budget', 'Safety') })
    expect(diff).toMatchObject({ isNew: true, fields: [] })
    expect(diff.sections).toMatchObject({
      caption: 'The agenda and minutes',
      changes: [{ change: 'added', kind: 'Agenda', words: { changes: [{ change: 'added' }, {}] } }],
    })
  })

  it('minutes added later: only the minutes', () => {
    const live = { agenda: words('Budget') }
    const diff = diffPapers(live, { ...live, minutes: words('Six members present.') })
    expect(diff.sections?.changes).toHaveLength(1)
    expect(diff.sections?.changes[0]).toMatchObject({ change: 'added', kind: 'Minutes' })
  })

  it('one line changed: that line', () => {
    const diff = diffPapers({ agenda: words('A', 'B') }, { agenda: words('A', 'C') })
    expect(diff.sections?.changes[0]).toMatchObject({
      change: 'changed',
      kind: 'Agenda',
      words: { unchanged: 1 },
    })
  })

  it('minutes cleared: shown going', () => {
    const diff = diffPapers({ minutes: words('Six present.') }, { minutes: words() })
    expect(diff.sections?.changes).toMatchObject([{ change: 'removed', kind: 'Minutes' }])
  })
})
