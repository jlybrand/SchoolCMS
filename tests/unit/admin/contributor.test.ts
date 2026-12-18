import { describe, expect, it } from 'vitest'

import { contributorMenu, contributorTasks } from '@/admin/Contributor/contributor'
import {
  boardRows,
  coveredBy,
  keepOnly,
  pagePaths,
  toggleBoard,
  togglePage,
} from '@/admin/Contributor/picks'
import { pageTree } from '@/admin/SitePages/site-pages'
import { checkNewPage } from '@/admin/SchoolPlane/school-plane'

/** A contributor's screens (Jason, 2026-12-18): only what they were given, and how it is chosen. */
const TREE = pageTree([
  { id: 1, title: 'Home', slug: 'home' },
  { id: 10, title: 'Counseling', slug: 'counseling' },
  { id: 11, title: 'College', slug: 'college', parent: 10 },
  { id: 12, title: 'Aid', slug: 'aid', parent: 11 },
  { id: 20, title: 'Finance', slug: 'finance' },
])

describe('what a contributor is offered', () => {
  const labels = (has: { pages: boolean; boards: boolean }) => ({
    tasks: contributorTasks(has).map((t) => t.label),
    menu: contributorMenu(has).map((m) => m.label),
  })

  it('pages only', () => {
    expect(labels({ pages: true, boards: false })).toEqual({
      tasks: ['Update a page', 'Add a page', 'Upload a file'],
      menu: ['Pages', 'Upload a file'],
    })
  })

  it('boards only', () => {
    expect(labels({ pages: false, boards: true })).toEqual({
      tasks: ['Add a post', 'Update a post', 'Upload a file'],
      menu: ['Posts', 'Upload a file'],
    })
  })

  it('both', () => {
    expect(labels({ pages: true, boards: true }).tasks).toEqual([
      'Add a post',
      'Update a post',
      'Update a page',
      'Add a page',
      'Upload a file',
    ])
  })

  it('nothing chosen: nothing that would refuse them', () => {
    expect(labels({ pages: false, boards: false })).toEqual({ tasks: [], menu: [] })
  })

  it('no menu item slides out a list of the whole site', () => {
    expect(contributorMenu({ pages: true, boards: true }).every((m) => !m.panel)).toBe(true)
  })
})

describe('choosing someone’s pages', () => {
  it('a chosen page covers those under it, and names which', () => {
    expect(coveredBy(TREE, ['10']).get('12')).toBe('Counseling')
    expect(coveredBy(TREE, ['10']).has('10')).toBe(false)
    expect(coveredBy(TREE, ['10']).has('20')).toBe(false)
  })

  it('choosing one drops the pages under it, which it now covers', () => {
    expect(togglePage(TREE, ['12', '20'], '10', true)).toEqual(['20', '10'])
    expect(togglePage(TREE, ['20', '10'], '10', false)).toEqual(['20'])
  })

  it('a change of site drops what is not on the new one', () => {
    expect(keepOnly(['10', '99'], ['1', '10'])).toEqual(['10'])
  })
})

describe('where a new page may go', () => {
  it('each of their pages by its path, from the section down', () => {
    expect(pagePaths(TREE, new Set(['10', '11', '12']))).toEqual([
      { id: '10', label: 'Counseling' },
      { id: '11', label: 'Counseling › College' },
      { id: '12', label: 'Counseling › College › Aid' },
    ])
  })

  it('a section deep in the site starts at itself: the page above is not theirs', () => {
    expect(pagePaths(TREE, new Set(['12']))).toEqual([{ id: '12', label: 'Aid' }])
  })

  it('is asked when there are several, taken when there is one', () => {
    const check = (parents: string[], parent?: string) =>
      checkNewPage({ title: 'New', schools: [7], parents, parent })
    expect(check(['10'])).toMatchObject({ ok: true, school: 7, parent: '10' })
    expect(check(['10', '11'], '11')).toMatchObject({ ok: true, parent: '11' })
    expect(check(['10', '11'])).toMatchObject({ ok: false, errors: { parent: expect.any(String) } })
    expect(check(['10', '11'], '99')).toMatchObject({ ok: false })
    expect(check([])).toMatchObject({ ok: false })
  })

  it('a school manager is not asked', () => {
    expect(checkNewPage({ title: 'New', schools: [7] })).toEqual({
      ok: true,
      title: 'New',
      school: 7,
    })
  })
})

describe('choosing someone’s boards', () => {
  it('by folder and board, A to Z', () => {
    expect(
      boardRows([
        { id: 6, title: 'School A → News' },
        { id: 5, title: 'Athletics → Scores' },
        { id: 7 },
      ]),
    ).toEqual([
      { id: '5', label: 'Athletics → Scores' },
      { id: '7', label: 'Board 7' },
      { id: '6', label: 'School A → News' },
    ])
  })

  it('ticks and unticks', () => {
    expect(toggleBoard(['5'], '6', true)).toEqual(['5', '6'])
    expect(toggleBoard(['5', '6'], '5', false)).toEqual(['6'])
    expect(toggleBoard(['5'], '5', true)).toEqual(['5'])
  })
})
