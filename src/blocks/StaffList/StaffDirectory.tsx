'use client'

import { Mail } from 'lucide-react'
import { useId, useMemo, useState } from 'react'

import { VisuallyHidden } from '@/components/VisuallyHidden'
import { fillUi, UI_STRINGS } from '@/lib/ui-strings'
import type { EmailDisplay, StaffListColumns, StaffMember } from '@/content/types'

import { staffShown } from './staff-filter'
import styles from './StaffList.module.css'

/**
 * The list itself, and a name filter once it is long enough to need one (AMS has one). Rendered
 * whole on the server, so every name is there without JavaScript; the filter only hides.
 *
 * EMAIL, NOT A FORM (Jason, 2026-11-13): a mailto link to the work address, shown as "Email"
 * with an icon and named for the person ("Email Jane Smith") — several sit together, so "Email"
 * alone would be ambiguous to a screen reader. Visitor-facing words are props for Phase 7.
 *
 * HOW IT SHOWS, AS THE BLOCK SAYS (Jason, 2026-12-14 — the same setting as school leaders): the
 * full address; a link on the person's name; or an email icon. Every form is named
 * "Email <name>" for a screen reader, the visible words kept inside it (2.5.3).
 */

/** Below this many people a filter is clutter. */
const FILTER_FROM = 10

export type StaffDirectoryProps = {
  readonly id: string
  readonly staff: readonly StaffMember[]
  /** The most people side by side (Jason, 2026-11-13); fewer when the space is narrow. */
  readonly maxColumns?: StaffListColumns
  /** How each email shows (Jason, 2026-12-14): the address, a link on the name, or an icon. */
  readonly emailDisplay?: EmailDisplay
  readonly filterLabel?: string
  readonly emailLabel?: string
  /**
   * How many are listed: all of them, or some of `{total}` — `{placeholders}` filled here, so the
   * server can hand them over in the page's language (`src/lib/ui-strings.ts`).
   */
  readonly countAllLabel?: string
  readonly countSomeLabel?: string
  readonly noMatchLabel?: string
}

export const StaffDirectory = ({
  id,
  staff,
  maxColumns = 3,
  emailDisplay = 'address',
  filterLabel = UI_STRINGS.findStaff,
  emailLabel = UI_STRINGS.email,
  countAllLabel = UI_STRINGS.peopleCount,
  countSomeLabel = UI_STRINGS.peopleShown,
  noMatchLabel = UI_STRINGS.noStaffMatch,
}: StaffDirectoryProps) => {
  const ids = useId()
  const [filter, setFilter] = useState('')
  const shown = useMemo(() => staffShown(staff, filter), [staff, filter])
  const filterId = `${ids}-filter`
  const countId = `${ids}-count`

  return (
    <div className={styles.directory} id={`${id}-staff`}>
      {staff.length >= FILTER_FROM ? (
        <div className={styles.filter}>
          <label className={styles.filterLabel} htmlFor={filterId}>
            {filterLabel}
          </label>
          <input
            aria-describedby={countId}
            autoComplete="off"
            className={styles.filterInput}
            id={filterId}
            onChange={(event) => setFilter(event.target.value)}
            type="search"
            value={filter}
          />
          <p aria-live="polite" className={styles.count} id={countId}>
            {fillUi(shown.length === staff.length ? countAllLabel : countSomeLabel, {
              shown: shown.length,
              total: staff.length,
            })}
          </p>
        </div>
      ) : null}
      {shown.length === 0 ? (
        <p>{noMatchLabel}</p>
      ) : (
        <ul className={styles.list} data-max-columns={maxColumns}>
          {shown.map((person) => (
            <li className={styles.person} key={person.id}>
              <p className={styles.name}>
                {person.email && emailDisplay === 'name' ? (
                  <a className={styles.nameLink} href={`mailto:${person.email}`}>
                    <VisuallyHidden>{emailLabel} </VisuallyHidden>
                    {person.name}
                  </a>
                ) : (
                  person.name
                )}
              </p>
              {person.title ? <p className={styles.title}>{person.title}</p> : null}
              {person.email && emailDisplay === 'address' ? (
                <a className={styles.email} href={`mailto:${person.email}`}>
                  <VisuallyHidden>
                    {emailLabel} {person.name}:{' '}
                  </VisuallyHidden>
                  {person.email}
                </a>
              ) : null}
              {person.email && emailDisplay === 'icon' ? (
                <a className={styles.iconLink} href={`mailto:${person.email}`}>
                  <Mail aria-hidden="true" className={styles.icon} focusable="false" />
                  <VisuallyHidden>
                    {emailLabel} {person.name}
                  </VisuallyHidden>
                </a>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
