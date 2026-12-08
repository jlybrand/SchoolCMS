'use client'

import { useTenantSelection } from '@payloadcms/plugin-multi-tenant/client'
import { GridViewIcon } from '@payloadcms/ui'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

import styles from './Nav.module.css'

/**
 * The way home, at the very top of the side navigation (`admin.components.beforeNav`, above the
 * multi-tenant plugin's "Filter by Tenant") —
 * for both planes (Jason, 2026-11-12: an icon that signifies dashboard, at the top, district and
 * school alike). `/admin` is each plane's home: the district dashboard, or a school manager's own
 * home screen (`src/admin/SchoolPlane/SchoolHome.tsx`).
 *
 * Icon only, so the LINK carries the name ("Dashboard") and the icon is hidden from assistive
 * technology; `title` says the same to a mouse user hovering over it. Marked current on the home
 * screen itself, as Payload's own links are.
 *
 * HOME CLEARS THE SITE FILTER (Jason, 2026-12-08): the multi-tenant plugin's "Filter by Tenant"
 * goes back to every site, through the plugin's own `setTenant` — which clears its cookie, so the
 * dashboard and the screens after it list every site. Only for someone with more than one site to
 * choose from: a school manager's one site stays chosen (the plugin would only choose it again).
 *
 * ON ARRIVAL, NOT ON THE CLICK (Jason, 2026-12-08: from an open page or post it "is not reset until
 * clicked again"). On a document's form the plugin's tenant field puts the select back on that
 * document's site whenever the selection changes, so a reset made while the form is still on
 * screen is undone at once. The click only asks; the reset happens once the dashboard is open,
 * and the dashboard is refreshed so it lists every site. Already home, it happens at once.
 */
/**
 * A reset asked for by the click, made on arrival. Module-level, not component state, so it
 * survives the side navigation being drawn again on the way.
 */
let resetAsked = false

export const DashboardNavLink = () => {
  const pathname = usePathname()
  const current = pathname === '/admin' || pathname === '/admin/'
  const { options, selectedTenantID, setTenant } = useTenantSelection()
  const chooses = options.length > 1

  useEffect(() => {
    if (!current || !resetAsked) return
    resetAsked = false
    if (chooses && selectedTenantID !== undefined) setTenant({ id: undefined, refresh: true })
  }, [current, chooses, selectedTenantID, setTenant])

  const resetSite = () => {
    if (!chooses || selectedTenantID === undefined) return
    if (current) setTenant({ id: undefined, refresh: true })
    else resetAsked = true
  }
  return (
    <Link
      aria-current={current ? 'page' : undefined}
      aria-label="Dashboard"
      className={styles.dashboard}
      href="/admin"
      id="nav-dashboard"
      onClick={resetSite}
      title="Dashboard"
    >
      <span aria-hidden="true" className={styles.icon}>
        <GridViewIcon />
      </span>
    </Link>
  )
}
