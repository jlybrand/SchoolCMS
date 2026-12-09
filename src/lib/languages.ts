import {
  ALL_LOCALES,
  DEFAULT_LOCALE,
  ENGLISH_LOCALE_NAMES,
  localeFieldName,
  TIER_1_LOCALES,
} from '@/lib/locales'
import type { Locale } from '@/content/types'

/**
 * TURNING LANGUAGES ON (Phase 7 PR 6; Jason, 2026-12-09, option A). ONE district-wide list — the
 * district's "Languages" screen (`src/globals/Languages.ts`) — for every site: a family sees the
 * same languages whichever school's site it lands on. (A per-site choice was withdrawn
 * 2026-11-18.)
 *
 * LOCKED until a real translation engine is connected: no language can be turned on without one,
 * and with none every site is English whatever the list says — so production never puts a
 * "translated" label on English words. Which languages DD2 must serve is a Title VI question for
 * counsel (`08` §10); this is only the switch.
 *
 * PURE.
 */

/** The Tier 1 languages ticked on the Languages record, in the platform's order. */
export const turnedOnFrom = (doc: Readonly<Record<string, unknown>> | null | undefined): Locale[] =>
  TIER_1_LOCALES.filter((locale) => doc?.[localeFieldName(locale)] === true)

/** What every site serves: English first, always; the rest only with an engine connected. */
export const servedLocales = ({
  turnedOn,
  engineReady,
}: {
  turnedOn: readonly Locale[]
  engineReady: boolean
}): Locale[] =>
  engineReady
    ? ALL_LOCALES.filter((locale) => locale === DEFAULT_LOCALE || turnedOn.includes(locale))
    : [DEFAULT_LOCALE]

export const LANGUAGES_LOCKED =
  'A language can be turned on once a translation service is connected. Ask whoever runs the platform.'

/** Why the Languages screen refuses a save, or null. Turning languages off is always allowed. */
export const languagesRefusal = ({
  turnedOn,
  engineReady,
}: {
  turnedOn: readonly Locale[]
  engineReady: boolean
}): string | null => (turnedOn.length > 0 && !engineReady ? LANGUAGES_LOCKED : null)

const names = (locales: readonly Locale[]) =>
  locales.map((locale) => ENGLISH_LOCALE_NAMES[locale] ?? locale).join(', ')

/** The activity log's line for a change to the list, in English, or null when nothing changed. */
export const languagesChangeSummary = (
  before: readonly Locale[],
  after: readonly Locale[],
): string | null => {
  const on = ALL_LOCALES.filter((l) => after.includes(l) && !before.includes(l))
  const off = ALL_LOCALES.filter((l) => before.includes(l) && !after.includes(l))
  const parts = [
    ...(on.length > 0 ? [`Turned on ${names(on)}.`] : []),
    ...(off.length > 0 ? [`Turned off ${names(off)}.`] : []),
  ]
  return parts.length > 0 ? parts.join(' ') : null
}
