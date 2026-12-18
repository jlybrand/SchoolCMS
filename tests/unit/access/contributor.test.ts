import { describe, expect, it } from 'vitest'

import {
  boardMoveProblem,
  contributorProblem,
  contributorSite,
  pageMoveProblem,
  pageSectionIds,
  sectionPageIds,
} from '@/access/contributor'
import { eventsCreateAccess, eventsReadAccess, eventsUpdateAccess } from '@/access/events'
import {
  canComposePages,
  canPublish,
  pagesCreateAccess,
  pagesDeleteAccess,
  pagesReadAccess,
  pagesReadVersionsAccess,
  pagesUpdateAccess,
} from '@/access/pages'
import {
  postsCreateAccess,
  postsDeleteAccess,
  postsReadAccess,
  postsReadVersionsAccess,
  postsUpdateAccess,
} from '@/access/posts'
import { boardsReadAccess, foldersReadAccess, staffReadAccess } from '@/access/post-structure'
import { hasTenant, isContributor, tenantIdsFor } from '@/access/predicates'
import {
  foldersCreateAccess,
  resourcesCreateAccess,
  resourcesReadAccess,
  resourcesWriteAccess,
} from '@/access/resources'
import { resolveReview } from '@/access/review-state'
import { tenantCreateAccess, tenantReadAccess, tenantWriteAccess } from '@/access/tenant-scoped'
import type { AuthUser } from '@/access/types'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'

/**
 * CONTRIBUTORS (Jason, 2026-12-18): a person who edits chosen pages of ONE site, and everything under
 * them, through approval. Being assigned to a site is what opens its events, posts and files to a
 * school manager, so the load-bearing property here is that it opens NOTHING to a contributor.
 */

/**
 * Site A:  home · counseling(10) → college(11) → aid(12) · finance(20) → budget(21)
 */
const ROWS = [
  { id: 1, slug: 'home', parent: null },
  { id: 10, slug: 'counseling', parent: null },
  { id: 11, slug: 'college', parent: 10 },
  { id: 12, slug: 'aid', parent: { id: 11 } },
  { id: 20, slug: 'finance', parent: null },
  { id: 21, slug: 'budget', parent: 20 },
]

const contributor = (over: Partial<AuthUser> = {}): AuthUser => ({
  id: 'c1',
  roles: ['contributor'],
  tenants: [{ tenant: 'A' }],
  pageSections: [10],
  ...over,
})

type Asked = { where?: unknown; collection?: string }
const args = (user: AuthUser | null, extra: Record<string, unknown> = {}, asked: Asked[] = []) =>
  ({
    req: {
      user,
      payload: {
        find: async (query: Asked) => {
          asked.push(query)
          return { docs: ROWS }
        },
      },
    },
    ...extra,
  }) as never

describe('isContributor', () => {
  it('is the role, alone', () => {
    expect(isContributor(contributor())).toBe(true)
    expect(isContributor(null)).toBe(false)
    for (const other of ['district-admin', 'school-manager', 'system-sync'] as const) {
      expect(isContributor({ id: 1, roles: [other] })).toBe(false)
      expect(isContributor(contributor({ roles: ['contributor', other] }))).toBe(false)
    }
  })
})

describe('a contributor’s site opens nothing by itself', () => {
  it('no site for any rule that asks by site', () => {
    expect(tenantIdsFor(contributor())).toEqual([])
    expect(hasTenant(contributor(), 'A')).toBe(false)
  })

  it('also when a stored account holds another role beside it: the narrower one holds', () => {
    expect(tenantIdsFor(contributor({ roles: ['contributor', 'school-manager'] }))).toEqual([])
  })

  it.each([
    ['tenant read', tenantReadAccess],
    ['tenant write', tenantWriteAccess],
    ['tenant create', tenantCreateAccess],
    ['events read', eventsReadAccess],
    ['events create', eventsCreateAccess],
    ['events update', eventsUpdateAccess],
    ['posts read', postsReadAccess],
    ['posts create', postsCreateAccess],
    ['posts update', postsUpdateAccess],
    ['boards', boardsReadAccess],
    ['folders', foldersReadAccess],
    ['posts delete', postsDeleteAccess],
    ['tags', staffReadAccess],
    ['file change or delete', resourcesWriteAccess],
    ['file folder create', foldersCreateAccess],
  ])('%s is refused', async (_name, access) => {
    expect(await access(args(contributor(), { data: { tenant: 'A' } }))).toBe(false)
  })

  it('and no data at all does not read as permission', async () => {
    expect(await postsCreateAccess(args(contributor()))).toBe(false)
  })
})

describe('the pages of a section', () => {
  it('is the chosen page and everything under it, however deep', () => {
    expect(sectionPageIds(ROWS, ['10']).sort()).toEqual(['10', '11', '12'])
    expect(sectionPageIds(ROWS, ['11', '20']).sort()).toEqual(['11', '12', '20', '21'])
  })

  it('a page that is not on the site is nothing', () => {
    expect(sectionPageIds(ROWS, ['999'])).toEqual([])
    expect(sectionPageIds(ROWS, [])).toEqual([])
  })

  it('never the home page, whatever the account says', () => {
    expect(sectionPageIds(ROWS, ['1'])).toEqual([])
  })

  it('ends on a loop of parents', () => {
    const loop = [
      { id: 1, slug: 'a', parent: 2 },
      { id: 2, slug: 'b', parent: 1 },
    ]
    expect(sectionPageIds(loop, ['1']).sort()).toEqual(['1', '2'])
  })
})

describe('contributorSite', () => {
  it('is the one site', () => {
    expect(contributorSite(contributor())).toBe('A')
  })

  it.each([
    ['no site', { tenants: [] }],
    ['two sites', { tenants: [{ tenant: 'A' }, { tenant: 'B' }] }],
    ['another role', { roles: ['school-manager' as const] }],
  ])('%s: none', (_name, over) => {
    expect(contributorSite(contributor(over))).toBeNull()
  })

  it('reads populated and bare references alike', () => {
    expect(pageSectionIds(contributor({ pageSections: [{ id: 10 }, 20, null] }))).toEqual([
      '10',
      '20',
    ])
  })
})

describe('pages', () => {
  it('reads their sections in any state, and only what is public elsewhere on their site', async () => {
    const asked: Asked[] = []
    expect(await pagesReadAccess(args(contributor(), {}, asked))).toEqual({
      and: [
        { tenant: { in: ['A'] } },
        {
          or: [
            { id: { in: ['10', '11', '12'] } },
            { and: [{ _status: { equals: 'published' } }, { visibility: { equals: 'public' } }] },
          ],
        },
      ],
    })
    // The tree is this site's only: an id from another site can match nothing.
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatchObject({ collection: 'pages', where: { tenant: { equals: 'A' } } })
  })

  it('updates their sections only, as a constraint', async () => {
    expect(await pagesUpdateAccess(args(contributor(), { data: { title: 'x' } }))).toEqual({
      and: [{ tenant: { in: ['A'] } }, { id: { in: ['10', '11', '12'] } }],
    })
  })

  it.each([
    ['no pages chosen', { pageSections: [] }],
    ['a page that is gone', { pageSections: [999] }],
    ['no site', { tenants: [] }],
    ['two sites', { tenants: [{ tenant: 'A' }, { tenant: 'B' }] }],
  ])('%s: no page at all', async (_name, over) => {
    expect(await pagesReadAccess(args(contributor(over)))).toBe(false)
    expect(await pagesUpdateAccess(args(contributor(over), { data: {} }))).toBe(false)
    expect(
      await pagesCreateAccess(args(contributor(over), { data: { tenant: 'A', parent: 10 } })),
    ).toBe(false)
  })

  it('adds a page under their sections, and nowhere else', async () => {
    const create = (data: unknown) => pagesCreateAccess(args(contributor(), { data }))
    expect(await create({ tenant: 'A', parent: 10 })).toBe(true)
    expect(await create({ tenant: 'A', parent: 12 })).toBe(true)
    expect(await create({ tenant: 'A', parent: 20 })).toBe(false)
    expect(await create({ tenant: 'A' })).toBe(false)
    expect(await create({ tenant: 'B', parent: 10 })).toBe(false)
    expect(await create({ parent: 10 })).toBe(false)
    expect(await create(undefined)).toBe(false)
  })

  it('never publishes, schedules, deletes, composes freely or reads history', async () => {
    const live = { tenant: 'A', parent: 10, _status: 'published' }
    const later = { tenant: 'A', parent: 10, publishAt: '2027-01-01T00:00:00.000Z' }
    for (const data of [live, later]) {
      expect(await pagesCreateAccess(args(contributor(), { data }))).toBe(false)
      expect(await pagesUpdateAccess(args(contributor(), { data }))).toBe(false)
    }
    expect(await pagesDeleteAccess(args(contributor()))).toBe(false)
    expect(await pagesReadVersionsAccess(args(contributor()))).toBe(false)
    expect(canPublish(contributor())).toBe(false)
    expect(canComposePages(contributor())).toBe(false)
  })
})

describe('where a contributor may put a page', () => {
  const scope = { ids: ['10', '11', '12', '20', '21'], sections: ['10', '20'] }
  const move = (id: string | null, before: string | null, after: string | null) =>
    pageMoveProblem({ scope, id, before, after })

  it('leaves a page where it is, the section’s own page included', () => {
    expect(move('11', '10', '10')).toBeNull()
    expect(move('10', null, null)).toBeNull()
  })

  it('moves one within their sections', () => {
    expect(move('12', '11', '10')).toBeNull()
    expect(move('12', '11', '20')).toBeNull()
  })

  it('never out of them, to the top level, or the section’s own page anywhere', () => {
    expect(move('11', '10', '99')).toMatch(/pages you look after/)
    expect(move('11', '10', null)).toMatch(/pages you look after/)
    expect(move('10', null, '20')).toMatch(/district/)
  })

  it('a new page goes under one of them', () => {
    expect(move(null, null, '11')).toBeNull()
    expect(move(null, null, null)).toMatch(/pages you look after/)
    expect(move(null, null, '99')).toMatch(/pages you look after/)
  })

  it('a page that is not theirs is refused whatever the move', () => {
    expect(move('99', null, null)).toMatch(/pages you look after/)
  })
})

describe('files', () => {
  it('reads their site’s', async () => {
    expect(await resourcesReadAccess(args(contributor()))).toEqual({ tenant: { in: ['A'] } })
  })

  it('adds one to their site, and no other', async () => {
    const create = (tenant: string) =>
      resourcesCreateAccess(args(contributor(), { data: { tenant } }))
    expect(await create('A')).toBe(true)
    expect(await create('B')).toBe(false)
  })

  it('with nothing chosen for them, none', async () => {
    const nothing = contributor({ pageSections: [] })
    expect(await resourcesReadAccess(args(nothing))).toBe(false)
    expect(await resourcesCreateAccess(args(nothing, { data: { tenant: 'A' } }))).toBe(false)
  })
})

describe('approval', () => {
  it('gets the one button, as a school manager does', () => {
    expect(sendsForApproval(contributor())).toBe(true)
  })

  it('sends, and cannot publish or clear a review', () => {
    const base = { user: contributor(), current: null, now: '2026-12-18T12:00:00.000Z' }
    expect(resolveReview({ ...base, requested: 'submitted', publishing: false })).toMatchObject({
      ok: true,
      fields: { reviewState: 'submitted', submittedBy: 'c1' },
    })
    expect(resolveReview({ ...base, publishing: true }).ok).toBe(false)
    expect(resolveReview({ ...base, requested: 'scheduled', publishing: false }).ok).toBe(false)
  })
})

describe('contributorProblem — what a saved account must be', () => {
  const ok = { roles: ['contributor'], tenants: [{ tenant: 1 }] }

  it('passes one role and one site, and every other kind of user', () => {
    expect(contributorProblem(ok)).toBeNull()
    expect(contributorProblem({ roles: ['school-manager'], tenants: [] })).toBeNull()
    expect(contributorProblem(null)).toBeNull()
  })

  it('refuses a second role', () => {
    expect(contributorProblem({ ...ok, roles: ['contributor', 'school-manager'] })?.path).toBe(
      'roles',
    )
  })

  it.each([[[]], [[{ tenant: null }]], [[{ tenant: 1 }, { tenant: 2 }]]])(
    'refuses %j for a site: exactly one',
    (tenants) => {
      expect(contributorProblem({ ...ok, tenants })?.path).toBe('tenants')
    },
  )

  it('reads what a partial save leaves out from the stored account', () => {
    expect(contributorProblem({ name: 'New' }, ok)).toBeNull()
    expect(contributorProblem({ tenants: [] }, ok)?.path).toBe('tenants')
    expect(contributorProblem({ roles: ['contributor'] }, { tenants: [] })?.path).toBe('tenants')
  })
})

/** A person with boards and no pages: News (5) and Scores (6), both in folder 50. */
const poster = (over: Partial<AuthUser> = {}) =>
  contributor({ pageSections: [], postBoards: [5, { id: 6 }], ...over })

describe('posts, on the boards chosen for them', () => {
  const theirs = { and: [{ tenant: { in: ['A'] } }, { board: { in: ['5', '6'] } }] }

  it('reads and changes every post on them, as a constraint', async () => {
    expect(await postsReadAccess(args(poster()))).toEqual(theirs)
    expect(await postsUpdateAccess(args(poster(), { data: { title: 'x' } }))).toEqual(theirs)
  })

  it('adds one on them, and on no other board or site', () => {
    const create = (data: unknown) => postsCreateAccess(args(poster(), { data }))
    expect(create({ tenant: 'A', board: 5, title: 'x' })).toBe(true)
    expect(create({ tenant: 'A', board: 7, title: 'x' })).toBe(false)
    expect(create({ tenant: 'A', title: 'x' })).toBe(false)
    expect(create({ tenant: 'B', board: 5, title: 'x' })).toBe(false)
    expect(create({ board: 5, title: 'x' })).toBe(false)
    // The create form asks with nothing at all before it shows.
    expect(create(undefined)).toBe(true)
  })

  it('deletes only what was never live', () => {
    expect(postsDeleteAccess(args(poster()))).toEqual({
      and: [theirs, { publishedDate: { exists: false } }, { _status: { not_equals: 'published' } }],
    })
  })

  it('never publishes, schedules or reads history', () => {
    for (const data of [
      { tenant: 'A', board: 5, _status: 'published' },
      { tenant: 'A', board: 5, publishAt: '2027-01-01T00:00:00.000Z' },
    ]) {
      expect(postsCreateAccess(args(poster(), { data }))).toBe(false)
      expect(postsUpdateAccess(args(poster(), { data }))).toBe(false)
    }
    expect(postsReadVersionsAccess(args(poster()))).toBe(false)
  })

  it.each([
    ['two sites', { tenants: [{ tenant: 'A' }, { tenant: 'B' }] }],
    ['a second role', { roles: ['contributor' as const, 'school-manager' as const] }],
    ['no boards', { postBoards: [] }],
  ])('%s: none', async (_name, over) => {
    expect(await postsReadAccess(args(poster(over)))).toBe(false)
    expect(await postsCreateAccess(args(poster(over)))).toBe(false)
    expect(await boardsReadAccess(args(poster(over)))).toBe(false)
  })

  it('sees those boards and the folders they are in, and the tags', async () => {
    expect(boardsReadAccess(args(poster()))).toEqual({
      and: [{ tenant: { in: ['A'] } }, { id: { in: ['5', '6'] } }],
    })
    const req = {
      user: poster(),
      payload: { find: async () => ({ docs: [{ folder: 50 }, { folder: { id: 50 } }] }) },
    }
    expect(await foldersReadAccess({ req } as never)).toEqual({
      and: [{ tenant: { in: ['A'] } }, { id: { in: ['50'] } }],
    })
    expect(staffReadAccess(args(poster()))).toBe(true)
  })

  it('opens no page to change, only their site’s public ones to link to', async () => {
    expect(await pagesReadAccess(args(poster()))).toEqual({
      and: [
        { tenant: { in: ['A'] } },
        { and: [{ _status: { equals: 'published' } }, { visibility: { equals: 'public' } }] },
      ],
    })
    expect(await pagesUpdateAccess(args(poster(), { data: {} }))).toBe(false)
  })

  it('uses and adds files', async () => {
    expect(await resourcesReadAccess(args(poster()))).toEqual({ tenant: { in: ['A'] } })
    expect(await resourcesCreateAccess(args(poster(), { data: { tenant: 'A' } }))).toBe(true)
  })

  it('a post stays on their boards: where it is stored, where it is, and where it goes', () => {
    const boards = ['5', '6']
    expect(boardMoveProblem({ boards, held: ['5', '5'], to: '6' })).toBeNull()
    expect(boardMoveProblem({ boards, held: [], to: '5' })).toBeNull()
    expect(boardMoveProblem({ boards, held: ['5'], to: '7' })).toMatch(/boards you post on/)
    expect(boardMoveProblem({ boards, held: ['7', '5'], to: '5' })).toMatch(/boards you post on/)
    expect(boardMoveProblem({ boards, held: [], to: null })).toMatch(/boards you post on/)
  })
})
