'use client'

import { useTenantSelection } from '@payloadcms/plugin-multi-tenant/client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

import styles from './SchoolPlane.module.css'

/**
 * The step between choosing a board and writing the post (Jason, 2026-12-02). The post's own form
 * takes its site from Payload's tenant box — with none chosen it stops to ask "Assign tenant", and
 * with another site chosen the post would start on the wrong one. So the box is set to the
 * board's site first, then the form opens. A school manager's box already holds their school.
 *
 * The link is there for the moment before the script runs, and for no script at all.
 */
export const OpenPostForm = ({ site, href }: { site: string; href: string }) => {
  const { setTenant } = useTenantSelection()
  const router = useRouter()

  useEffect(() => {
    setTenant({ id: /^\d+$/.test(site) ? Number(site) : site, refresh: false })
    router.replace(href)
  }, [site, href, setTenant, router])

  return (
    <p className={styles.empty}>
      <Link href={href}>Write the post</Link>
    </p>
  )
}
