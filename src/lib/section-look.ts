import { BOX_LABELS } from './box-look'
import type { SectionHeight, SectionWidth } from '@/content/types'

/**
 * A section's width and height (Jason, 2026-12-15): what is stored, what each is called, and the
 * reading of it. Fixed choices, so every one is designed and tested; `standard` is the design's own
 * where that is neither of the others.
 *
 * PURE, shared by the fields, the mapper and the approval diff.
 */
export const WIDTH_LABELS: Record<SectionWidth | 'standard', string> = {
  standard: 'Standard',
  contained: 'Contained',
  full: 'Full width',
}

export const HEIGHT_LABELS: Record<SectionHeight | 'medium', string> = {
  small: 'Small',
  medium: 'Medium',
  large: 'Large',
}

/** Nothing when it is as designed, so a section saved before the choice reads the same as one after. */
export const widthOf = (
  value: unknown,
  designed: SectionWidth | 'standard',
): { width?: SectionWidth } =>
  (value === 'contained' || value === 'full') && value !== designed ? { width: value } : {}

export const heightOf = (value: unknown): { height?: SectionHeight } =>
  value === 'small' || value === 'large' ? { height: value } : {}

/** "(width: Full width, height: Large)" — the choices that changed, or an empty string. */
export const lookChanges = (
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string => {
  const changed = (
    key: 'width' | 'height' | 'background' | 'border',
    labels: Record<string, string>,
  ) => {
    const label = labels[String(after[key])]
    return label !== undefined && before[key] !== after[key] ? [`${key}: ${label}`] : []
  }
  const words = [
    ...changed('width', WIDTH_LABELS),
    ...changed('height', HEIGHT_LABELS),
    // A box (Jason, 2026-12-17).
    ...changed('background', BOX_LABELS.background),
    ...changed('border', BOX_LABELS.border),
  ]
  return words.length === 0 ? '' : `(${words.join(', ')})`
}
