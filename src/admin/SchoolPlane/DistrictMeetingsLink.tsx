import Link from 'next/link'
import type { BeforeListTableServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'

import styles from './SchoolPlane.module.css'

/**
 * Over the list of every site's meetings: the way to the district's own, on the dates-first screen
 * (Jason, 2026-12-15). Nothing for anyone else.
 */
export const DistrictMeetingsLink = ({ user }: BeforeListTableServerProps) =>
  isDistrictAdmin(user as AuthUser | null) ? (
    <p className={styles.back}>
      <Link href="/admin/meetings">Add the district’s own meetings</Link>
    </p>
  ) : null
