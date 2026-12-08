import type { Locale } from '@/content/types'
import { DEFAULT_LOCALE } from '@/lib/locales'

import type { TranslationEngine } from './engine'
import { isTranslatable, normalizeSource, sourceHash } from './source'
import type { StoredTranslation, TranslationStore } from './store'

/**
 * RESOLVING TRANSLATIONS (`08` §3–§4, §11): English strings in, the same strings in `locale` out.
 *
 *   1. English, or nothing to translate (no letters): as given, at no cost.
 *   2. Each distinct string once — "Menu" twice on a page is one lookup.
 *   3. The store first, by fingerprint and language.
 *   4. The engine only for what the store does not hold, in batches it takes; what it gives back
 *      is stored, so the next visitor gets it from the store.
 *
 * NEVER A PUBLIC OUTAGE (`08` §11): an engine that throws, answers with the wrong number of
 * strings, or answers blank leaves those strings in English — not stored, so they are tried again
 * next time. No engine at all is the same. A store that cannot be read leaves everything English
 * without asking the engine; one that cannot save still shows what was translated. And at most `maxNew` new strings are sent in one run
 * (a bulk import or an accidental re-key must not run up the bill); the rest wait for the next.
 *
 * Still to come in later Phase 7 PRs, ahead of the store in `08` §3's order: a human-verified
 * Payload value for flagged pages, and the district's corrections (`translation_overrides`).
 * PURE apart from the store and engine it is handed.
 */

export type TranslateStats = {
  /** Distinct strings answered from the store. */
  stored: number
  /** Distinct strings the engine translated this time. */
  translated: number
  /** Distinct strings the engine could not give back — shown in English. */
  failed: number
  /** Distinct strings over `maxNew`, left in English until a later run. */
  deferred: number
}

export type TranslateResult = {
  /** Each input string, exactly as given, to what to show in its place. */
  translations: Map<string, string>
  stats: TranslateStats
}

/** A generous default: a whole new site's text in one run, not a runaway corpus. */
export const DEFAULT_MAX_NEW = 2_000

export const translateAll = async ({
  texts,
  locale,
  store,
  engine,
  maxNew = DEFAULT_MAX_NEW,
}: {
  texts: readonly string[]
  locale: Locale
  store: TranslationStore
  /** Null when none is configured: everything not stored stays English. */
  engine: TranslationEngine | null
  maxNew?: number
}): Promise<TranslateResult> => {
  const translations = new Map<string, string>()
  const stats: TranslateStats = { stored: 0, translated: 0, failed: 0, deferred: 0 }

  // Every input answers, in English unless something better is found below.
  for (const text of texts) translations.set(text, text)
  if (locale === DEFAULT_LOCALE) return { translations, stats }

  /** fingerprint -> the normalized English and every input string that normalizes to it. */
  const wanted = new Map<string, { source: string; inputs: string[] }>()
  for (const text of texts) {
    const source = normalizeSource(text)
    if (!isTranslatable(source)) continue
    const hash = sourceHash(source)
    const entry = wanted.get(hash)
    if (entry) entry.inputs.push(text)
    else wanted.set(hash, { source, inputs: [text] })
  }
  if (wanted.size === 0) return { translations, stats }

  const answer = (hash: string, translated: string) => {
    for (const input of wanted.get(hash)?.inputs ?? []) translations.set(input, translated)
  }

  /**
   * A store that cannot be read: English throughout, and the engine is NOT asked for everything —
   * a database outage must not become a translation bill.
   */
  const held = await store.find([...wanted.keys()], locale).catch(() => null)
  if (held === null) {
    stats.failed = wanted.size
    return { translations, stats }
  }
  for (const [hash, translated] of held) answer(hash, translated)
  stats.stored = held.size

  const missing = [...wanted.keys()].filter((hash) => !held.has(hash))
  const toSend = engine ? missing.slice(0, Math.max(0, maxNew)) : []
  stats.deferred = engine ? missing.length - toSend.length : 0
  if (!engine) {
    stats.failed = missing.length
    return { translations, stats }
  }

  const batch = Math.max(1, engine.maxBatch)
  for (let start = 0; start < toSend.length; start += batch) {
    const hashes = toSend.slice(start, start + batch)
    const sources = hashes.map((hash) => wanted.get(hash)!.source)
    const answers = await engine.translate(sources, locale).catch(() => null)
    const usable =
      answers !== null &&
      answers.length === sources.length &&
      answers.every((a) => typeof a === 'string' && a.trim() !== '')
    if (!usable) {
      stats.failed += hashes.length
      continue
    }
    const rows: StoredTranslation[] = hashes.map((hash, i) => ({
      sourceHash: hash,
      locale,
      source: sources[i]!,
      text: answers[i]!,
      engine: engine.id,
    }))
    // Not kept, it is asked for again next time; shown either way.
    await store.save(rows).catch(() => undefined)
    for (const row of rows) answer(row.sourceHash, row.text)
    stats.translated += rows.length
  }

  return { translations, stats }
}
