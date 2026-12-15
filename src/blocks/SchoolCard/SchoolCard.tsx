import type { HeadingLevel } from '@/components/Heading'
import { InfoCard } from '@/components/InfoCard'
import type { ResolvedSchoolCardBlock } from '@/content/types'
import { ui } from '@/lib/request-ui'

import styles from './SchoolCard.module.css'

/**
 * The School card (Jason, 2026-12-15; Bold Plus): the office hours, then Contact us, Report an
 * absence and Enroll — all from the site's Site settings, so every card on a site says the same.
 * Straight after the Principal's message it sits beside it (`BlockList`).
 */
export type SchoolCardProps = {
  readonly block: ResolvedSchoolCardBlock
  readonly baseLevel: HeadingLevel
}

export const SchoolCard = ({ block, baseLevel }: SchoolCardProps) => {
  const words = ui()
  return (
    <InfoCard
      fact={
        block.officeHours.length > 0 ? (
          <p className={styles.hours}>
            {block.officeHours.map((line, i) => (
              <span key={i}>{line} </span>
            ))}
          </p>
        ) : null
      }
      heading={block.heading ?? words.mainOffice}
      id={block.id}
      label={words.officeHours}
      level={baseLevel}
      links={block.links.map((link) => ({
        href: link.href,
        label: words[link.kind],
        // The state's own site (Jason, 2026-12-15).
        newWindow: link.kind === 'stateReportCard',
      }))}
    />
  )
}
