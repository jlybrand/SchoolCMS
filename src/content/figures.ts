import { FIGURE_ICONS } from './types'
import type { Figure, FigureIcon } from './types'

/**
 * Payload `settings` row -> the site's figures, "by the numbers" (Jason, 2026-12-15). One place, so
 * a figure changed once changes wherever the numbers band is.
 *
 * PURE, and in its own file, for the reason `menus.ts` is. Takes `unknown` and never throws.
 */

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

const iconOf = (value: unknown): FigureIcon | null =>
  FIGURE_ICONS.find((icon) => icon === value) ?? null

/** A number with no words says nothing, nor words with no number: either way, dropped. */
export const toFigures = (doc: unknown): Figure[] =>
  (isRow(doc) && Array.isArray(doc.figures) ? (doc.figures as unknown[]) : []).flatMap(
    (row, index) => {
      if (!isRow(row)) return []
      const value = str(row.value)
      const label = str(row.label)
      if (value === null || label === null) return []
      return [{ id: str(row.id) ?? `figure-${index}`, value, label, icon: iconOf(row.icon) }]
    },
  )
