'use client'

import type { SiteChoice } from '@/admin/SitePages/site-pages'

import { usePickSite } from './use-pick-site'
import styles from './SitePicker.module.css'

/** "Which site?", in the screen, when none is picked and the screen is about one (Jason, 2026-12-16). */
export const PickSiteList = ({ sites }: { readonly sites: readonly SiteChoice[] }) => {
  const pick = usePickSite()
  return (
    <ul className={styles.list}>
      {sites.map((site) => (
        <li key={site.id}>
          <button className={styles.choice} onClick={() => pick(site.id)} type="button">
            {site.name}
          </button>
        </li>
      ))}
    </ul>
  )
}
