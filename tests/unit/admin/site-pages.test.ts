import { describe, expect, it } from 'vitest'

import {
  ancestorsOf,
  moveChoices,
  moveRequest,
  pageOnScreen,
  pageSettingsHref,
  pageStatusLabels,
  pageTree,
  siteChoices,
  type PageNode,
  type PageRow,
} from '@/admin/SitePages/site-pages'

/**
 * A site's pages, as the Pages panel lists them (Jason, 2026-11-18; 2026-12-16) — PURE: how the pages
 * nest, what each row says about itself, and where a page may move.
 */

const row = (
  id: number,
  title: string,
  parent: number | null = null,
  extra: Partial<PageRow> = {},
) => ({ id, title, slug: title.toLowerCase(), parent, _status: 'published', ...extra }) as PageRow

const shape = (nodes: ReturnType<typeof pageTree>): unknown =>
  nodes.map((n) => (n.children.length ? [n.title, shape(n.children)] : n.title))

describe('pageTree — how the pages nest', () => {
  it('nests children under their parent, A–Z at every level', () => {
    const tree = pageTree([
      row(1, 'Families'),
      row(2, 'About'),
      row(3, 'Staff', 2),
      row(4, 'Bell schedule', 2),
      row(5, 'Lunch', 1),
    ])
    expect(shape(tree)).toEqual([
      ['About', ['Bell schedule', 'Staff']],
      ['Families', ['Lunch']],
    ])
  })

  it('puts the front page first, and marks it', () => {
    const tree = pageTree([row(1, 'About'), row(2, 'Welcome', null, { slug: 'home' })])
    expect(tree.map((n) => [n.title, n.frontPage])).toEqual([
      ['Welcome', true],
      ['About', false],
    ])
  })

  it('accepts a populated parent', () => {
    const tree = pageTree([row(1, 'About'), { ...row(2, 'Staff'), parent: { id: 1 } }])
    expect(shape(tree)).toEqual([['About', ['Staff']]])
  })

  it('a page whose parent is not listed goes to the top and is marked, never lost', () => {
    const tree = pageTree([row(1, 'About'), row(2, 'Staff', 99)])
    expect(tree.map((n) => [n.title, n.orphan])).toEqual([
      ['About', false],
      ['Staff', true],
    ])
  })

  it('a parent cycle terminates, and every page still appears once', () => {
    const tree = pageTree([row(1, 'A', 2), row(2, 'B', 1), row(3, 'C')])
    const all: string[] = []
    const walk = (nodes: ReturnType<typeof pageTree>) =>
      nodes.forEach((n) => {
        all.push(n.title)
        walk(n.children)
      })
    walk(tree)
    expect(all.sort()).toEqual(['A', 'B', 'C'])
  })

  it('an untitled page is still listed', () => {
    const tree = pageTree([row(1, '')])
    expect(tree[0]?.title).toBe('Untitled page')
  })

  it('ids are strings', () => {
    expect(pageTree([row(7, 'About')])[0]?.id).toBe('7')
  })
})

describe('pageStatusLabels — what a row says about itself', () => {
  it('a live page', () => {
    expect(pageStatusLabels({ _status: 'published' })).toEqual(['Live'])
  })

  it('a page never made live', () => {
    expect(pageStatusLabels({ _status: 'draft' })).toEqual(['Not live yet'])
  })

  it('a live page with changes waiting', () => {
    expect(pageStatusLabels({ _status: 'published', reviewState: 'submitted' })).toEqual([
      'Live',
      'Sent for approval',
    ])
  })

  it('changes asked for', () => {
    expect(pageStatusLabels({ _status: 'draft', reviewState: 'changes-requested' })).toEqual([
      'Not live yet',
      'Needs changes',
    ])
  })
})

describe('a live page with changes not published', () => {
  it('is live: the list is of newest versions, so what is on the site is told apart (2026-12-16)', () => {
    expect(pageStatusLabels({ _status: 'draft' }, true)).toEqual(['Live', 'Changes not published'])
    expect(pageStatusLabels({ _status: 'draft', reviewState: 'submitted' }, true)).toEqual([
      'Live',
      'Sent for approval',
    ])
    const [edited, never] = pageTree(
      [row(1, 'About', null, { _status: 'draft' }), row(2, 'Bus', null, { _status: 'draft' })],
      new Set(['1']),
    )
    expect([edited?.live, edited?.changed]).toEqual([true, true])
    expect([never?.live, never?.changed]).toEqual([false, true])
  })
})

const SITE = pageTree([
  row(1, 'Welcome', null, { slug: 'home' }),
  row(2, 'Families'),
  row(3, 'Enrollment', 2),
  row(4, 'New students', 3),
  row(5, 'About'),
])
const node = (id: string, nodes: readonly PageNode[] = SITE): PageNode =>
  nodes
    .flatMap((n) => (n.id === id ? [n] : n.children.length ? [node(id, n.children)] : []))
    .filter(Boolean)[0] as PageNode

describe('ancestorsOf — what opens so the page on screen can be seen', () => {
  it('its parents, not itself; none for a top page or one not here', () => {
    expect([...ancestorsOf(SITE, '4')].sort()).toEqual(['2', '3'])
    expect([...ancestorsOf(SITE, '5')]).toEqual([])
    expect([...ancestorsOf(SITE, null)]).toEqual([])
    expect([...ancestorsOf(SITE, '99')]).toEqual([])
  })
})

describe('moveChoices — where a page may go', () => {
  it('anywhere but under itself, its own child pages, the front page, or where it is', () => {
    expect(moveChoices(SITE, '3')).toEqual([
      { id: '', label: 'Top level' },
      { id: '5', label: 'About' },
    ])
    expect(moveChoices(SITE, '5').map((c) => c.label)).toEqual([
      'Families',
      'Families › Enrollment',
      'Families › Enrollment › New students',
    ])
  })
})

describe('moveRequest — a move never publishes, or hides, anything else', () => {
  const at = (over: Partial<PageNode>) => ({ ...node('3'), ...over })

  it('a live page with nothing waiting moves on the site at once', () => {
    expect(moveRequest(at({ live: true, changed: false }), '5')).toEqual({
      query: 'depth=0',
      data: { parent: 5, _status: 'published' },
    })
  })

  it('one with unpublished changes, or not live, moves in its draft', () => {
    for (const live of [true, false])
      expect(moveRequest(at({ live, changed: true }), '')).toEqual({
        query: 'draft=true&depth=0',
        data: { parent: null },
      })
  })
})

describe('addresses', () => {
  it('the page whose form is on the screen', () => {
    expect(pageOnScreen('/admin/collections/pages/41')).toBe('41')
    for (const path of [
      '/admin/collections/pages',
      '/admin/collections/pages/41/versions',
      '/admin',
    ])
      expect(pageOnScreen(path)).toBeNull()
  })

  it('a page’s settings open from its address', () => {
    expect(pageSettingsHref('41')).toBe('/admin/collections/pages/41?settings=open')
  })
})

describe('siteChoices — the drawer’s list', () => {
  it('the district first, then the schools A–Z, ids as strings', () => {
    expect(
      siteChoices([
        { id: 3, name: 'Washington Elementary', type: 'school' },
        { id: 1, name: 'Adams Middle', type: 'school' },
        { id: 9, name: 'District Office', type: 'district' },
      ]),
    ).toEqual([
      { id: '9', name: 'District Office' },
      { id: '1', name: 'Adams Middle' },
      { id: '3', name: 'Washington Elementary' },
    ])
  })

  it('a site with no name is still listed', () => {
    expect(siteChoices([{ id: 4, name: null, type: 'school' }])).toEqual([
      { id: '4', name: 'Site 4' },
    ])
  })
})
