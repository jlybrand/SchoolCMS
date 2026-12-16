'use client'

import { useTenantSelection } from '@payloadcms/plugin-multi-tenant/client'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { pickedCookie } from '@/admin/SitePicker/picked-site'
import { pluginSite } from '@/admin/SitePicker/use-pick-site'

/**
 * One site on the "Which site?" screen (Jason, 2026-12-09). The multi-tenant plugin opens a site's
 * Menus, Colors or Site settings only for the site in its tenant box — any other it sends back. So
 * the box is set to this site FIRST, quietly (no refresh), and the link then opens the record in
 * place: no reload, no landing on another school. Choosing it picks it everywhere (Jason, 2026-12-16).
 */
export const SiteRecordLink = ({
  siteId,
  href,
  children,
}: {
  siteId: string
  href: string
  children: ReactNode
}) => {
  const { setTenant } = useTenantSelection()
  return (
    <Link
      href={href}
      onClick={() => {
        document.cookie = pickedCookie(siteId)
        setTenant({ id: pluginSite(siteId), refresh: false })
      }}
    >
      {children}
    </Link>
  )
}
