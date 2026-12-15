import { describe, expect, it } from 'vitest'

import { diffLayout } from '@/admin/Approvals/page-diff'

/**
 * The approval diff for a page's components (Jason, 2026-11-04: schools compose). Approve stays
 * one click from the diff (`04` §4.2), so each change a school makes must read as one plain line:
 * what kind of section, what it says, and what happened to it. Matched by each section's id, so
 * an edit reads as an edit and a move as a move — not as one section removed and another added.
 */

const words = (id: string, text: string) => ({
  id,
  blockType: 'richText',
  content: { root: { children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] } },
})
const button = (id: string, label: string) => ({
  id,
  blockType: 'callToAction',
  heading: null,
  linkLabel: label,
  href: '/x',
})
const cards = (id: string, titles: string[]) => ({
  id,
  blockType: 'cardGrid',
  heading: null,
  cards: titles.map((title) => ({ title })),
})

describe('diffLayout', () => {
  it('says nothing changed when nothing did', () => {
    const layout = [words('a', 'Hello'), button('b', 'Enroll')]
    expect(diffLayout(layout, structuredClone(layout))).toEqual({ changes: [], unchanged: 2 })
  })

  it('names an added section by kind and what it says', () => {
    expect(diffLayout([], [words('a', 'Welcome to our school')]).changes).toEqual([
      { change: 'added', kind: 'Text', summary: 'Welcome to our school', where: null, words: null },
    ])
  })

  it('names a removed one', () => {
    expect(diffLayout([button('b', 'Enroll now')], []).changes).toEqual([
      { change: 'removed', kind: 'Button', summary: 'Enroll now', where: null, words: null },
    ])
  })

  it('shows a changed Text section as the lines that changed', () => {
    const [change] = diffLayout([words('a', 'Old line')], [words('a', 'New line')]).changes
    expect(change).toMatchObject({ change: 'changed', kind: 'Text', summary: 'New line' })
    expect(change?.words?.changes).toEqual([
      { change: 'removed', kind: 'paragraph', lines: ['Old line'] },
      { change: 'added', kind: 'paragraph', lines: ['New line'] },
    ])
  })

  it('shows another section changed by what it says now', () => {
    expect(diffLayout([cards('c', ['A'])], [cards('c', ['A', 'B'])]).changes).toEqual([
      { change: 'changed', kind: 'Cards', summary: 'A · B', where: null, words: null },
    ])
  })

  it('says a section moved — and only the one that did', () => {
    const before = [words('a', 'First'), words('b', 'Second'), words('c', 'Third')]
    const after = [before[0], before[2], before[1]]
    expect(diffLayout(before, after).changes).toEqual([
      { change: 'moved', kind: 'Text', summary: 'Third', where: null, words: null },
    ])
  })

  it('reports changes inside the district’s columns, saying which column', () => {
    const cols = (inSecond: unknown[]) => [
      {
        id: 'cols',
        blockType: 'columns',
        heading: 'Ways to help',
        columns: [
          { id: 'c1', heading: 'Volunteer', content: [] },
          { id: 'c2', heading: null, content: inSecond },
        ],
      },
    ]
    expect(diffLayout(cols([]), cols([words('t', 'Join the PTA')])).changes).toEqual([
      {
        change: 'added',
        kind: 'Text',
        summary: 'Join the PTA',
        where: 'In column 2 of “Ways to help”',
        words: null,
      },
    ])
  })

  it('shortens a long summary', () => {
    const [change] = diffLayout([], [words('a', 'x'.repeat(200))]).changes
    expect(change?.summary.length).toBeLessThanOrEqual(81)
    expect(change?.summary.endsWith('…')).toBe(true)
  })

  it('reads a missing or malformed layout as no sections', () => {
    expect(diffLayout(null, undefined)).toEqual({ changes: [], unchanged: 0 })
    expect(diffLayout('nonsense', [words('a', 'Hi')]).changes).toHaveLength(1)
  })
})

describe('the sections added in Phases 5 and 6 are named, not "Section"', () => {
  it('an image by its caption; a hero by its heading; a calendar and a staff list by kind', () => {
    const { changes } = diffLayout(
      [],
      [
        { id: 'i', blockType: 'image', image: 12, caption: 'The science fair' },
        { id: 'h', blockType: 'hero', image: 12, heading: 'Welcome' },
        { id: 'c', blockType: 'calendar', heading: 'Upcoming events', calendars: [1] },
        { id: 's', blockType: 'staffList', heading: 'Our counselors', group: 3 },
        { id: 'd', blockType: 'documentList', heading: 'Forms', folder: 4 },
      ],
    )
    expect(changes.map((c) => [c.kind, c.summary])).toEqual([
      ['Image', 'The science fair'],
      ['Hero', 'Welcome'],
      ['Calendar', 'Upcoming events'],
      ['Staff list', 'Our counselors'],
      ['Document list', 'Forms'],
    ])
  })
})

/** A school may choose a section's width and height (Jason, 2026-12-15): the queue says which. */
describe('diffLayout — a width or height changed', () => {
  const tiles = (over: object) => ({
    id: 'q',
    blockType: 'quickTiles',
    tiles: [{ id: 't', label: 'Lunch menu' }],
    ...over,
  })

  it('names the new choice after the section', () => {
    expect(
      diffLayout([tiles({ width: 'contained' })], [tiles({ width: 'full' })]).changes,
    ).toMatchObject([{ change: 'changed', summary: 'Lunch menu (width: Full width)' }])
    const band = (height: string) => ({ id: 'n', blockType: 'numbersBand', width: 'full', height })
    expect(diffLayout([band('medium')], [band('large')]).changes).toMatchObject([
      { change: 'changed', summary: '(height: Large)' },
    ])
  })

  it('says nothing of them when something else changed', () => {
    const [change] = diffLayout(
      [tiles({ width: 'full' })],
      [tiles({ width: 'full', tiles: [{ id: 't', label: 'Menus' }] })],
    ).changes
    expect(change?.summary).toBe('Menus')
  })
})
