'use client'

import { useTenantSelection } from '@payloadcms/plugin-multi-tenant/client'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback } from 'react'

import { isRecordScreen, pickedCookie } from './picked-site'

/** The plugin matches ids with ===, and they are numbers on Postgres. */
export const pluginSite = (site: string | null): number | string | undefined =>
  site === null ? undefined : /^\d+$/.test(site) ? Number(site) : site

/**
 * Picks a site, or (null) every site (`picked-site.ts`): the cookie, the plugin's own (which its lists
 * filter by), and the screen read again — at the list itself when its address names one site's board,
 * folder or calendar, or the new pick would show nothing.
 *
 * ON A RECORD'S SCREEN, ONLY THE COOKIE. Payload replaces everything in a form whenever its screen is read
 * again, what is not saved yet included, so a pick made while writing must not touch the screen. The
 * next one follows it.
 */
export const usePickSite = () => {
  const { setTenant } = useTenantSelection()
  const router = useRouter()
  const pathname = usePathname()

  return useCallback(
    (site: string | null) => {
      document.cookie = pickedCookie(site)
      if (isRecordScreen(pathname)) return
      setTenant({ id: pluginSite(site), refresh: false })
      if (window.location.search !== '') router.push(pathname)
      router.refresh()
    },
    [pathname, router, setTenant],
  )
}
