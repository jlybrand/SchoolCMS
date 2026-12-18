import { DefaultNav } from '@payloadcms/next/rsc'
import type { ComponentProps, CSSProperties } from 'react'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { PLATFORM_COLORS } from '@/admin/Brand/brand'
import { getAdminBrand } from '@/admin/Brand/brand-data'
import { menuColors } from '@/admin/Brand/menu-colors'
import { schoolsOf } from '@/admin/SchoolPlane/school-data'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'

type Props = ComponentProps<typeof DefaultNav>

/**
 * The side navigation (`admin.components.Nav`): Payload's own, with one change for the district
 * AND school managers (Jason, 2026-11-18). The short menu of actions (`ActionMenu`, in
 * `beforeNavLinks`) comes first; the district's collection groups move under "Everything else"
 * (`EverythingElse`, in `afterNavLinks`), and a school manager has no fold (2026-12-01). Here
 * Payload's nav is told there is nothing to group, so it does not draw them; everything else it draws — the dashboard link, the tenant box, the links
 * around the groups, log out, the mobile toggle — is untouched.
 *
 * In the site's colors (Jason, 2026-12-18): the district's, or a school manager's or contributor's school's
 * (`menuColors`), as the band across their dashboard.
 *
 * Anyone else gets Payload's navigation as is.
 */
export const ActionNav = async (props: Props) => {
  const me = props.user as AuthUser | null
  if (!isDistrictAdmin(me) && !sendsForApproval(me)) return <DefaultNav {...props} />
  const site = isDistrictAdmin(me) ? undefined : (await schoolsOf(props.payload, me))[0]
  const { primary, secondary } =
    (site ? (await getAdminBrand(props.payload, site)).rule : null) ?? PLATFORM_COLORS
  const { base, accent, accentHover, onAccent } = menuColors(primary, secondary)
  return (
    // No box of its own: only the colors, for the menu inside to take.
    <div
      style={
        {
          display: 'contents',
          '--site-menu-base': base,
          '--site-menu-accent': accent,
          '--site-menu-accent-hover': accentHover,
          '--site-menu-on-accent': onAccent,
        } as CSSProperties
      }
    >
      <DefaultNav {...props} visibleEntities={{ collections: [], globals: [] }} />
    </div>
  )
}
