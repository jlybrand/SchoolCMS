'use client'

import { useTenantSelection } from '@payloadcms/plugin-multi-tenant/client'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback } from 'react'

import { SITE_SETTINGS_PATH, siteSettingAt } from '@/admin/SiteSettings/site-settings'

import { isRecordScreen, pickedCookie } from './picked-site'

/** The plugin matches ids with ===, and they are numbers on Postgres. */
export const pluginSite = (site: string | null): number | string | undefined =>
  site === null ? undefined : /^\d+$/.test(site) ? Number(site) : site

/**
 * Picks a site, or (null) every site (`picked-site.ts`): the cookie, the plugin's own (which its lists
 * filter by, left alone on a record's screen, where it is that record's), and the screen read again.
 *
 * A list's address can name one site's board, folder or calendar: it goes to the list itself, or the new
 * pick would show nothing. One site's setting goes to Site settings, which is then the new pick's.
 */
export const usePickSite = () => {
  const { setTenant } = useTenantSelection()
  const router = useRouter()
  const pathname = usePathname()

  return useCallback(
    (site: string | null) => {
      document.cookie = pickedCookie(site)
      const onRecord = isRecordScreen(pathname)
      if (!onRecord) setTenant({ id: pluginSite(site), refresh: false })
      if (siteSettingAt(pathname, null) !== null) router.push(SITE_SETTINGS_PATH)
      else if (!onRecord && window.location.search !== '') router.push(pathname)
      router.refresh()
    },
    [pathname, router, setTenant],
  )
}
