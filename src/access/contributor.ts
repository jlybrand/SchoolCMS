import type { PayloadRequest, Where } from 'payload'

import { ROOT_SLUG } from '@/lib/slug'

import { assignedTenantIds, isContributor, relationshipIdOf } from './predicates'
import type { AuthUser } from './types'

/**
 * CONTRIBUTORS (Jason, 2026-12-18): a person who looks after chosen pages of one site — Counseling,
 * Finance — and everything under them, pages added later included; or posts on chosen boards of it; or
 * both. They send what they change for approval and never publish it.
 *
 * CLOSED BY DEFAULT. For a school manager, being assigned to a site is what opens its events, posts
 * and files. `tenantIdsFor` answers with no site at all for a contributor, so every rule that asks it
 * refuses them, and so will any rule written later. What a contributor MAY do is only what asks this
 * file: their pages (`pages.ts`), the posts on their boards (`posts.ts`,
 * `post-structure.ts`), and adding files (`resources.ts`).
 *
 * "Under" is the tree as the site has it: the stored parent, not one in an unapproved draft. So a
 * draft can never bring a page into, or out of, anyone's section.
 */

type TreeRow = { id: string | number; slug?: unknown; parent?: unknown }

const idsOf = (refs: unknown): string[] =>
  (Array.isArray(refs) ? refs : [])
    .map((ref) => relationshipIdOf(ref as never))
    .filter((id): id is string => id !== null)

/** The pages chosen for them, as ids. */
export const pageSectionIds = (user: AuthUser | null | undefined): string[] =>
  idsOf(user?.pageSections)

/** The boards chosen for them, as ids. */
export const postBoardIds = (user: AuthUser | null | undefined): string[] => idsOf(user?.postBoards)

/** A contributor's site: the one they are assigned. None or several is none (Jason: one site each). */
export const contributorSite = (user: AuthUser | null | undefined): string | null => {
  if (!isContributor(user)) return null
  const sites = [...new Set(assignedTenantIds(user))]
  return sites.length === 1 ? sites[0]! : null
}

/** The chosen pages and every page under them. PURE: `rows` are one site's pages. */
export const sectionPageIds = (rows: readonly TreeRow[], sections: readonly string[]): string[] => {
  const children = new Map<string, string[]>()
  for (const row of rows) {
    const parent = relationshipIdOf(row.parent as never)
    if (parent !== null) children.set(parent, [...(children.get(parent) ?? []), String(row.id)])
  }
  // The home page is nobody's section: it is the front of the whole site.
  const choosable = new Set(
    rows
      .filter((r) => !(r.slug === ROOT_SLUG && relationshipIdOf(r.parent as never) === null))
      .map((r) => String(r.id)),
  )
  const found = new Set<string>()
  const next = sections.filter((id) => choosable.has(id))
  while (next.length > 0) {
    const id = next.pop()!
    if (found.has(id)) continue
    found.add(id)
    next.push(...(children.get(id) ?? []))
  }
  return [...found]
}

export type ContributorPages = {
  site: string
  /** Every page they look after. */
  ids: string[]
  /** The ones chosen for them, which stay where they are. */
  sections: string[]
}

/** The pages a contributor looks after right now, or null when there are none. */
export const contributorPages = async (
  req: Pick<PayloadRequest, 'payload'>,
  user: AuthUser | null | undefined,
): Promise<ContributorPages | null> => {
  const site = contributorSite(user)
  const sections = pageSectionIds(user)
  if (site === null || sections.length === 0) return null

  const { docs } = await req.payload.find({
    collection: 'pages',
    // This site's only: a section chosen on another site finds nothing here.
    where: { tenant: { equals: site } },
    select: { slug: true, parent: true },
    pagination: false,
    depth: 0,
    // The rule reading the tree it is a rule about, not a person reading pages.
    overrideAccess: true,
    req: req as PayloadRequest,
  })
  const ids = sectionPageIds(docs as TreeRow[], sections)
  return ids.length === 0 ? null : { site, ids, sections }
}

/** Their site's files, for a contributor with anything to put one on. */
export const contributorFileSite = (user: AuthUser | null | undefined): string | null =>
  pageSectionIds(user).length + postBoardIds(user).length === 0 ? null : contributorSite(user)

/**
 * The boards a contributor posts on, or null when there are none. A board of another site, whatever is
 * stored, matches nothing: every rule names the site beside it.
 */
export const contributorBoards = (
  user: AuthUser | null | undefined,
): { site: string; boards: string[] } | null => {
  const site = contributorSite(user)
  const boards = postBoardIds(user)
  return site === null || boards.length === 0 ? null : { site, boards }
}

/** The posts on their boards, as a constraint. */
export const onTheirBoards = (user: AuthUser | null | undefined): false | Where => {
  const theirs = contributorBoards(user)
  return theirs === null ? false : { and: [onSite(theirs.site), { board: { in: theirs.boards } }] }
}

/**
 * Whether a contributor's save keeps a post on their boards; what to say when it does not. `held` is
 * every board the post is on already: as stored, and in its newest draft.
 */
export const boardMoveProblem = ({
  boards,
  held,
  to,
}: {
  boards: readonly string[]
  held: readonly (string | null)[]
  to: string | null
}): string | null =>
  [...held, to].every((board) => board !== null && boards.includes(board))
    ? null
    : 'Choose one of the boards you post on.'

export const onSite = (site: string): Where => ({ tenant: { in: [site] } })

const NOT_YOURS = 'Choose one of the pages you look after, or a page under one.'

/**
 * Whether a page may be where a contributor's save puts it; what to say when it may not. `id` is null
 * for a new page; `before` and `after` are the pages it sits under.
 */
export const pageMoveProblem = ({
  scope,
  id,
  before,
  after,
}: {
  scope: Pick<ContributorPages, 'ids' | 'sections'>
  id: string | null
  before: string | null
  after: string | null
}): string | null => {
  if (id !== null && !scope.ids.includes(id)) return NOT_YOURS
  if (id !== null && before === after) return null
  if (id !== null && scope.sections.includes(id))
    return 'Only the district can move this page. You can move the pages under it.'
  return after !== null && scope.ids.includes(after) ? null : NOT_YOURS
}

type UserShape = { roles?: unknown; tenants?: unknown; [field: string]: unknown } | null | undefined

/**
 * What is wrong with a contributor's account, for the person saving it; null when nothing is. A field
 * the save leaves out is read from the stored account, as `missingSchool` does.
 */
export const contributorProblem = (
  data: UserShape,
  originalDoc?: UserShape,
): { path: 'roles' | 'tenants'; message: string } | null => {
  const roles = data?.roles !== undefined ? data.roles : originalDoc?.roles
  if (!Array.isArray(roles) || !roles.includes('contributor')) return null
  if (roles.length > 1) {
    return {
      path: 'roles',
      message: 'A contributor can’t have another role as well. Choose only one.',
    }
  }
  const tenants = data?.tenants !== undefined ? data.tenants : originalDoc?.tenants
  const sites = new Set(assignedTenantIds({ tenants }))
  return sites.size === 1
    ? null
    : { path: 'tenants', message: 'Choose the one site this person works on.' }
}
