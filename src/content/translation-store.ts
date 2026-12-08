import type { Payload } from 'payload'

import type { StoredTranslation, TranslationStore } from '@/lib/translation/store'
import type { CorrectionLookup } from '@/lib/translation/translate'

/**
 * The `translations` collection as a `TranslationStore` (`src/lib/translation/store.ts`).
 *
 * Behind the content boundary like every other read: the renderer will ask for translated text
 * through the content layer (Phase 7 PR 2), never this collection. Read and written as the
 * platform — the collection's access refuses every API write (`src/collections/Translations.ts`).
 */

/** Fingerprints per `in` query, to keep each statement a sensible size. */
const CHUNK = 500

/** key -> text, for those of `hashes` held in `locale`, from a collection keyed that way. */
const findIn =
  (payload: Payload, collection: 'translations' | 'translation-overrides') =>
  async (hashes: readonly string[], locale: string) => {
    const found = new Map<string, string>()
    const distinct = [...new Set(hashes)]
    for (let start = 0; start < distinct.length; start += CHUNK) {
      const { docs } = await payload.find({
        collection,
        where: {
          and: [
            { sourceHash: { in: distinct.slice(start, start + CHUNK) } },
            { locale: { equals: locale } },
          ],
        },
        pagination: false,
        depth: 0,
        overrideAccess: true,
        select: { sourceHash: true, text: true },
      })
      for (const doc of docs) found.set(String(doc.sourceHash), String(doc.text))
    }
    return found
  }

/** The district's corrections (`translation-overrides`, PR 3), read as the platform. */
export const payloadCorrections = (payload: Payload): CorrectionLookup => ({
  find: findIn(payload, 'translation-overrides'),
})

export const payloadTranslationStore = (payload: Payload): TranslationStore => {
  const find = findIn(payload, 'translations')

  return {
    find,
    /**
     * New rows only: one already held stays (the first translation wins, so a page never shows two
     * wordings of one string). Two requests racing to save the same string is expected — the
     * unique index refuses the second, and that is not an error.
     */
    save: async (rows: readonly StoredTranslation[]) => {
      const byLocale = new Map<string, StoredTranslation[]>()
      for (const row of rows) byLocale.set(row.locale, [...(byLocale.get(row.locale) ?? []), row])

      for (const [locale, group] of byLocale) {
        const held = await find(
          group.map((row) => row.sourceHash),
          locale,
        )
        for (const row of group) {
          if (held.has(row.sourceHash)) continue
          try {
            await payload.create({ collection: 'translations', data: row, overrideAccess: true })
            held.set(row.sourceHash, row.text)
          } catch (error) {
            // Saved meanwhile by another request: fine. Anything else is a real failure.
            const now = await find([row.sourceHash], locale)
            if (!now.has(row.sourceHash)) throw error
            held.set(row.sourceHash, now.get(row.sourceHash)!)
          }
        }
      }
    },
  }
}
