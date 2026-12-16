'use client'

import { useStepNav } from '@payloadcms/ui'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'

import { ADMINISTRATION_PATH, settingTrail } from './administration'
import styles from './Administration.module.css'

/**
 * The way back to Administration (Jason, 2026-12-16), on every setting's screen: "All settings" in the top
 * bar (`admin.components.actions`), and "Administration" first in the breadcrumb. Nothing anywhere else.
 *
 * The screens are Payload's own, which set their own breadcrumb; this puts Administration before it, again
 * if Payload sets it after (as `SchoolFormStepNav`). Our own screens in Payload's frame get no top bar
 * actions, so they draw this themselves.
 */
export const AllSettings = () => {
  const pathname = usePathname()
  const { stepNav, setStepNav } = useStepNav()
  const wanted = settingTrail(pathname, stepNav)

  useEffect(() => {
    if (wanted !== null) setStepNav(wanted)
  })
  // Leaving for a screen of our own, which sets no breadcrumb: the last screen's must not stay on it.
  useEffect(() => () => setStepNav([]), [setStepNav])

  if (settingTrail(pathname, []) === null || pathname === ADMINISTRATION_PATH) return null
  return (
    <Link className={styles.back} href={ADMINISTRATION_PATH} id="all-settings">
      <ArrowLeft aria-hidden="true" className={styles.arrow} size={18} />
      All settings
    </Link>
  )
}
