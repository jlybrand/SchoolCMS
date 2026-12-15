/**
 * A school's administrators (Jason, 2026-12-11: the first school task form). The title is a
 * PARTLY fixed list: Principal and Assistant principal — repeatable, since middle and high schools
 * have several assistant principals — and Other, with the title typed in.
 *
 * PURE, shared by the collection's field, the approval diff and the public section's mapper.
 */
export const LEADER_TITLES = [
  { value: 'principal', label: 'Principal' },
  { value: 'assistant-principal', label: 'Assistant principal' },
  // The district's own list (Jason, 2026-12-15) — see `titlesOffered`.
  { value: 'superintendent', label: 'Superintendent' },
  { value: 'other', label: 'Other' },
] as const

export type LeaderTitleValue = (typeof LEADER_TITLES)[number]['value']

/**
 * Who leads a site, and so signs its Leader's message (Jason, 2026-12-15): the superintendent on
 * the district's, the principal on a school's.
 */
export const leadTitleOf = (site: 'school' | 'district'): LeaderTitleValue =>
  site === 'district' ? 'superintendent' : 'principal'

/**
 * The titles the form offers: Superintendent to the district only, so a school manager never meets
 * a choice that is not theirs — but never hidden from a row that already holds it. Convenience, not
 * a rule: a school's list goes through approval, and its site features its principal whatever it says.
 */
export const titlesOffered = <T extends { value: string }>(
  titles: readonly T[],
  { district, current }: { district: boolean; current?: unknown },
): T[] => titles.filter((t) => t.value !== 'superintendent' || district || t.value === current)

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

/** The title as people read it; null when there is none to show. */
export const leaderTitle = (row: { title?: unknown; otherTitle?: unknown }): string | null => {
  if (row.title === 'other') return text(row.otherTitle)
  return LEADER_TITLES.find((t) => t.value === row.title && t.value !== 'other')?.label ?? null
}

/**
 * The list's own heading on its form and in the district's lists (Jason, 2026-12-11: the form
 * showed the list's number, "2").
 */
export const leadersListTitle = (school: string | null | undefined): string => {
  const name = text(school)
  return name === null ? 'Administrators' : `Administrators — ${name}`
}
