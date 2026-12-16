import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { inPayloadFrame } from '@/admin/frame'

import { ADMINISTRATION } from './administration'
import { AllSettings } from './AllSettings'
import { SettingCards } from './SettingCards'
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
          <SettingCards
            cards={group.settings}
            id={group.id}
            key={group.id}
            label={group.label}
            tone={group.tone}
          />
        ))}
      </div>
    </Gutter>,
  )
}
