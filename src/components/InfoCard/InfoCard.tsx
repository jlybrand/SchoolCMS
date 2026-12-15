import type { ReactNode } from 'react'

import { Heading } from '../Heading'
import type { HeadingLevel } from '../Heading'

import styles from './InfoCard.module.css'

/**
 * A heading, one labeled fact, then links — the look the Board of Trustees card and the School card
 * share (Jason, 2026-12-15; Bold Plus). Informational, so flat (detail rule 1); the links are plain
 * underlined ones, one to a row.
 */
export type InfoCardProps = {
  readonly id: string
  readonly heading: string
  readonly level: HeadingLevel
  /** "Next meeting", "Office hours" — shown only with the fact itself. */
  readonly label: string
  readonly fact: ReactNode | null
  readonly links: readonly { readonly href: string; readonly label: string }[]
}

export const InfoCard = ({ id, heading, level, label, fact, links }: InfoCardProps) => {
  const headingId = `${id}-heading`
  return (
    <section aria-labelledby={headingId} className={styles.card}>
      <Heading id={headingId} level={level}>
        {heading}
      </Heading>
      {fact ? (
        <div className={styles.fact}>
          <p className={styles.label}>{label}</p>
          {fact}
        </div>
      ) : null}
      {links.length > 0 ? (
        <ul className={styles.links}>
          {links.map((link) => (
            <li key={link.label}>
              <a className={styles.link} href={link.href}>
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
