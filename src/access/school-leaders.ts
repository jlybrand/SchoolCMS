import type { Access, Where } from 'payload'

import { canPublish } from './pages'
import { isDistrictAdmin, isSystemSync, tenantIdOf, tenantIdsFor } from './predicates'
import type { AuthUser } from './types'

/**
 * Access for `school-leaders` — a school's administrators, one list per school (Jason,
 * 2026-12-11: the first school task form; `pin-school-task-forms`).
 *
 * `posts`' rules (src/access/posts.ts explains each): a scoped user's read is a QUERY
 * CONSTRAINT, never a boolean; a `school-manager` cannot publish by any route (CLAUDE.md rule 3),
 * so their change waits for the district's approval like a page's. Two differences:
 *
 *   - Anonymous read is PUBLISHED only. There is no visibility setting: a school's leaders are
 *     public by nature.
 *   - Deleting the list is the district's. A school removes PEOPLE from it, which is an update
 *     and goes through approval.
 */

const userOf = (req: { user?: unknown }): AuthUser | null => (req?.user as AuthUser) ?? null

type IncomingData = { tenant?: unknown; _status?: unknown } | null

const dataOf = (args: { data?: unknown }): IncomingData => (args?.data as IncomingData) ?? null

export const PUBLIC_LEADERS_CONSTRAINT: Where = { _status: { equals: 'published' } }

const isPublishingWrite = (data: IncomingData): boolean => data?._status === 'published'

/** Payload's empty "may you create?" question: no data, or only the draft status. */
const isPermissionProbe = (data: IncomingData): boolean =>
  !data || Object.keys(data).every((key) => key === '_status')

export const schoolLeadersReadAccess: Access = ({ req }) => {
  const user = userOf(req)
  if (!user) return PUBLIC_LEADERS_CONSTRAINT
  if (isDistrictAdmin(user)) return true
  if (isSystemSync(user)) return false

  const tenantIds = tenantIdsFor(user)
  if (tenantIds.length === 0) return false
  return { tenant: { in: tenantIds } }
}

export const schoolLeadersCreateAccess: Access = ({ req, data }) => {
  const user = userOf(req)
  if (!user) return false
  if (isSystemSync(user)) return false

  const incoming = dataOf({ data })
  if (isPublishingWrite(incoming) && !canPublish(user)) return false
  if (isDistrictAdmin(user)) return true

  const allowed = tenantIdsFor(user)
  if (allowed.length === 0) return false

  const target = tenantIdOf(incoming?.tenant as never)
  if (target === null) return isPermissionProbe(incoming)
  return allowed.includes(target)
}

export const schoolLeadersUpdateAccess: Access = ({ req, data }) => {
  const user = userOf(req)
  if (!user) return false
  if (isSystemSync(user)) return false

  if (isPublishingWrite(dataOf({ data })) && !canPublish(user)) return false
  if (isDistrictAdmin(user)) return true

  const tenantIds = tenantIdsFor(user)
  if (tenantIds.length === 0) return false
  return { tenant: { in: tenantIds } }
}

export const schoolLeadersDeleteAccess: Access = ({ req }) => isDistrictAdmin(userOf(req))

/** The version history is the district's, as for pages and posts. */
export const schoolLeadersReadVersionsAccess: Access = ({ req }) => isDistrictAdmin(userOf(req))
