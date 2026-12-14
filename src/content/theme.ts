import { getPayload } from 'payload'

import config from '@payload-config'

import { toTheme } from './theme-tokens'
import type { ContentContext, Theme } from './types'

/**
 * Theme lookup (`03` §5, `02` §4.4).
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * It may import the SDK. It returns DD2 domain types and nothing else.
 * ============================================================================
 *
 * Runs at build or revalidate time, never per visitor (`02` §5).
 */

/**
 * A site's token overrides, from the two colors in its SITE SETTINGS (Jason, 2026-12-10; the old
 * Colors screen retired 2026-12-14). No overrides — never null — when the site has no settings
 * row, no colors, or a value that is not a color (`toTheme`): each renders the platform's default
 * palette.
 *
 * `overrideAccess: true` for the reason `getNavigation` gives, which makes the `tenant`
 * clause the ONLY scoping on this path.
 */
export const getTheme = async (ctx: Pick<ContentContext, 'tenant'>): Promise<Theme> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'settings',
    where: { tenant: { equals: ctx.tenant.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    select: { primaryColor: true, secondaryColor: true },
  })
  return toTheme(docs[0])
}
