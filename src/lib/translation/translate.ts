import type { Locale } from '@/content/types'
import { DEFAULT_LOCALE } from '@/lib/locales'

import type { TranslationEngine } from './engine'
import { glossaryMatcher, protectTerms, restoreTerms, type GlossaryMatcher } from './glossary'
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
  /** Distinct strings answered by the district's corrections (PR 3). */
  corrected: number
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

const NO_GLOSSARY = glossaryMatcher([])

/** A string as the pipeline handles it: normalized, kept words as markers, and its key. */
const prepare = (text: string, glossary: GlossaryMatcher) => {
  const source = normalizeSource(text)
  const { text: guarded, kept } = protectTerms(source, glossary)
  const key =
    kept.length === 0 ? sourceHash(source) : sourceHash(`${source} \u0000 ${kept.join(' | ')}`)
  // Tags and markers are not words: "<t1>3</t1>" and a lone school name cost nothing.
  const translatable = isTranslatable(guarded.replace(/<\/?[tk]\d+\/?>/g, ''))
  return { source, guarded, kept, key, translatable }
}

/**
 * What a string's translation — and a correction of it — is filed under (Phase 7 PR 3): the
 * fingerprint of its normalized English, with its kept words when it has any. The same key
 * `translateAll` uses, so a correction made from a page's screen is found when that page renders.
 */
export const translationKey = (text: string, glossary: GlossaryMatcher = NO_GLOSSARY): string =>
  prepare(text, glossary).key

/** Corrections, by key and language (`translation-overrides`). Read-only to the pipeline. */
export type CorrectionLookup = Pick<TranslationStore, 'find'>

/** A generous default: a whole new site's text in one run, not a runaway corpus. */
export const DEFAULT_MAX_NEW = 2_000

export const translateAll = async ({
  texts,
  locale,
  store,
  engine,
  maxNew = DEFAULT_MAX_NEW,
  glossary = NO_GLOSSARY,
  corrections,
}: {
  texts: readonly string[]
  locale: Locale
  store: TranslationStore
  /** Null when none is configured: everything not stored stays English. */
  engine: TranslationEngine | null
  maxNew?: number
  /** Words kept in English (`./glossary.ts`, Phase 7 PR 2d). */
  glossary?: GlossaryMatcher
  /** The district's corrections, which win over everything machine-made (PR 3, `08` §3). */
  corrections?: CorrectionLookup
}): Promise<TranslateResult> => {
  const translations = new Map<string, string>()
  const stats: TranslateStats = { corrected: 0, stored: 0, translated: 0, failed: 0, deferred: 0 }

  // Every input answers, in English unless something better is found below.
  for (const text of texts) translations.set(text, text)
  if (locale === DEFAULT_LOCALE) return { translations, stats }

  /**
   * fingerprint -> the normalized English, what the engine is sent (kept words as markers), the
   * kept words, and every input string that normalizes to it. A string with kept words is
   * fingerprinted with them, so a word added to the glossary re-keys — and re-translates — the
   * strings that hold it.
   */
  const wanted = new Map<
    string,
    { source: string; guarded: string; kept: string[]; inputs: string[] }
  >()
  for (const text of texts) {
    const { source, guarded, kept, key: hash, translatable } = prepare(text, glossary)
    if (!translatable) continue
    const entry = wanted.get(hash)
    if (entry) entry.inputs.push(text)
    else wanted.set(hash, { source, guarded, kept, inputs: [text] })
  }
  if (wanted.size === 0) return { translations, stats }

  const answer = (hash: string, translated: string) => {
    for (const input of wanted.get(hash)?.inputs ?? []) translations.set(input, translated)
  }

  /**
   * THE DISTRICT'S CORRECTIONS FIRST (`08` §3): one answers its string outright — no stored
   * translation, no engine. Corrections that cannot be read leave the machine's answers in place.
   */
  if (corrections) {
    const corrected = await corrections.find([...wanted.keys()], locale).catch(() => new Map())
    for (const [hash, text] of corrected) {
      answer(hash, text)
      wanted.delete(hash)
    }
    stats.corrected = corrected.size
    if (wanted.size === 0) return { translations, stats }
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
    const entries = hashes.map((hash) => wanted.get(hash)!)
    const answers = await engine
      .translate(
        entries.map((entry) => entry.guarded),
        locale,
      )
      .catch(() => null)
    if (answers === null || answers.length !== entries.length) {
      stats.failed += hashes.length
      continue
    }
    // Each answer on its own: blank, or a kept word's marker lost, and that one stays English.
    const rows: StoredTranslation[] = []
    hashes.forEach((hash, i) => {
      const entry = entries[i]!
      const answerText = answers[i]
      const restored =
        typeof answerText === 'string' && answerText.trim() !== ''
          ? restoreTerms(answerText, entry.kept)
          : null
      if (restored === null) {
        stats.failed += 1
        return
      }
      rows.push({
        sourceHash: hash,
        locale,
        source: entry.source,
        text: restored,
        engine: engine.id,
      })
    })
    // Not kept, it is asked for again next time; shown either way.
    await store.save(rows).catch(() => undefined)
    for (const row of rows) answer(row.sourceHash, row.text)
    stats.translated += rows.length
  }

  return { translations, stats }
}
