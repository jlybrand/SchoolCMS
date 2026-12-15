import { getPayload } from 'payload'

import config from '@payload-config'

import { toOfficeHours } from './school-card'
import { toContactBlock } from './site-settings'
import type { ContactBlock, ContentContext } from './types'

/**
 * A site's contact information for its footer and School card (Jason, 2026-12-15).
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * It may import the SDK. It returns DD2 domain types and nothing else.
 * ============================================================================
 *
 * THE APPROVED RECORD ONLY, as a school's administrators (`school-leaders.ts`). Null when the site has
 * none yet, and its callers then show what Site settings held — so no site loses its phone number
 * between the deploy and `pnpm contact:move`. The `tenant` clause is the only scoping here.
 */
export const getContactInfo = async (
  ctx: Pick<ContentContext, 'tenant'>,
): Promise<{ contact: ContactBlock; officeHours: string[] } | null> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'contact-info',
    where: {
      and: [{ tenant: { equals: ctx.tenant.id } }, { _status: { equals: 'published' } }],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const record = docs[0]
  return record
    ? { contact: toContactBlock(record), officeHours: toOfficeHours(record.officeHours) }
    : null
}
