import { getPayload } from 'payload'

import config from '@payload-config'

import { toReportCardHref } from '@/lib/report-card'

import type { ContentContext } from './types'

/**
 * A school's State Report Card for its pages (Jason, 2026-12-15): a link on the School card and in
 * the footer.
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * It may import the SDK. It returns DD2 domain types and nothing else.
 * ============================================================================
 *
 * THE APPROVED ADDRESS ONLY, as a school's administrators (`school-leaders.ts`): a change still
 * waiting is in the versions, and one never approved is a draft and shows nothing. The `tenant`
 * clause is the only scoping here, as for menus.
 */
export const getReportCard = async (
  ctx: Pick<ContentContext, 'tenant'>,
): Promise<string | null> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'report-cards',
    where: {
      and: [{ tenant: { equals: ctx.tenant.id } }, { _status: { equals: 'published' } }],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return toReportCardHref(docs[0]?.url)
}
