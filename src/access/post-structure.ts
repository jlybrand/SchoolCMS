import type { Access } from 'payload'

import { contributorBoards, onSite } from './contributor'
import {
  isContributor,
  isDistrictAdmin,
  isSchoolManager,
  relationshipIdOf,
  tenantIdsFor,
} from './predicates'
import type { AuthUser } from './types'

/**
 * Read access for the lists announcements are organised by (Jason, 2026-10-28): folders and
 * boards, one set per site, and the district-wide tag list. The district makes all three, so
 * writes are `districtOnly` (`src/access/tenant-scoped.ts`).
 *
 * The sync account is denied outright, as on every content collection (`11`). Anonymous callers
 * read none of them: the public site reaches them through `src/content/*`, not the API.
 */

const userOf = (req: { user?: unknown }): AuthUser | null => (req?.user as AuthUser) ?? null

/**
 * Calendars, and the base of folders and boards: the district reads all; a school manager their own
 * sites', as a constraint.
 */
export const schoolListReadAccess: Access = ({ req }) => {
  const user = userOf(req)
  if (isDistrictAdmin(user)) return true
  if (!isSchoolManager(user)) return false
  const tenantIds = tenantIdsFor(user)
  if (tenantIds.length === 0) return false
  return { tenant: { in: tenantIds } }
}

/** Boards: as above, and a contributor the ones chosen for them (Jason, 2026-12-18). */
export const boardsReadAccess: Access = (args) => {
  const user = userOf(args.req)
  if (!isContributor(user)) return schoolListReadAccess(args)
  const theirs = contributorBoards(user)
  return theirs === null ? false : { and: [onSite(theirs.site), { id: { in: theirs.boards } }] }
}

const foldersOfTheirs = async (req: Parameters<Access>[0]['req'], user: AuthUser | null) => {
  const theirs = contributorBoards(user)
  if (theirs === null) return false
  const { docs } = await req.payload.find({
    collection: 'post-boards',
    where: { and: [onSite(theirs.site), { id: { in: theirs.boards } }] },
    select: { folder: true },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const ids = docs
    .map((board) => relationshipIdOf(board.folder as never))
    .filter((id): id is string => id !== null)
  return ids.length === 0
    ? false
    : { and: [onSite(theirs.site), { id: { in: [...new Set(ids)] } }] }
}

/** Folders: as above, and a contributor the ones their boards are in, which name them. */
export const foldersReadAccess: Access = (args) => {
  const user = userOf(args.req)
  return isContributor(user) ? foldersOfTheirs(args.req, user) : schoolListReadAccess(args)
}

/** The tag list: one for the whole district, read by the staff who tick from it. */
export const staffReadAccess: Access = ({ req }) => {
  const user = userOf(req)
  return isDistrictAdmin(user) || isSchoolManager(user) || contributorBoards(user) !== null
}
