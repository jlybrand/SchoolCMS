'use client'

import { GridViewIcon } from '@payloadcms/ui'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'

import { pickedCookie } from '@/admin/SitePicker/picked-site'

import styles from './Nav.module.css'

/**
 * The way home, at the very top of the side navigation (`admin.components.beforeNav`, above the
 * district's site box) —
 * for both planes (Jason, 2026-11-12: an icon that signifies dashboard, at the top, district and
 * school alike). `/admin` is each plane's home: the district dashboard, or a school manager's own
 * home screen (`src/admin/SchoolPlane/SchoolHome.tsx`).
 *
 * Icon only, so the LINK carries the name ("Dashboard") and the icon is hidden from assistive
 * technology; `title` says the same to a mouse user hovering over it. Marked current on the home
 * screen itself, as Payload's own links are.
 *
 * HOME GOES BACK TO ALL SITES (Jason, 2026-12-08 and 2026-12-16): the site box's pick is cleared, the one thing
 * besides the box that changes it. The cookie goes before the screen is asked for, so it comes with every
 * site; already home, it is asked for again. Not for a click that opens a new tab. A school manager
 * has one school and no pick.
 */
export const DashboardNavLink = () => {
  const pathname = usePathname()
  const router = useRouter()
  const current = pathname === '/admin' || pathname === '/admin/'
  return (
    <Link
      aria-current={current ? 'page' : undefined}
      aria-label="Dashboard"
      className={styles.dashboard}
      href="/admin"
      id="nav-dashboard"
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return
        document.cookie = pickedCookie(null)
        if (current) router.refresh()
      }}
      title="Dashboard"
    >
      <span aria-hidden="true" className={styles.icon}>
        <GridViewIcon />
      </span>
    </Link>
  )
}
