import { describe, expect, it } from 'vitest'

import { glossaryMatcher, protectTerms, restoreTerms } from '@/lib/translation/glossary'

/**
 * Words kept in English (`08` §9; Jason, 2026-12-08: school and site names and staff names
 * automatically, and the district's own list). Before a string goes to the engine, each kept word
 * becomes a marker the engine leaves alone; afterwards the words go back exactly as they were. A
 * translation that lost or repeated a marker is not trusted.
 */

const terms = glossaryMatcher(['Summerville High School', 'Summerville', 'AVID', 'Jane Smith'])

describe('protectTerms', () => {
  it('swaps each kept word for a numbered marker, in order', () => {
    expect(protectTerms('AVID meets at Summerville High School on Monday.', terms)).toEqual({
      text: '<k1/> meets at <k2/> on Monday.',
      kept: ['AVID', 'Summerville High School'],
    })
  })

  it('prefers the longest term — "Summerville High School" over "Summerville"', () => {
    expect(protectTerms('Summerville High School and Summerville', terms).kept).toEqual([
      'Summerville High School',
      'Summerville',
    ])
  })

  it('only whole words: "AVIDLY" and "Summervilles" are not kept words', () => {
    expect(protectTerms('AVIDLY Summervilles', terms)).toEqual({
      text: 'AVIDLY Summervilles',
      kept: [],
    })
  })

  it('case matters — "avid" is an ordinary word', () => {
    expect(protectTerms('an avid reader', terms).kept).toEqual([])
  })

  it('works inside the formatting tags a paragraph travels with', () => {
    expect(protectTerms('Ask <t1>Jane Smith</t1>.', terms)).toEqual({
      text: 'Ask <t1><k1/></t1>.',
      kept: ['Jane Smith'],
    })
  })

  it('finds a term with characters the tags escape, as the paragraph carries them', () => {
    const escaped = glossaryMatcher(['A&M'])
    expect(protectTerms('Visit A&amp;M today', escaped)).toEqual({
      text: 'Visit <k1/> today',
      kept: ['A&amp;M'],
    })
  })

  it('no glossary: the text as it is', () => {
    expect(protectTerms('Summerville', glossaryMatcher([]))).toEqual({
      text: 'Summerville',
      kept: [],
    })
  })
})

describe('restoreTerms', () => {
  it('puts each kept word back, wherever the translation moved its marker', () => {
    expect(
      restoreTerms('El <k2/> recibe a <k1/> el lunes.', ['AVID', 'Summerville High School']),
    ).toBe('El Summerville High School recibe a AVID el lunes.')
  })

  it.each([
    ['a marker lost', 'El lunes.'],
    ['a marker repeated', '<k1/> y <k1/>'],
    ['a marker invented', '<k1/> <k2/>'],
  ])('null when %s', (_label, translated) => {
    expect(restoreTerms(translated, ['AVID'])).toBeNull()
  })

  it('nothing kept: the translation as it is', () => {
    expect(restoreTerms('Hola', [])).toBe('Hola')
  })
})
