import { describe, expect, it } from 'vitest'

import {
  languagesChangeSummary,
  languagesRefusal,
  LANGUAGES_LOCKED,
  servedLocales,
  turnedOnFrom,
} from '@/lib/languages'

/**
 * TURNING LANGUAGES ON (Phase 7 PR 6; Jason, 2026-12-09, option A): ONE district-wide list, on the
 * district's "Languages" screen, for every site. Locked until a real translation engine is
 * connected — and with no engine every site is English, whatever the list says, so a translated
 * label never sits on English words.
 */

describe('turnedOnFrom — the Languages record', () => {
  it('the Tier 1 languages ticked, in the platform order', () => {
    expect(turnedOnFrom({ ar: true, es: true, zhHans: true, ko: false })).toEqual([
      'es',
      'zh-Hans',
      'ar',
    ])
  })

  it('nothing ticked, no record, or anything but true: none', () => {
    expect(turnedOnFrom({})).toEqual([])
    expect(turnedOnFrom(null)).toEqual([])
    expect(turnedOnFrom({ es: 'yes', pt: 1 })).toEqual([])
  })

  it('never English (always served) nor a language the platform does not have', () => {
    expect(turnedOnFrom({ en: true, de: true })).toEqual([])
  })
})

describe('servedLocales — what every site serves', () => {
  it('English first, then the languages turned on, when an engine is connected', () => {
    expect(servedLocales({ turnedOn: ['ar', 'es'], engineReady: true })).toEqual(['en', 'es', 'ar'])
  })

  it('English only with none turned on', () => {
    expect(servedLocales({ turnedOn: [], engineReady: true })).toEqual(['en'])
  })

  it('English only with no engine, whatever is turned on', () => {
    expect(servedLocales({ turnedOn: ['es', 'ar'], engineReady: false })).toEqual(['en'])
  })
})

describe('languagesRefusal — the lock', () => {
  it('refuses turning any language on with no engine', () => {
    expect(languagesRefusal({ turnedOn: ['es'], engineReady: false })).toBe(LANGUAGES_LOCKED)
  })

  it('turning them all off is always allowed', () => {
    expect(languagesRefusal({ turnedOn: [], engineReady: false })).toBeNull()
  })

  it('allows it with an engine', () => {
    expect(languagesRefusal({ turnedOn: ['es', 'ar'], engineReady: true })).toBeNull()
  })

  it('says what to do, in plain words', () => {
    expect(LANGUAGES_LOCKED).toMatch(/translation service/)
  })
})

describe('languagesChangeSummary — the activity log line', () => {
  it('names what was turned on and off, in English', () => {
    expect(languagesChangeSummary(['es', 'ko'], ['es', 'ar', 'pt'])).toBe(
      'Turned on Portuguese, Arabic. Turned off Korean.',
    )
  })

  it('only on, only off', () => {
    expect(languagesChangeSummary([], ['es'])).toBe('Turned on Spanish.')
    expect(languagesChangeSummary(['es'], [])).toBe('Turned off Spanish.')
  })

  it('no change: nothing to record', () => {
    expect(languagesChangeSummary(['es'], ['es'])).toBeNull()
  })
})
