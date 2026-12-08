import { createHash } from 'node:crypto'

/**
 * THE SOURCE SIDE of the translation pipeline (`08` §4, Phase 7).
 *
 * A piece of English text is normalized, then fingerprinted; a translation is stored and found by
 * that fingerprint and a language. Change the English and its fingerprint changes, so the old
 * translation is simply never looked up again — nothing to purge, nothing to go stale. Translations
 * are not per site: "Upcoming events" on all 28 sites is one string, translated once per language.
 *
 * PURE apart from the hash function. Server-only (`node:crypto`).
 */

/**
 * Bumped when normalizing changes, so every fingerprint changes with it and nothing normalized the
 * old way is found by the new — re-keying the store instead of misreading it.
 */
const FINGERPRINT_VERSION = 'dd2-translation-v1'

/**
 * One string, however it was typed: Unicode composed (NFC), every run of whitespace — line breaks,
 * tabs, non-breaking spaces — one space, trimmed. Case and punctuation are kept; they carry
 * meaning ("Closed Monday!" is not "closed monday").
 */
export const normalizeSource = (text: string): string =>
  text.normalize('NFC').replace(/\s+/gu, ' ').trim()

/**
 * Whether there is anything to translate: at least one letter, in any script. A phone number, a
 * year, a score or a dash is shown as it is — and costs nothing.
 */
export const isTranslatable = (text: string): boolean => /\p{L}/u.test(text)

/** The fingerprint a translation is stored and found under: SHA-256 hex of the normalized text. */
export const sourceHash = (text: string): string =>
  createHash('sha256')
    .update(`${FINGERPRINT_VERSION}\n${normalizeSource(text)}`)
    .digest('hex')
