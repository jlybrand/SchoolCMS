'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, useSyncExternalStore, type ReactNode } from 'react'

import { VisuallyHidden } from '@/components/VisuallyHidden'
import { fillUi } from '@/lib/ui-strings'

import styles from './Calendar.module.css'

/**
 * The events row's paging (Bold Plus, Jason 2026-12-10/14): a few events at a time — one on a
 * phone, three, four on a wide screen — with Earlier and Later buttons on either side of the row
 * (Jason, 2026-12-14), disabled at the ends. NEVER SIDEWAYS SCROLLING. A polite "Showing events 1 to 3 of 9" says where a screen-reader
 * user is. The events are rendered on the server and handed in; this only chooses which show.
 * Without a script the first three show.
 */
export type EventRowProps = {
  /** The section's heading, already rendered — beside the buttons in one line. */
  readonly heading: ReactNode
  /** "Full calendar", already rendered, or null. */
  readonly fullCalendar: ReactNode
  readonly items: readonly { key: string; node: ReactNode }[]
  readonly words: {
    readonly earlier: string
    readonly later: string
    /** "Showing events {from} to {to} of {total}" in the page's language. */
    readonly showing: string
  }
}

const WIDE = '(min-width: 80rem)'
const MEDIUM = '(min-width: 40rem)'

const subscribe = (onChange: () => void) => {
  const queries = [window.matchMedia(WIDE), window.matchMedia(MEDIUM)]
  queries.forEach((q) => q.addEventListener('change', onChange))
  return () => queries.forEach((q) => q.removeEventListener('change', onChange))
}

/** How many show at once: four wide, three, one on a phone; three on the server. */
const perPageNow = () =>
  window.matchMedia(WIDE).matches ? 4 : window.matchMedia(MEDIUM).matches ? 3 : 1

export const EventRow = ({ heading, fullCalendar, items, words }: EventRowProps) => {
  const perPage = useSyncExternalStore(subscribe, perPageNow, () => 3)
  const [first, setFirst] = useState(0)
  const total = items.length
  // A narrower screen can leave the start past the last page; hold it on the last.
  const start = Math.min(first, Math.max(0, total - perPage))
  const end = Math.min(total, start + perPage)
  const paged = total > perPage
  const button = (direction: 'earlier' | 'later') =>
    direction === 'earlier' ? (
      <button
        aria-label={words.earlier}
        className={styles.rowButton}
        disabled={start === 0}
        onClick={() => setFirst(Math.max(0, start - perPage))}
        type="button"
      >
        <ChevronLeft aria-hidden="true" className={styles.rowIcon} focusable="false" />
      </button>
    ) : (
      <button
        aria-label={words.later}
        className={styles.rowButton}
        disabled={end >= total}
        onClick={() => setFirst(Math.min(total - 1, start + perPage))}
        type="button"
      >
        <ChevronRight aria-hidden="true" className={styles.rowIcon} focusable="false" />
      </button>
    )
  return (
    <div className={styles.row}>
      {heading === null && fullCalendar === null ? null : (
        <div className={styles.rowHead}>
          {heading}
          {fullCalendar === null ? null : <div className={styles.rowTools}>{fullCalendar}</div>}
        </div>
      )}
      <div aria-live="polite">
        <VisuallyHidden>
          {fillUi(words.showing, { from: total === 0 ? 0 : start + 1, to: end, total })}
        </VisuallyHidden>
      </div>
      {/* Earlier at the row's start, Later at its end (Jason, 2026-12-14) — mirrored in RTL. */}
      <div className={styles.rowBody} data-paged={paged || undefined}>
        {paged ? button('earlier') : null}
        <ul className={styles.rowList} data-per-page={perPage}>
          {items.map((item, i) => (
            <li className={styles.rowItem} hidden={i < start || i >= end} key={item.key}>
              {item.node}
            </li>
          ))}
        </ul>
        {paged ? button('later') : null}
      </div>
    </div>
  )
}
