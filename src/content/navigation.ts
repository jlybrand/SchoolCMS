import { getPayload } from 'payload'

import config from '@payload-config'

import { siteOrigin } from '@/lib/seo'

import { linksToPages, rehomeLinks, toNavigation } from './menus'
import { listPagePathIndex } from './pages'
import { listActiveTenants } from './tenants'
import type { ContentContext, Navigation } from './types'

/**
 * Menu lookup (`03` §5, `02` §11).
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * It may import the SDK. It returns DD2 domain types and nothing else.
 * ============================================================================
 *
 * Runs at build or revalidate time, never per visitor (`02` §5).
 */

/**
 * A tenant's menus. Empty menus — never null — when the tenant has no row, so a new site
 * renders a header with its name in it rather than failing on the day it is created
 * (`09` §7: adding a tenant is data, not DevOps).
 *
 * `overrideAccess: true` because this is the platform rendering its own site: the collection
 * is district-only by access, and an anonymous visitor's page still needs its header. That
 * makes the `tenant` clause below the ONLY scoping on this path — the access functions are
 * not doing it here.
 *
 * No published/draft filter, unlike `pages`: `navigation` has no drafts. A saved menu is a
 * live menu.
 */
const readMenus = async (ctx: ContentContext): Promise<Navigation> => {
  const payload = await getPayload({ config })

  const { docs } = await payload.find({
    collection: 'navigation',
    where: { tenant: { equals: ctx.tenant.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  /**
   * Links to a page are resolved to its path today (Jason, 2026-10-29). The tree is read only
   * when a menu has one, and read through `listPagePathIndex`, so it is this tenant's
   * published, public pages — a page on another site cannot become a link here.
   */
  const paths = linksToPages(docs[0]) ? await listPagePathIndex(ctx) : undefined

  return toNavigation(docs[0], paths)
}

/**
 * THE FOOTER IS THE DISTRICT'S (Jason, 2026-12-11): every site shows the district site's footer
 * links as "Resources" — one list the district keeps, legal and district-wide. A school's own
 * footer menu is not shown. The district's paths are made absolute (`rehomeLinks`), so "Website
 * accessibility" on a school's footer goes to the district's page, not to a page of that school.
 * "Join us" (registration, careers) is the district's in the same way.
 */
export const getNavigation = async (ctx: ContentContext): Promise<Navigation> => {
  const own = await readMenus(ctx)
  if (ctx.tenant.type === 'district') return own

  const district = (await listActiveTenants()).find((tenant) => tenant.type === 'district')
  if (!district) return { ...own, footer: [], join: [] }

  const { footer, join } = await readMenus({ tenant: district, locale: ctx.locale })
  const origin = siteOrigin(district.hostname)
  return {
    ...own,
    footer: rehomeLinks(footer, origin, ctx.locale),
    join: rehomeLinks(join, origin, ctx.locale),
  }
}
