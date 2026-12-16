import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import styles from '@/admin/Administration/Administration.module.css'
import { AllSettings } from '@/admin/Administration/AllSettings'
import { SettingCards } from '@/admin/Administration/SettingCards'
import { inPayloadFrame } from '@/admin/frame'

import { STAFF_LISTS } from './staff'

/** STAFF (`/admin/staff`; Jason, 2026-12-16): the lists of people (`staff.ts`). District only. */
export const StaffView = async (props: AdminViewServerProps) => {
  if (!isDistrictAdmin(props.initPageResult.req.user as AuthUser | null)) redirect('/admin')
  return inPayloadFrame(
    props,
    <Gutter>
      <AllSettings />
      <div className={styles.view} id="staff">
        <h1 className={styles.title}>Staff</h1>
        <p className={styles.intro}>
          Names, titles and emails come from CSI and are changed there. Groups and school leaders
          are kept here.
        </p>
        <SettingCards cards={STAFF_LISTS} id="lists" label="Lists" tone="green" />
      </div>
    </Gutter>,
  )
}
