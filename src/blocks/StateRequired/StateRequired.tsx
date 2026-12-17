import { Heading } from '@/components/Heading'
import type { HeadingLevel } from '@/components/Heading'
import { Link } from '@/components/Link'
import type { ResolvedStateRequiredBlock } from '@/content/types'
import { ui } from '@/lib/request-ui'
import { fillUi } from '@/lib/ui-strings'

import styles from './StateRequired.module.css'

/**
 * The district's state-required information (Jason, 2026-12-17): the board's orientation completion, then each item
 * the state requires, linking where the district's form says. Kept in Administration; placed by the district.
 */
export type StateRequiredProps = {
  readonly block: ResolvedStateRequiredBlock
  readonly baseLevel: HeadingLevel
}

export const StateRequired = ({ block, baseLevel }: StateRequiredProps) => {
  const words = ui()
  const headingId = `${block.id}-heading`
  return (
    <section aria-labelledby={headingId} className={styles.section}>
      <Heading id={headingId} level={baseLevel}>
        {block.heading ?? (block.show === 'figure' ? words.boardOrientation : words.stateRequired)}
      </Heading>
      {block.orientationPercent === null ? null : (
        <p className={styles.orientation}>
          {fillUi(words.orientationDone, { percent: String(block.orientationPercent) })}
        </p>
      )}
      {block.items.length === 0 ? null : (
        <ul className={styles.list}>
          {block.items.map((item) => (
            <li key={`${item.label}-${item.href}`}>
              <Link href={item.href}>{item.label}</Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
