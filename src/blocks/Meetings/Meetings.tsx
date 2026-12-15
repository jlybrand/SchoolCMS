import { Heading, nextHeadingLevel } from '@/components/Heading'
import type { HeadingLevel } from '@/components/Heading'
import { RichText } from '@/components/RichText'
import type { MeetingRecord, ResolvedMeetingsBlock, RichText as Words } from '@/content/types'
import { ui } from '@/lib/request-ui'
import { fillUi } from '@/lib/ui-strings'

import { MeetingTabs } from './MeetingTabs'
import styles from './Meetings.module.css'

/**
 * One type of meeting, each with its agenda and minutes (Jason, 2026-12-10 and 2026-12-15): a panel a
 * meeting, in calendar order, opening to two tabs. One not approved yet says so. This school year's, with
 * the older ones behind "Show earlier meetings". Placed by the district; what it shows, a school keeps
 * through its Meetings form.
 *
 * Panels are `<details>`, as the Accordion's, for the same reasons. The day is a heading in the
 * summary, so every meeting is in the page's outline.
 */
export type MeetingsProps = {
  readonly block: ResolvedMeetingsBlock
  readonly baseLevel: HeadingLevel
}

const Panels = ({
  meetings,
  level,
}: {
  readonly meetings: readonly MeetingRecord[]
  readonly level: HeadingLevel
}) => {
  const strings = ui()
  const panel = (words: Words) =>
    words.length === 0 ? (
      <p className={styles.none}>{strings.notPostedYet}</p>
    ) : (
      <RichText baseLevel={nextHeadingLevel(level)} content={words} />
    )
  return (
    <div className={styles.meetings}>
      {meetings.map((meeting) => (
        <details className={styles.meeting} key={meeting.id}>
          <summary className={styles.summary}>
            <Heading level={level} size="lg">
              <time dateTime={meeting.iso}>{meeting.label}</time>
            </Heading>
          </summary>
          <div className={styles.inside}>
            <MeetingTabs
              // Minutes with no agenda: open on what there is.
              initial={meeting.agenda.length === 0 && meeting.minutes.length > 0 ? 1 : 0}
              tabs={[
                { label: strings.agenda, panel: panel(meeting.agenda) },
                { label: strings.minutes, panel: panel(meeting.minutes) },
              ]}
            />
          </div>
        </details>
      ))}
    </div>
  )
}

export const Meetings = ({ block, baseLevel }: MeetingsProps) => {
  const headingId = `${block.id}-heading`
  const level = nextHeadingLevel(baseLevel)
  const strings = ui()
  return (
    <section aria-labelledby={headingId}>
      <Heading id={headingId} level={baseLevel}>
        {block.heading ?? fillUi(strings.meetingsOf, { type: block.typeName })}
      </Heading>
      {block.current.length > 0 ? <Panels level={level} meetings={block.current} /> : null}
      {block.earlier.length > 0 ? (
        <details className={styles.earlier}>
          <summary className={styles.earlierButton}>{strings.earlierMeetings}</summary>
          <Panels level={level} meetings={block.earlier} />
        </details>
      ) : null}
    </section>
  )
}
