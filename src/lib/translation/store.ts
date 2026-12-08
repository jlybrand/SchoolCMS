import type { Locale } from '@/content/types'

/**
 * Where translations are kept (`08` §4): by fingerprint and language, for every site at once.
 *
 * An interface, so the pipeline (`translateAll`) stays pure and testable. The real one is the
 * `translations` collection (`src/content/translation-store.ts`); `memoryStore` is for tests.
 */
export type StoredTranslation = {
  /** `sourceHash` of the English. */
  sourceHash: string
  locale: Locale
  /** The normalized English — kept so a person can see what was translated, and to backfill. */
  source: string
  text: string
  /** `TranslationEngine.id` that produced it. */
  engine: string
}

export type TranslationStore = {
  /** fingerprint -> translated text, for those of `hashes` held in `locale`. */
  find: (hashes: readonly string[], locale: Locale) => Promise<Map<string, string>>
  /** Keeps new translations. One already held for the same fingerprint and language stays. */
  save: (rows: readonly StoredTranslation[]) => Promise<void>
}

/** A store in memory, for tests. `rows()` shows what was saved, in order. */
export const memoryStore = (): TranslationStore & { rows: () => StoredTranslation[] } => {
  const held = new Map<string, StoredTranslation>()
  const key = (hash: string, locale: Locale) => `${locale}\n${hash}`
  return {
    find: async (hashes, locale) => {
      const found = new Map<string, string>()
      for (const hash of hashes) {
        const row = held.get(key(hash, locale))
        if (row) found.set(hash, row.text)
      }
      return found
    },
    save: async (rows) => {
      for (const row of rows) {
        const k = key(row.sourceHash, row.locale)
        if (!held.has(k)) held.set(k, row)
      }
    },
    rows: () => [...held.values()],
  }
}
