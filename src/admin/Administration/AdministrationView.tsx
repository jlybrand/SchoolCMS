import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { inPayloadFrame } from '@/admin/frame'

import { ADMINISTRATION } from './administration'
import { AllSettings } from './AllSettings'
import { SettingIcon } from './SettingIcon'
import styles from './Administration.module.css'

/**
 * ADMINISTRATION (`/admin/administration`; Jason, 2026-12-16): every district-wide setting on one screen,
 * grouped, each with what it is for. One opens in the screen, with "All settings" back to here
 * (`AllSettings`). What they are is `administration.ts`. District only; anyone else goes home.
 */
export const AdministrationView = async (props: AdminViewServerProps) => {
  if (!isDistrictAdmin(props.initPageResult.req.user as AuthUser | null)) redirect('/admin')

  return inPayloadFrame(
    props,
    <Gutter>
      <AllSettings />
      <div className={styles.view} id="administration">
        <h1 className={styles.title}>Administration</h1>
        <p className={styles.intro}>Settings for the whole district.</p>
        {ADMINISTRATION.map((group) => (
          <section aria-labelledby={`administration-${group.id}`} key={group.id}>
            <h2 className={styles.group} id={`administration-${group.id}`}>
              {group.label}
            </h2>
            <ul className={styles.settings}>
              {group.settings.map((setting) => (
                <li key={setting.id}>
                  <Link className={styles.setting} href={setting.href}>
                    <SettingIcon icon={setting.icon} tone={group.id} />
                    <span>
                      <span className={styles.name}>{setting.label}</span>
                      <span className={styles.note}>{setting.note}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Gutter>,
  )
}
