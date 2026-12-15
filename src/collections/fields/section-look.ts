import type { Field } from 'payload'

import type { SectionWidth } from '@/content/types'
import { HEIGHT_LABELS, WIDTH_LABELS } from '@/lib/section-look'

/**
 * How a section looks, as fixed choices (Jason, 2026-11-04 and 2026-12-15) — never a class name or a
 * size typed in. Anyone who may edit the section may choose, a school included (Jason, 2026-12-15);
 * which sections a school may edit is `SCHOOL_BLOCKS`' to say, not these fields'.
 *
 * Radios, not selects: Payload's select fails axe (`docs/phases/04` §17). The default is the
 * section's design, and fills the rows saved before the choice existed.
 */
export const widthField = ({
  designed,
  description,
  condition,
}: {
  /** The section's own width; `standard` where that is neither contained nor full. */
  designed: SectionWidth | 'standard'
  description: string
  condition?: (data: unknown, siblingData: Record<string, unknown> | undefined) => boolean
}): Field => ({
  name: 'width',
  type: 'radio',
  label: 'Width',
  defaultValue: designed,
  options: (designed === 'standard'
    ? (['standard', 'contained', 'full'] as const)
    : (['contained', 'full'] as const)
  ).map((value) => ({ value, label: WIDTH_LABELS[value] })),
  admin: { layout: 'horizontal', description, ...(condition ? { condition } : {}) },
})

export const heightField = (description: string): Field => ({
  name: 'height',
  type: 'radio',
  label: 'Height',
  defaultValue: 'medium',
  options: (['small', 'medium', 'large'] as const).map((value) => ({
    value,
    label: HEIGHT_LABELS[value],
  })),
  admin: { layout: 'horizontal', description },
})
