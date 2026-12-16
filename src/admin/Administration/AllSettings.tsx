'use client'

import { useAuth, useStepNav } from '@payloadcms/ui'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { SITE_SETTINGS_PATH, siteSettingAt } from '@/admin/SiteSettings/site-settings'

import { ADMINISTRATION_PATH, adminSettingAt, settingTrail } from './administration'
import styles from './Administration.module.css'

/**
 * The way back (Jason, 2026-12-16) to Administration, or to the site's settings, on every setting's screen: "All
 * settings" in the top bar (`admin.components.actions`), and where it goes first in the breadcrumb.
 * Nothing anywhere else. The district's.
 *
 * The screens are Payload's own, which set their own breadcrumb; this puts Administration before it, again
 * if Payload sets it after (as `SchoolFormStepNav`). Our own screens in Payload's frame get no top bar
 * actions, so they draw this themselves.
 */
export const AllSettings = () => {
  const pathname = usePathname()
  const { stepNav, setStepNav } = useStepNav()
  const part = useSearchParams().get('part')
  // A school manager opens some of these records too, from their own tasks, with their own way back.
  const district = isDistrictAdmin(useAuth().user as AuthUser | null)
  const wanted = district ? settingTrail(pathname, stepNav, part) : null

  useEffect(() => {
    if (wanted !== null) setStepNav(wanted)
  })
  // Leaving for a screen of our own, which sets no breadcrumb: the last screen's must not stay on it.
  useEffect(() => (district ? () => setStepNav([]) : undefined), [district, setStepNav])

  const back = !district
    ? null
    : adminSettingAt(pathname) !== null
      ? { href: ADMINISTRATION_PATH, label: 'All settings' }
      : siteSettingAt(pathname, part) !== null
        ? { href: SITE_SETTINGS_PATH, label: 'All site settings' }
        : null
  if (back === null) return null
  return (
    <Link className={styles.back} href={back.href} id="all-settings">
      <ArrowLeft aria-hidden="true" className={styles.arrow} size={18} />
      {back.label}
    </Link>
  )
}
