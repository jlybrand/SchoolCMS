import { Heading } from '@/components/Heading'
import type { HeadingLevel } from '@/components/Heading'
import type { ResolvedMeetingDatesBlock } from '@/content/types'
import { ui } from '@/lib/request-ui'
import { fillUi } from '@/lib/ui-strings'

import styles from './MeetingDates.module.css'

/**
 * The dates to come of one type of meeting (Jason, 2026-12-15), soonest first: what a school adds in its
 * Meetings form shows here at once. Placed by the district, on an SIC or PTA page.
 */
export type MeetingDatesProps = {
  readonly block: ResolvedMeetingDatesBlock
  readonly baseLevel: HeadingLevel
}

export const MeetingDates = ({ block, baseLevel }: MeetingDatesProps) => {
  const headingId = `${block.id}-heading`
  return (
    <section aria-labelledby={headingId}>
      <Heading id={headingId} level={baseLevel}>
        {block.heading ?? fillUi(ui().meetingDatesOf, { type: block.typeName })}
      </Heading>
      <ul className={styles.dates}>
        {block.dates.map((date) => (
          <li className={styles.date} key={date.id}>
            <time dateTime={date.iso}>{date.label}</time>
          </li>
        ))}
      </ul>
    </section>
  )
}
