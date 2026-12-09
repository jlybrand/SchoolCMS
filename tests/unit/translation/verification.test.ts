import { describe, expect, it } from 'vitest'

import { contentKey, isHeld } from '@/lib/translation/verification'

/**
 * The review hold (`08` §8.1, Phase 7 PR 4; Jason, 2026-12-09): a page or post flagged "Requires
 * Translation Review" is held in English in each Tier 1 language until a person marks that
 * language checked — and a check holds only for the sentences that were checked: change the
 * English and the hold comes back.
 */

describe('contentKey — what a check covers', () => {
  it('the same sentences give the same key, in any order', () => {
    expect(contentKey(['b', 'a', 'c'])).toBe(contentKey(['c', 'b', 'a']))
  })

  it('a sentence changed, added or removed gives another key', () => {
    const base = contentKey(['a', 'b'])
    expect(contentKey(['a', 'B'])).not.toBe(base)
    expect(contentKey(['a', 'b', 'c'])).not.toBe(base)
    expect(contentKey(['a'])).not.toBe(base)
  })

  it('a repeated sentence is the same content', () => {
    expect(contentKey(['a', 'a', 'b'])).toBe(contentKey(['a', 'b']))
  })
})

describe('isHeld', () => {
  const current = contentKey(['a', 'b'])

  it('flagged, a Tier 1 language, never checked: held', () => {
    expect(isHeld({ flagged: true, locale: 'es', checked: null, current })).toBe(true)
  })

  it('checked for exactly this content: not held', () => {
    expect(isHeld({ flagged: true, locale: 'es', checked: current, current })).toBe(false)
  })

  it('checked, then the English changed: held again', () => {
    expect(isHeld({ flagged: true, locale: 'es', checked: contentKey(['a']), current })).toBe(true)
  })

  it('not flagged: never held', () => {
    expect(isHeld({ flagged: false, locale: 'es', checked: null, current })).toBe(false)
  })

  it('English is never held', () => {
    expect(isHeld({ flagged: true, locale: 'en', checked: null, current })).toBe(false)
  })

  it('a language outside Tier 1 is machine-only and labelled so — not held (`08` §2)', () => {
    expect(isHeld({ flagged: true, locale: 'vi', checked: null, current })).toBe(false)
  })
})
