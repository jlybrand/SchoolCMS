import { localizedPath } from '@/lib/locales'
import { toSafeHref } from '@/lib/href'

import type { PagePaths } from './page-tree'
import type { Locale } from './types'

/**
 * STATE-REQUIRED INFORMATION (Jason, 2026-11-18; built 2026-12-17): the district's form, as the site shows it. Each item
 * links to a page on the district's site, a file in its library, or an outside address; one with nowhere to go is
 * not shown. PURE — the query is `state-required.ts`.
 */

/** The list the form starts with; the district renames, reorders and adds (Jason, 2026-12-17). */
/** Name order, A to Z, whatever the case; an item with no name yet goes last (Jason, 2026-12-17). */
export const sortItems = <T extends { label?: unknown }>(items: readonly T[]): T[] => {
  const name = (item: T) => (typeof item.label === 'string' ? item.label.trim() : '')
  return [...items].sort((a, b) =>
    name(a) === '' || name(b) === ''
      ? Number(name(a) === '') - Number(name(b) === '')
      : name(a).localeCompare(name(b), 'en', { sensitivity: 'base' }),
  )
}

/** The list the form starts with, A to Z; the district renames and adds (Jason, 2026-12-17). */
export const STATE_REQUIRED_ITEMS: readonly string[] = sortItems(
  [
    'Annual budget',
    'Annual audit',
    'Surplus property',
    'Directory and military opt-out form',
    'School board meetings',
    'School districts and special schools flexibility',
    'Transaction register',
    'Policy manual and administrative rule manual',
    'Administrative cost reports',
    'Health education curriculum',
    'Alternative education program information opt-out form',
    'Sex offender registry',
    'Curriculum complaint forms',
    'Five-year strategic plan',
    'District organization chart',
    'McKinney-Vento information',
  ].map((label) => ({ label })),
).map(({ label }) => label)

export type StateRequiredItem = { label: string; href: string; kind: 'page' | 'file' | 'address' }

export type StateRequired = {
  items: StateRequiredItem[]
  /** The school board members who have completed orientation, as a whole percent; null when not given. */
  orientationPercent: number | null
  /** The district page that shows the list, which every footer links to; null when none is chosen. */
  pageHref: string | null
}

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const idOf = (value: unknown): string | null =>
  isRow(value)
    ? idOf(value.id)
    : typeof value === 'number' || typeof value === 'string'
      ? String(value)
      : null

export const toStateRequired = (
  doc: unknown,
  {
    paths,
    district,
  }: {
    paths: PagePaths
    /** Shown on a school's site: the district's addresses, made whole. */
    district?: { origin: string; locale: Locale }
  },
): StateRequired => {
  if (!isRow(doc)) return { items: [], orientationPercent: null, pageHref: null }
  const page = (id: unknown): string | null => {
    const path = paths.get(idOf(id) ?? '')
    if (path === undefined) return null
    return district ? `${district.origin}${localizedPath(path, district.locale)}` : path
  }
  const items = sortItems((Array.isArray(doc.items) ? doc.items : []).filter(isRow)).flatMap(
    (item): StateRequiredItem[] => {
      if (!isRow(item) || typeof item.label !== 'string' || item.label.trim() === '') return []
      const label = item.label.trim()
      if (item.linkType === 'file') {
        const url = isRow(item.file) && typeof item.file.url === 'string' ? item.file.url : null
        return url === null
          ? []
          : [{ label, href: district ? `${district.origin}${url}` : url, kind: 'file' }]
      }
      if (item.linkType === 'address') {
        const href = toSafeHref(item.href)
        return href === null ? [] : [{ label, href, kind: 'address' }]
      }
      const href = page(item.page)
      return href === null ? [] : [{ label, href, kind: 'page' }]
    },
  )
  const percent = doc.orientationPercent
  return {
    items,
    orientationPercent:
      typeof percent === 'number' && percent >= 0 && percent <= 100 ? Math.round(percent) : null,
    pageHref: page(doc.page),
  }
}
