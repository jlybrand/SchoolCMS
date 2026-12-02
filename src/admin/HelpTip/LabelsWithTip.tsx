'use client'

import { FieldLabel } from '@payloadcms/ui'

import { HelpTip } from './HelpTip'
import styles from './LabelsWithTip.module.css'

type LabelProps = {
  /** The explanation, one paragraph per line (`clientProps`). */
  tip: readonly string[]
  field?: { label?: unknown; name?: string; required?: boolean }
  path?: string
}

const labelOf = (field: LabelProps['field']): string =>
  typeof field?.label === 'string' ? field.label : (field?.name ?? '')

/**
 * Payload's own label, with a `HelpTip` beside it (Jason, 2026-12-02). For a field whose label is
 * Payload's `FieldLabel` (a radio, here Visibility). Set as `admin.components.Label` with the text
 * in `clientProps.tip`.
 */
export const FieldLabelWithTip = ({ tip, field, path }: LabelProps) => {
  const label = labelOf(field)
  return (
    <div className={styles.row}>
      <FieldLabel label={label} path={path ?? ''} required={field?.required ?? false} />
      <HelpTip about={label} text={tip} />
    </div>
  )
}

/**
 * A group's heading — Payload's own `group-field__title` — with a `HelpTip` beside it (here
 * "Where this appears").
 */
export const GroupLabelWithTip = ({ tip, field, path }: LabelProps) => {
  const label = labelOf(field)
  return (
    <h3 className={`group-field__title ${styles.row}`}>
      <FieldLabel as="span" label={label} path={path ?? ''} required={false} />
      <HelpTip about={label} text={tip} />
    </h3>
  )
}
