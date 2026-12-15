import { toSafeHref } from '@/lib/href'

import { NO_PAGE_PATHS, pathOfPage, type PagePaths } from './page-tree'
import type { SchoolCard, SchoolCardLinkKind } from './types'

/**
 * Payload `settings` row -> the School card's details (Jason, 2026-12-15): the site's office hours
 * and where Contact us, Report an absence and Enroll go. One place, so every card on a site says
 * the same.
 *
 * PURE, and in its own file, for the reason `menus.ts` is. Takes `unknown` and never throws.
 */

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The card's links from Site settings, in the order it shows them, each a group of the same name
 * there. The State Report Card follows them, from its own form (`getSchoolCard`).
 */
export const SCHOOL_CARD_LINKS = [
  'contactUs',
  'reportAbsence',
  'enroll',
] as const satisfies readonly SchoolCardLinkKind[]

const cardOf = (doc: unknown): Row => (isRow(doc) && isRow(doc.schoolCard) ? doc.schoolCard : {})

/** A page by the path it has today, as a menu link (`menus.ts`); one with none is dropped. */
const hrefOf = (row: unknown, paths: PagePaths): string | null => {
  if (!isRow(row) || row.linkType === 'none') return null
  return row.linkType === 'page' ? pathOfPage(row.page, paths) : toSafeHref(row.href)
}

/** The hours, line by line as typed. */
export const toOfficeHours = (value: unknown): string[] =>
  (typeof value === 'string' ? value : '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')

/** Null when there is nothing to show, and the section goes. */
export const toSchoolCard = (doc: unknown, paths: PagePaths = NO_PAGE_PATHS): SchoolCard | null => {
  const card = cardOf(doc)
  const officeHours = toOfficeHours(card.officeHours)
  const links = SCHOOL_CARD_LINKS.flatMap((kind) => {
    const href = hrefOf(card[kind], paths)
    return href === null ? [] : [{ kind, href }]
  })
  return officeHours.length === 0 && links.length === 0 ? null : { officeHours, links }
}

/** True when a link goes to a page — the only case that needs the page tree. */
export const cardLinksToPages = (doc: unknown): boolean =>
  SCHOOL_CARD_LINKS.some((kind) => {
    const link = cardOf(doc)[kind]
    return isRow(link) && link.linkType === 'page'
  })
