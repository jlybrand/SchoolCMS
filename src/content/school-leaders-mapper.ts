import { toEmailHref } from '@/lib/contact'
import { leaderTitle, leadTitleOf } from '@/lib/school-leaders'

import type { ImageAsset, SchoolLeader, Tenant } from './types'

/**
 * A school's APPROVED list of administrators -> the people its page shows (Jason, 2026-12-11).
 *
 * PURE, and in its own file for that reason (as `menus.ts` is beside `navigation.ts`); the read
 * is `src/content/school-leaders.ts`. Takes `unknown` and never throws: a malformed row costs that
 * person, never the section.
 *
 *   - In the list's order. The one who leads the site — its principal, or on the district's the
 *     superintendent (`leadTitleOf`) — is `featured`: a slightly larger card.
 *   - A photo is described by the person's NAME (Jason, 2026-12-11), not the library's alt.
 *   - A photo gone from the library, or an email that is not one, is left off; the person stays.
 */

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const str = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

const rowsOf = (doc: unknown): Row[] =>
  isRow(doc) && Array.isArray(doc.leaders) ? (doc.leaders as unknown[]).filter(isRow) : []

const idOf = (value: unknown): string | null => {
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  if (isRow(value) && (typeof value.id === 'number' || typeof value.id === 'string'))
    return String(value.id)
  return null
}

/** The library photos the list uses, by id — to read them in one go. */
export const leaderPhotoIds = (doc: unknown): string[] =>
  rowsOf(doc)
    .map((row) => idOf(row.photo))
    .filter((id): id is string => id !== null)

export const toSchoolLeaders = (
  doc: unknown,
  photos: ReadonlyMap<string, ImageAsset>,
  site: Tenant['type'] = 'school',
): SchoolLeader[] =>
  rowsOf(doc).flatMap((row, index) => {
    const name = str(row.name)
    if (name === null) return []
    const photoId = idOf(row.photo)
    const photo = photoId === null ? undefined : photos.get(photoId)
    const email = str(row.email)
    const href = email === null ? null : toEmailHref(email)
    return [
      {
        id: str(row.id) ?? `leader-${index}`,
        name,
        title: leaderTitle(row),
        photo: photo ? { ...photo, alt: name } : null,
        email: email !== null && href !== null ? { text: email, href } : null,
        featured: row.title === leadTitleOf(site),
      },
    ]
  })
