'use client'

import { useField } from '@payloadcms/ui'
import type { RadioFieldClientComponent } from 'payload'

import { SiteIcon } from '@/components/SiteIcon'
import type { FigureIcon } from '@/content/types'
import { FIGURE_ICON_GROUPS, FIGURE_ICON_OPTIONS } from '@/lib/figure-icons'

import styles from './FigureIconField.module.css'

/**
 * A figure's icon (Jason, 2026-12-15): every choice with its picture, by topic — forty names alone
 * say little. Folded until wanted, as a site may have eight figures; folded, it shows the one chosen.
 *
 * Plain radio buttons, so the arrow keys work as in any group; stores what Payload's radio stores.
 */
export const FigureIconField: RadioFieldClientComponent = ({ path, readOnly }) => {
  const { value, setValue, disabled } = useField<string | null>({ potentiallyStalePath: path })
  const chosen = FIGURE_ICON_OPTIONS.find((option) => option.value === value) ?? {
    value: 'none' as const,
    label: 'No icon',
  }
  const id = `field-${path.replace(/\./g, '__')}`

  const choice = (icon: { value: FigureIcon | 'none'; label: string }) => (
    <label className={styles.choice} key={icon.value}>
      <input
        checked={chosen.value === icon.value}
        disabled={Boolean(readOnly || disabled)}
        name={id}
        onChange={() => setValue(icon.value)}
        type="radio"
        value={icon.value}
      />
      {icon.value === 'none' ? null : <SiteIcon name={icon.value} />}
      {icon.label}
    </label>
  )

  return (
    <details className={styles.field} id={id}>
      <summary className={styles.summary}>
        <span className={styles.name}>Icon:</span>
        {chosen.value === 'none' ? null : <SiteIcon name={chosen.value} />}
        {chosen.label}
      </summary>
      <fieldset className={styles.group}>
        <legend className={styles.hidden}>Icon</legend>
        <div className={styles.choices}>{choice({ value: 'none', label: 'No icon' })}</div>
        {FIGURE_ICON_GROUPS.map((group) => (
          <fieldset className={styles.group} key={group.label}>
            <legend className={styles.topic}>{group.label}</legend>
            <div className={styles.choices}>{group.icons.map(choice)}</div>
          </fieldset>
        ))}
      </fieldset>
    </details>
  )
}
