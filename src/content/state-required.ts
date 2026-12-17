import { getPayload } from 'payload'

import config from '@payload-config'

import { listPagePathIndex } from './pages'
import { siteOrigin } from '@/lib/seo'
import { toStateRequired, type StateRequired } from './state-required-list'
import { listActiveTenants } from './tenants'
import type { ContentContext } from './types'

/**
 * The district's state-required information (Jason, 2026-12-17), for any site: on a school's, the district's pages
 * and files are the district's addresses. The mapper is `state-required-list.ts`.
 */
export const getStateRequired = async (ctx: ContentContext): Promise<StateRequired> => {
  const district =
    ctx.tenant.type === 'district'
      ? ctx.tenant
      : (await listActiveTenants()).find((tenant) => tenant.type === 'district')
  if (!district) return { items: [], orientationPercent: null, pageHref: null }
  const payload = await getPayload({ config })
  const [doc, paths] = await Promise.all([
    payload.findGlobal({ slug: 'state-required', depth: 1, overrideAccess: true }),
    listPagePathIndex({ tenant: district, locale: ctx.locale }),
  ])
  return toStateRequired(doc, {
    paths,
    district: {
      origin: ctx.tenant.type === 'district' ? '' : siteOrigin(district.hostname),
      locale: ctx.locale,
    },
  })
}
