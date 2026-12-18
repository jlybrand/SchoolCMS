'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { Heading, type HeadingLevel } from '@/components/Heading'
import { VisuallyHidden } from '@/components/VisuallyHidden'

import styles from './Calendar.module.css'

/**
 * The grid's month, one at a time (Jason, 2026-11-11). The months are server-rendered and handed in as
 * `panels`; this only chooses which to show.
 *
 * ONE LINE above the grid (Jason, 2026-12-18): the calendar's heading at the start, the month between its
 * two arrows in the center, and the calendar's own icons (`tools`) at the end. The arrows are named in words for screen readers, and
 * `title` shows the same words on hover.
 *
 * The month's name is a heading inside a polite live region, so a screen-reader user hears
 * "December 2026" after pressing Next — and the table names itself after the same heading
 * (`labelId`), so the two cannot disagree.
 */
export type MonthSwitcherProps = {
  readonly labels: readonly string[]
  readonly panels: readonly ReactNode[]
  readonly labelId: string
  readonly level: HeadingLevel
  /** The calendar's heading, when it has one. */
  readonly heading?: ReactNode
  readonly tools?: ReactNode
  /** In the page's language, from the server half (Phase 7 PR 2b). */
  readonly previousLabel?: string
  readonly nextLabel?: string
}

export const MonthSwitcher = ({
  labels,
  panels,
  labelId,
  level,
  heading,
  tools,
  previousLabel = 'Previous month',
  nextLabel = 'Next month',
}: MonthSwitcherProps) => {
  const [index, setIndex] = useState(0)
  const last = labels.length - 1
  return (
    <div className={styles.months}>
      <div className={styles.monthNav}>
        <div className={styles.monthHeading}>{heading}</div>
        <div className={styles.monthChoice}>
          <button
            className={styles.iconButton}
            disabled={index === 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            title={previousLabel}
            type="button"
          >
            <ChevronLeft aria-hidden="true" className={styles.arrow} />
            <VisuallyHidden>{previousLabel}</VisuallyHidden>
          </button>
          <div aria-live="polite" className={styles.monthLabel}>
            <Heading id={labelId} level={level} size="lg">
              {labels[index]}
            </Heading>
          </div>
          <button
            className={styles.iconButton}
            disabled={index === last}
            onClick={() => setIndex((i) => Math.min(last, i + 1))}
            title={nextLabel}
            type="button"
          >
            <ChevronRight aria-hidden="true" className={styles.arrow} />
            <VisuallyHidden>{nextLabel}</VisuallyHidden>
          </button>
        </div>
        {tools}
      </div>
      {panels[index]}
    </div>
  )
}
