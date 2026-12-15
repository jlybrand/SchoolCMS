import { getPayload } from 'payload'

import config from '@payload-config'

import { getImageAsset } from './resources'
import { leaderPhotoIds, toSchoolLeaders } from './school-leaders-mapper'
import type { ContentContext, ImageAsset, SchoolLeader } from './types'

/**
 * A school's administrators for its pages (Jason, 2026-12-11).
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * It may import the SDK. It returns DD2 domain types and nothing else.
 * ============================================================================
 *
 * THE APPROVED LIST ONLY. A change the school has sent waits in the list's versions; the main row
 * holds what the district last approved, and a list never approved is a draft and shows nothing.
 * Scoped to the site being rendered — the `tenant` clause is the only scoping here, as for menus.
 */
export const listSchoolLeaders = async (ctx: ContentContext): Promise<SchoolLeader[]> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'school-leaders',
    where: {
      and: [{ tenant: { equals: ctx.tenant.id } }, { _status: { equals: 'published' } }],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = docs[0]
  if (!doc) return []

  const ids = leaderPhotoIds(doc)
  const found = await Promise.all(ids.map(async (id) => [id, await getImageAsset(id)] as const))
  const photos = new Map(
    found.filter((entry): entry is readonly [string, ImageAsset] => entry[1] !== null),
  )
  return toSchoolLeaders(doc, photos, ctx.tenant.type)
}
