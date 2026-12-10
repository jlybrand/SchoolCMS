import { relationshipIdOf } from '@/access/predicates'

import { toHexColor } from './theme'

/**
 * Colors move into Site settings (Jason, 2026-12-10): which colors to copy off the old Colors
 * screen (`theme`) onto each site's Site settings row. PURE — `scripts/colors-into-settings.ts`
 * carries the plan out.
 *
 * Never overwrites: a color already on the settings row stays, so the script can run any number
 * of times. Only real colors move, in one spelling (`toHexColor`).
 */

type ColorsRow = { tenant?: unknown; primaryColor?: unknown; secondaryColor?: unknown }
type SettingsRow = ColorsRow & { id?: unknown }

export type ColorMove = {
  /** The site (tenant id). */
  site: string
  /** Its settings row, or null when it has none yet and one is made. */
  settings: string | null
  /** The color to set, or null to leave that one as it is. */
  primaryColor: string | null
  secondaryColor: string | null
}

const FIELDS = ['primaryColor', 'secondaryColor'] as const

export const planColorMove = (
  colors: readonly ColorsRow[],
  settings: readonly SettingsRow[],
): ColorMove[] =>
  colors.flatMap((row): ColorMove[] => {
    const site = relationshipIdOf(row.tenant as never)
    if (site === null) return []
    const own = settings.find((s) => relationshipIdOf(s.tenant as never) === site)

    const move = Object.fromEntries(
      FIELDS.map((field) => {
        const color = toHexColor(row[field])
        const already = own ? toHexColor(own[field]) : null
        return [field, color !== null && already === null ? color : null]
      }),
    ) as Pick<ColorMove, (typeof FIELDS)[number]>

    if (move.primaryColor === null && move.secondaryColor === null) return []
    return [{ site, settings: own?.id === undefined ? null : String(own.id), ...move }]
  })
