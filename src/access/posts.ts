import type { Access, Where } from 'payload'

import { canPublish } from './pages'
import { contributorBoards, onTheirBoards } from './contributor'
import {
  isContributor,
  isDistrictAdmin,
  isSystemSync,
  relationshipIdOf,
  tenantIdOf,
  tenantIdsFor,
} from './predicates'
import type { AuthUser } from './types'

/**
 * Access functions for `posts` — news and announcements (`03` §2, §6.2).
 *
 * The rules are `pages`' (src/access/pages.ts, which explains each one) less the composed-page
 * gate, which posts have no equivalent of:
 *
 *   - `system-sync` is denied outright; it owns `people` source fields and nothing else (`11`).
 *   - A `school-manager` cannot publish by any route (CLAUDE.md rule 3). Same predicate,
 *     `canPublish`, so the two collections cannot disagree about who publishes.
 *   - Anonymous read is published and public only (`03` §6.4 invariant 4).
 *
 * SYNDICATION IS NOT A READ GRANT HERE. `03` §6.4 invariant 3 makes syndicated published
 * content the one cross-tenant read, and it is the PUBLIC site that reads it — through
 * `src/content/posts.ts`, which asks for exactly the posts that reach a tenant
 * (`src/content/syndication.ts`). Through the API, a published public post is already readable
 * by anyone, so syndication widens nothing there; a signed-in school manager keeps to their own
 * school, as with pages, so the admin shows one school its own work. Who may SET syndication is
 * field-level, in src/collections/Posts.ts.
 */

const userOf = (req: { user?: unknown }): AuthUser | null => (req?.user as AuthUser) ?? null

type IncomingData = {
  tenant?: unknown
  board?: unknown
  _status?: unknown
  publishAt?: unknown
} | null

const dataOf = (args: { data?: unknown }): IncomingData => (args?.data as IncomingData) ?? null

/** What an anonymous caller may see through REST and GraphQL. Exported so its shape is tested. */
export const PUBLIC_POST_CONSTRAINT: Where = {
  and: [{ _status: { equals: 'published' } }, { visibility: { equals: 'public' } }],
}

/**
 * Would this write publish something? The status, or a Start (`publishAt`, Jason 2026-11-04) —
 * a scheduled publish defers the transition rather than cancelling it, so a school manager who
 * could set one could publish by waiting. As on pages (`src/access/pages.ts`).
 */
const isPublishingWrite = (data: IncomingData): boolean => {
  if (!data) return false
  if (data._status === 'published') return true
  return data.publishAt !== undefined && data.publishAt !== null && data.publishAt !== ''
}

export const postsReadAccess: Access = ({ req }) => {
  const user = userOf(req)
  if (!user) return PUBLIC_POST_CONSTRAINT
  if (isDistrictAdmin(user)) return true
  if (isSystemSync(user)) return false
  // A contributor: the posts on their boards (Jason, 2026-12-18; `contributor.ts`).
  if (isContributor(user)) return onTheirBoards(user)

  const tenantIds = tenantIdsFor(user)
  if (tenantIds.length === 0) return false

  return { tenant: { in: tenantIds } }
}

export const postsCreateAccess: Access = ({ req, data }) => {
  const user = userOf(req)
  if (!user) return false
  if (isSystemSync(user)) return false

  const incoming = dataOf({ data })
  if (isPublishingWrite(incoming) && !canPublish(user)) return false

  if (isDistrictAdmin(user)) return true

  if (isContributor(user)) {
    const theirs = contributorBoards(user)
    if (theirs === null) return false
    if (isPermissionProbe(incoming)) return true
    const board = relationshipIdOf(incoming?.board as never)
    return (
      tenantIdOf(incoming?.tenant as never) === theirs.site &&
      board !== null &&
      theirs.boards.includes(board)
    )
  }

  const allowed = tenantIdsFor(user)
  if (allowed.length === 0) return false

  const target = tenantIdOf(incoming?.tenant as never)
  /**
   * Payload's create form asks "may this person create a post?" with NO data before it shows
   * (Jason, 2026-12-02: headline and body on one screen). A school manager with a school may; a
   * real create always carries fields, so one that names no site is still refused here.
   */
  if (target === null) return isPermissionProbe(incoming)

  return allowed.includes(target)
}

/** Payload's empty "may you create?" question: no data, or only the draft status. */
const isPermissionProbe = (data: IncomingData): boolean =>
  !data || Object.keys(data).every((key) => key === '_status')

/** A constraint for scoped users — see `pagesUpdateAccess` for why a boolean would leak. */
export const postsUpdateAccess: Access = ({ req, data }) => {
  const user = userOf(req)
  if (!user) return false
  if (isSystemSync(user)) return false

  if (isPublishingWrite(dataOf({ data })) && !canPublish(user)) return false

  if (isDistrictAdmin(user)) return true
  if (isContributor(user)) return onTheirBoards(user)

  const tenantIds = tenantIdsFor(user)
  if (tenantIds.length === 0) return false

  return { tenant: { in: tenantIds } }
}

/**
 * Delete (Jason, 2026-12-02). The district deletes any post. A school manager deletes their own
 * school's posts that have NEVER been live — a constraint, never a boolean:
 *
 *   - no `publishedDate`: it is stamped on first publish and kept through an unpublish, so a
 *     post that was live once and was taken down still has one;
 *   - not published now.
 *
 * This reads the post's MAIN row. An approval for later, and a publish since overwritten by a
 * newer draft, live only in its VERSIONS — `schoolDeletesOnlyNeverLive` (a beforeDelete hook)
 * reads those and is the second gate. Taking a live post off the website is a publishing
 * decision, and stays the district's (CLAUDE.md rule 3).
 */
export const postsDeleteAccess: Access = ({ req }) => {
  const user = userOf(req)
  if (!user) return false
  if (isDistrictAdmin(user)) return true
  if (isSystemSync(user)) return false

  const tenantIds = tenantIdsFor(user)
  const own: false | Where = isContributor(user)
    ? onTheirBoards(user)
    : tenantIds.length > 0 && { tenant: { in: tenantIds } }
  if (own === false) return false

  return {
    and: [own, { publishedDate: { exists: false } }, { _status: { not_equals: 'published' } }],
  }
}

/** The version history is the district's, as for pages (Jason, 2026-10-27). */
export const postsReadVersionsAccess: Access = ({ req }) => isDistrictAdmin(userOf(req))
