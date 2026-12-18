import type { Access, Where } from 'payload'

import { contributorBoards, contributorPages, onSite } from './contributor'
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
 * Access functions for `pages` (`03` §2, §6.2).
 *
 * WHY THIS COLLECTION DECLARES ITS OWN rather than importing `src/access/tenant-scoped.ts`:
 * three rules apply here that the generic tenant-scoped functions do not express.
 *
 *   1. **`system-sync` is denied outright.** The generic functions would hand it a tenant
 *      constraint, but `03` §6.1 and `11` limit that actor to the staff directory's CSI
 *      fields and NOTHING else. A non-human actor with page-write access is exactly the
 *      blast radius the CSI integration is scoped to avoid.
 *
 *   2. **The publish gate.** A `school-manager` cannot transition a page to published by
 *      any route (CLAUDE.md rule 3, `03` §6.4 invariant 5).
 *
 *   3. **The component gate** (`schoolLayoutGate`, a hook): schools compose with the simple
 *      components; the district's components are the district's (Jason, 2026-11-04).
 *
 *   4. **Anonymous read is a real, narrow grant** — published and public only — because
 *      that is the website (`03` §6.2). The generic function denies anonymous flatly.
 *
 *   5. **A contributor reaches only their own pages** (Jason, 2026-12-18): the ones chosen for them
 *      and those under them (`contributor.ts`). Where they may put one is `contributorPageGate`'s.
 *
 * Deny by default throughout. Because isolation is enforced here rather than in the
 * database (`02` §4.2), a function that returns `true` on a malformed user is a tenant
 * leak, not a bug report.
 */

const userOf = (req: { user?: unknown }): AuthUser | null => (req?.user as AuthUser) ?? null

/** The incoming payload on a create or update. Absent on reads and deletes. */
type IncomingData = {
  tenant?: unknown
  parent?: unknown
  publishAt?: unknown
  _status?: unknown
} | null

const dataOf = (args: { data?: unknown }): IncomingData => (args?.data as IncomingData) ?? null

/**
 * Who may transition content to published (`04` §5). District-admin only, in v1 and by
 * design — direct publish is the district's, and a school-manager's save becomes a change
 * request instead.
 */
export const canPublish = (user: AuthUser | null | undefined): boolean => isDistrictAdmin(user)

/**
 * Who may see a page's past versions and restore one — district-admin only (Jason,
 * 2026-10-27). A school manager sees where their change stands, never a version history
 * (`04` §2.1 rules out draft-vs-published as a visible concept), and a restore would bring
 * back content the district has not re-read.
 */
export const canUsePageHistory = (user: AuthUser | null | undefined): boolean =>
  isDistrictAdmin(user)

/**
 * Who may place ANY component (`03` §2–3).
 *
 * The seam `01` §4.1 kept for school composition, now used (Jason, 2026-11-04): schools compose,
 * but with the simple components only (`src/access/school-layout.ts`, applied by
 * `schoolLayoutGate`). Placing a news feed, columns or an embed — or changing one — stays here.
 */
export const canComposePages = (user: AuthUser | null | undefined): boolean => isDistrictAdmin(user)

/**
 * What an anonymous caller may see through REST and GraphQL: published, public pages.
 *
 * Exported so the test suite can assert its SHAPE rather than merely its effect — dropping
 * either half of this `and` is a silent leak of drafts or staff-only content, and an
 * assertion that only checked "some constraint was returned" would not notice.
 *
 * The public website does not depend on this. It reads through `src/content/*` with access
 * overridden, at build and revalidate time (`02` §5). This constraint exists so that the
 * API surface is safe on its own terms — `03` §6.4 invariant 4.
 */
export const PUBLIC_PAGE_CONSTRAINT: Where = {
  and: [{ _status: { equals: 'published' } }, { visibility: { equals: 'public' } }],
}

/**
 * Would this write publish something?
 *
 * Covers both routes: the explicit status transition, and `publishAt`, which defers the
 * transition rather than cancelling it. Treating a scheduled publish as anything other than
 * a publish would let a school-manager publish by waiting.
 */
const isPublishingWrite = (data: IncomingData): boolean => {
  if (!data) return false
  if (data._status === 'published') return true
  return data.publishAt !== undefined && data.publishAt !== null && data.publishAt !== ''
}

/**
 * A CONTRIBUTOR's rules. Apart, because they read the page tree and so answer with a promise; every
 * other answer here stays immediate. (A promise nobody awaits is truthy, which would read as yes.)
 */
type ReqWithPayload = Parameters<typeof contributorPages>[0]

const contributorRead = async (req: ReqWithPayload, user: AuthUser) => {
  const theirs = await contributorPages(req, user)
  if (theirs === null) {
    // Boards and no pages: their site's public ones, for a post to link to.
    const posts = contributorBoards(user)
    return posts === null ? false : { and: [onSite(posts.site), PUBLIC_PAGE_CONSTRAINT] }
  }
  return {
    and: [onSite(theirs.site), { or: [{ id: { in: theirs.ids } }, PUBLIC_PAGE_CONSTRAINT] }],
  }
}

const contributorUpdate = async (req: ReqWithPayload, user: AuthUser) => {
  const theirs = await contributorPages(req, user)
  return theirs === null ? false : { and: [onSite(theirs.site), { id: { in: theirs.ids } }] }
}

const contributorCreate = async (req: ReqWithPayload, user: AuthUser, incoming: IncomingData) => {
  const theirs = await contributorPages(req, user)
  const under = relationshipIdOf(incoming?.parent as never)
  return (
    theirs !== null &&
    under !== null &&
    theirs.ids.includes(under) &&
    tenantIdOf(incoming?.tenant as never) === theirs.site
  )
}

/**
 * READ.
 *
 * district-admin -> true (cross-tenant by design, `04` §3.2)
 * scoped user    -> { tenant: { in: [...] } } — a constraint, NEVER a boolean
 * contributor    -> their pages in any state, and their site's public ones, to link to
 * system-sync    -> false
 * anonymous      -> published + public only
 *
 * Note the deliberate asymmetry: an authenticated school-manager sees their own tenant at
 * every status, and does NOT see other tenants' published pages through this route, while
 * an anonymous caller sees published public pages across tenants. That is not an oversight.
 * The anonymous grant is the public website's content, which is public by definition; the
 * authenticated grant is the admin list view, which must show one school its own work and
 * not the other 27's (`04` §2).
 */
export const pagesReadAccess: Access = ({ req }) => {
  const user = userOf(req)
  if (!user) return PUBLIC_PAGE_CONSTRAINT
  if (isDistrictAdmin(user)) return true
  if (isSystemSync(user)) return false
  if (isContributor(user)) return contributorRead(req, user)

  const tenantIds = tenantIdsFor(user)
  // Not an empty `in` — some query builders drop those entirely, which fails open.
  if (tenantIds.length === 0) return false

  return { tenant: { in: tenantIds } }
}

/**
 * CREATE.
 *
 * A create has no existing document, so the incoming `data` is the whole of what there is
 * to judge — including `_status`, since a page can be created already published without any
 * update ever happening.
 */
export const pagesCreateAccess: Access = ({ req, data }) => {
  const user = userOf(req)
  if (!user) return false
  if (isSystemSync(user)) return false

  const incoming = dataOf({ data })

  if (isPublishingWrite(incoming) && !canPublish(user)) return false

  if (isDistrictAdmin(user)) return true

  if (isContributor(user)) return contributorCreate(req, user, incoming)

  const allowed = tenantIdsFor(user)
  if (allowed.length === 0) return false

  const target = tenantIdOf(incoming?.tenant as never)
  if (target === null) return false

  return allowed.includes(target)
}

/**
 * UPDATE.
 *
 * Returns a query constraint for scoped users, for the reason spelled out in
 * `src/access/tenant-scoped.ts`: Payload's access args carry `id` and `data`, not the
 * existing document, so a boolean written against `data` alone is satisfied by a partial
 * update that omits `tenant`. A constraint makes the database the arbiter — a scoped user
 * reaches only rows already inside their tenants, whatever the payload claims.
 *
 * The publish gate is checked BEFORE the constraint is returned, so it applies to a user's own
 * tenant too. "It is their page" is not permission to publish it. Which COMPONENTS a school may
 * change is the hook's (`schoolLayoutGate`): it needs the stored layout, which access never sees.
 */
export const pagesUpdateAccess: Access = ({ req, data }) => {
  const user = userOf(req)
  if (!user) return false
  if (isSystemSync(user)) return false

  const incoming = dataOf({ data })

  if (isPublishingWrite(incoming) && !canPublish(user)) return false

  if (isDistrictAdmin(user)) return true

  if (isContributor(user)) return contributorUpdate(req, user)

  const tenantIds = tenantIdsFor(user)
  if (tenantIds.length === 0) return false

  return { tenant: { in: tenantIds } }
}

/**
 * DELETE — district-admin only (`03` §6.2).
 *
 * A school-manager edits and submits; removing a page from the site is a publishing
 * decision in the same family as publishing one, and belongs with the same role.
 */
export const pagesDeleteAccess: Access = ({ req }) => isDistrictAdmin(userOf(req))

/**
 * READ VERSIONS — district-admin only, a boolean on purpose: nobody else gets a constraint to
 * narrow, so there is no partial grant to get wrong. Without this, Payload's default is any
 * signed-in user, narrowed only by the tenant plugin.
 *
 * This is the version HISTORY (`findVersions`, `findVersionByID`, the admin's Versions tab).
 * A school manager's own draft is unaffected: `draft: true` reads go through `read` access.
 * Restoring is refused by `src/collections/hooks/page-history.ts`.
 */
export const pagesReadVersionsAccess: Access = ({ req }) => canUsePageHistory(userOf(req))
