import { createHash } from 'node:crypto'

import { TIER_1_LOCALES } from '@/lib/locales'

/**
 * THE REVIEW HOLD (`08` §8.1, Phase 7 PR 4; Jason, 2026-12-09). A page or post flagged "Requires
 * Translation Review" — enrollment, discipline, special education, Title IX, health, transport — is
 * shown in English in each Tier 1 language until a person marks that language checked on its
 * Translations screen. A check covers exactly the sentences that were checked (`contentKey`):
 * change the English and the hold comes back, because what was checked is no longer what is shown.
 *
 * Tier 2 languages are machine-only and say so (`08` §2); they are not held.
 *
 * PURE apart from the hash function. Server-only.
 */

/** A fingerprint of a set of sentence keys (`translationKey`), order and repeats ignored. */
export const contentKey = (keys: readonly string[]): string =>
  createHash('sha256')
    .update([...new Set(keys)].sort().join('\n'))
    .digest('hex')

export const isHeld = ({
  flagged,
  locale,
  checked,
  current,
}: {
  flagged: boolean
  locale: string
  /** The content key a person checked for this language, or null if never. */
  checked: string | null
  /** The content key of what would be shown now. */
  current: string
}): boolean => flagged && TIER_1_LOCALES.includes(locale) && checked !== current
