import type { HeadingLevel } from '@/components/Heading'
import { InfoCard } from '@/components/InfoCard'
import type { ResolvedBoardCardBlock } from '@/content/types'
import { ui } from '@/lib/request-ui'

import styles from './BoardCard.module.css'

/**
 * The Board of Trustees card (Jason, 2026-12-15; Bold Plus), for the district page: when the board
 * next meets — the next event on the Board calendar — then agendas and minutes, the members, the
 * recordings. Straight after the superintendent's message it sits beside it (`BlockList`).
 */
export type BoardCardProps = {
  readonly block: ResolvedBoardCardBlock
  readonly baseLevel: HeadingLevel
}

export const BoardCard = ({ block, baseLevel }: BoardCardProps) => {
  const words = ui()
  const { nextMeeting } = block
  return (
    <InfoCard
      fact={
        nextMeeting ? (
          <time className={styles.when} dateTime={nextMeeting.start}>
            <span className={styles.date}>{nextMeeting.date}</span>{' '}
            {nextMeeting.time ? <span className={styles.time}>{nextMeeting.time}</span> : null}
          </time>
        ) : null
      }
      heading={block.heading ?? words.boardOfTrustees}
      id={block.id}
      label={words.nextMeeting}
      level={baseLevel}
      links={block.links.map((link) => ({ href: link.href, label: words[link.kind] }))}
    />
  )
}
