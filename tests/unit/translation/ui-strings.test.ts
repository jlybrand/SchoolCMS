import { describe, expect, it } from 'vitest'

import { fillUi, placeholdersOf, UI_STRINGS, uiStringsFrom } from '@/lib/ui-strings'

/**
 * The site's own words (Phase 7 PR 2b) — "More news", "Search this site", "Close" — kept in one
 * list, translated once per language through the store like page words, and handed to the
 * components. A string with values in it names them as placeholders, "{shown} of {total} people";
 * a translation that loses or invents one is not trusted, and that string stays English.
 */

describe('UI_STRINGS', () => {
  it('every string is plain words, with any values as {placeholders}', () => {
    for (const [key, text] of Object.entries(UI_STRINGS)) {
      expect(text.trim(), key).toBe(text)
      expect(text, key).not.toMatch(/\$\{|<|>/)
    }
  })
})

describe('placeholdersOf', () => {
  it('lists the named values, sorted, once each', () => {
    expect(placeholdersOf('{shown} of {total} people')).toEqual(['shown', 'total'])
    expect(placeholdersOf('{total} {total}')).toEqual(['total'])
    expect(placeholdersOf('Close')).toEqual([])
  })
})

describe('fillUi', () => {
  it('puts the values in', () => {
    expect(fillUi('{shown} of {total} people', { shown: 3, total: 40 })).toBe('3 of 40 people')
  })

  it('leaves a placeholder it was given no value for, rather than inventing one', () => {
    expect(fillUi('Subscribe to {name}', {})).toBe('Subscribe to {name}')
  })
})

describe('uiStringsFrom', () => {
  it('each string in translation, by name', () => {
    const strings = uiStringsFrom((s) => `[es] ${s}`)
    expect(strings.moreNews).toBe('[es] More news')
    expect(strings.peopleShown).toBe('[es] {shown} of {total} people')
  })

  it('English for any string not translated', () => {
    expect(uiStringsFrom((s) => s)).toEqual(UI_STRINGS)
  })

  it('a translation that loses a placeholder keeps the English', () => {
    const strings = uiStringsFrom((s) => (s.includes('{shown}') ? '{total} personas' : s))
    expect(strings.peopleShown).toBe(UI_STRINGS.peopleShown)
  })

  it('a translation that invents or renames a placeholder keeps the English', () => {
    const strings = uiStringsFrom((s) =>
      s === UI_STRINGS.subscribeTo ? 'Suscribirse a {nombre}' : s,
    )
    expect(strings.subscribeTo).toBe(UI_STRINGS.subscribeTo)
  })

  it('a placeholder moved within the sentence is fine — word order is the language’s', () => {
    const strings = uiStringsFrom((s) =>
      s === UI_STRINGS.peopleShown ? 'de {total} personas, {shown}' : s,
    )
    expect(strings.peopleShown).toBe('de {total} personas, {shown}')
  })
})
