'use client'

import { useTenantSelection } from '@payloadcms/plugin-multi-tenant/client'
import Link from 'next/link'
import type { ReactNode } from 'react'

/**
 * One site on the "Which site?" screen (Jason, 2026-12-09). The multi-tenant plugin opens a site's
 * Menus, Colors or Site settings only for the site in its tenant box — any other it sends back. So
 * the box is set to this site FIRST, quietly (no refresh), and the link then opens the record in
 * place: no reload, no landing on another school.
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
      // The plugin matches ids with ===, and its ids are numbers on Postgres: a string would not
      // match, and it would fall back to the FIRST site — the very thing this screen prevents.
      onClick={() =>
        setTenant({ id: /^\d+$/.test(siteId) ? Number(siteId) : siteId, refresh: false })
      }
    >
      {children}
    </Link>
  )
}
