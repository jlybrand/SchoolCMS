import Link from 'next/link'

import type { SettingIconName, SettingTone } from './administration'
import { SettingIcon } from './SettingIcon'
import styles from './Administration.module.css'

export type SettingCard = {
  readonly id: string
  readonly label: string
  readonly note: string
  readonly icon: SettingIconName
  readonly href: string
}

/** One group of settings as cards: Administration's, and a site's (Jason, 2026-12-16). */
export const SettingCards = ({
  id,
  label,
  tone,
  cards,
}: {
  readonly id: string
  readonly label: string
  readonly tone: SettingTone
  readonly cards: readonly SettingCard[]
}) => (
  <section aria-labelledby={`settings-${id}`}>
    <h2 className={styles.group} id={`settings-${id}`}>
      {label}
    </h2>
    <ul className={styles.settings}>
      {cards.map((card) => (
        <li key={card.id}>
          {/* Not loaded ahead: some addresses redirect, and that request never finishes. */}
          <Link className={styles.setting} href={card.href} prefetch={false}>
            <SettingIcon icon={card.icon} tone={tone} />
            <span>
              <span className={styles.name}>{card.label}</span>
              <span className={styles.note}>{card.note}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  </section>
)
