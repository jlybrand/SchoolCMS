import { localizedPath } from '@/lib/locales'
import { siteOrigin } from '@/lib/seo'

import type { Locale, SchoolGroup, SchoolLevel } from './types'

/**
 * Tenant rows -> the "Our schools" list (Jason, 2026-12-10; Bold Plus 3b-2): every school, grouped
 * Elementary / Middle / High by the levels it serves (`tenants.gradesServed` — the same ticks that
 * place alerts by level), each linking to its own front page in the visitor's language.
 *
 * PURE, and in its own file for that reason (as `menus.ts` is beside `navigation.ts`). Takes
 * `unknown` and never throws: a malformed row costs that school, never the list.
 *
 *   - A school serving two levels (a K–8) is listed under BOTH.
 *   - A school with no level ticked goes under "Other", last — a gap in the data must not make a
 *     school disappear from the district's list of schools.
 *   - The district site is not a school. Empty levels are left out.
 */

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

const LEVELS: readonly SchoolLevel[] = ['elementary', 'middle', 'high']

export const groupSchools = (rows: unknown, locale: Locale): SchoolGroup[] => {
  if (!Array.isArray(rows)) return []

  const groups = new Map<SchoolGroup['level'], SchoolGroup['schools']>(
    [...LEVELS, 'other' as const].map((level) => [level, []]),
  )

  for (const row of rows) {
    if (!isRow(row) || row.type === 'district') continue
    const name = str(row.name)
    const hostname = str(row.hostname)
    if (name === null || hostname === null) continue

    const school = {
      id: String(row.id ?? hostname),
      name,
      href: `${siteOrigin(hostname)}${localizedPath('/', locale)}`,
    }
    const served = isRow(row.gradesServed) ? row.gradesServed : {}
    const levels = LEVELS.filter((level) => served[level] === true)
    for (const level of levels.length > 0 ? levels : (['other'] as const)) {
      groups.get(level)?.push(school)
    }
  }

  return [...groups]
    .filter(([, schools]) => schools.length > 0)
    .map(([level, schools]) => ({
      level,
      schools: schools.sort((a, b) =>
        a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }),
      ),
    }))
}
