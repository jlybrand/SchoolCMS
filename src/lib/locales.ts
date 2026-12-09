import type { Locale } from '@/content/types'

/**
 * Locale routing (`08` §2, §5, §6).
 *
 * Scaffolded in Phase 2 with no translation behind it. The routing shape, `lang`/`dir`
 * plumbing and `hreflang` emission are structural — cheap now, expensive to retrofit across
 * a finished component library (`08` §12). The pipeline that fills these pages with
 * translated strings lands in Phase 7 and plugs in behind this without re-plumbing.
 */

/** The source locale. The only language anyone authors (`08` §2). */
export const DEFAULT_LOCALE: Locale = 'en'

/**
 * Tier 1 (`08` §2) — the languages the district takes responsibility for: correctable on the
 * Translations screen, held for review where flagged, font stack and layout tested on every
 * template. Each starts OFF; the district turns it on on the Languages screen (Phase 7 PR 6).
 *
 * Ten since 2026-12-09 (Jason): the design's five, and French, Italian, Russian, Tagalog and
 * Japanese — the languages DD2 already translates for — as Tier 1 rather than Tier 2. No Tier 2
 * language is offered for now. Tagalog is `tl`; an engine's own code for it (Azure: `fil`) is
 * mapped in its client.
 */
export const TIER_1_LOCALES: readonly Locale[] = [
  'es',
  'zh-Hans',
  'ko',
  'pt',
  'ar',
  // The languages DD2 already translates for, made Tier 1 rather than Tier 2 (Jason, 2026-12-09).
  'fr',
  'it',
  'ru',
  'tl',
  'ja',
] as const

/** Right-to-left scripts. Drives `dir` on `<html>` — release-blocking (`08` §6). */
export const RTL_LOCALES: readonly Locale[] = ['ar'] as const

export const ALL_LOCALES: readonly Locale[] = [DEFAULT_LOCALE, ...TIER_1_LOCALES] as const

/** Endonyms — each language named as its own speakers write it (`08` §6). */
export const LOCALE_NAMES: Readonly<Record<string, string>> = {
  en: 'English',
  es: 'Español',
  'zh-Hans': '简体中文',
  ko: '한국어',
  pt: 'Português',
  ar: 'العربية',
  fr: 'Français',
  it: 'Italiano',
  ru: 'Русский',
  tl: 'Tagalog',
  ja: '日本語',
}

/**
 * Each language's name in English, for the admin (Phase 7 PR 6): the district reads its screens in
 * English, and an admin label cannot carry a `lang` of its own (`08` §6 keeps endonyms for the
 * public switcher).
 */
export const ENGLISH_LOCALE_NAMES: Readonly<Record<string, string>> = {
  en: 'English',
  es: 'Spanish',
  'zh-Hans': 'Chinese (Simplified)',
  ko: 'Korean',
  pt: 'Portuguese',
  ar: 'Arabic',
  fr: 'French',
  it: 'Italian',
  ru: 'Russian',
  tl: 'Tagalog',
  ja: 'Japanese',
}

/**
 * The name a locale is stored under in `settings.enabledLocales`. A field name cannot carry
 * a hyphen, so the script subtag is camel-cased — `zh-Hans` -> `zhHans` — in storage and
 * nowhere else: URLs, `lang` and `hreflang` keep the BCP 47 tag.
 */
export const localeFieldName = (locale: Locale): string =>
  locale.replace(/-([A-Za-z])/g, (_, first: string) => first.toUpperCase())

/**
 * `settings.enabledLocales` -> the locales a tenant is served in (`03` §5, `08` §2).
 *
 * The stored shape is one yes/no per platform locale (see src/collections/Settings.ts for why
 * it is checkboxes). English is always first and always present: it is the source, and the
 * unprefixed URL. The rest come back in the platform's order, so `hreflang` and the language
 * switcher are stable.
 *
 * ONLY AN EXPLICIT `false` TURNS A LANGUAGE OFF. No row, no answer, a malformed answer, and a
 * row saved before the platform gained a locale all serve it — when this is wrong it should
 * be wrong towards MORE languages, because silently dropping one is the language-access
 * failure (`08` §10) and serving an extra one is not.
 *
 * It iterates `ALL_LOCALES`, so a stored key outside it is never served. Tier 2 locales
 * arrive with the translation pipeline (Phase 7); until then one would route to a page with
 * no translation behind it.
 */
export const toEnabledLocales = (value: unknown): Locale[] => {
  const answers: Record<string, unknown> =
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {}

  return ALL_LOCALES.filter(
    (locale) => locale === DEFAULT_LOCALE || answers[localeFieldName(locale)] !== false,
  )
}

export const isRtlLocale = (locale: string): boolean => RTL_LOCALES.includes(locale)

/** `dir` for `<html>`. Total — an unknown locale degrades to `ltr`, never throws. */
export const dirFor = (locale: string): 'ltr' | 'rtl' => (isRtlLocale(locale) ? 'rtl' : 'ltr')

/**
 * Splits a locale prefix off a pathname.
 *
 * English is served UNPREFIXED. `/en/...` is deliberately not a route: two URLs for one
 * page would mean two cached artifacts, split cache-hit ratio, and a duplicate-content
 * signal — for no benefit.
 *
 * Matching is exact and case-sensitive on the script subtag (`zh-Hans`, not `zh-hans`), so
 * routing agrees with the `hreflang` values and the BCP 47 tags emitted elsewhere.
 */
export const localeFromPathname = (
  pathname: string,
  enabled: readonly Locale[] = ALL_LOCALES,
): { locale: Locale; rest: string } => {
  const candidates = enabled.filter((locale) => locale !== DEFAULT_LOCALE)
  const segments = pathname.split('/')
  const first = segments[1] ?? ''

  if (first !== '' && candidates.includes(first)) {
    const rest = `/${segments.slice(2).join('/')}`
    return { locale: first, rest: rest === '//' ? '/' : rest }
  }

  return { locale: DEFAULT_LOCALE, rest: pathname }
}

/**
 * Builds the URL for a path in a locale — the inverse of `localeFromPathname`.
 *
 * Used for the language switcher and `hreflang`. A cookie may remember the visitor's choice
 * and influence LINK GENERATION, but never the response body: one URL, one cached artifact
 * (`08` §5).
 */
export const localizedPath = (path: string, locale: Locale): string => {
  if (locale === DEFAULT_LOCALE) return path
  const normalized = path === '/' ? '' : path
  return `/${locale}${normalized}`
}
