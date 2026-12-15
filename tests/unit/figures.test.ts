import { describe, expect, it } from 'vitest'

import { toFigures } from '@/content/figures'

/**
 * A site's figures (Jason, 2026-12-15) — "by the numbers" — from Site settings. Handed `unknown`
 * and never throws, as `toSiteSettings`: a malformed row costs that figure, never the band.
 */
describe('toFigures', () => {
  it('each figure in order, as typed, with its icon', () => {
    expect(
      toFigures({
        figures: [
          { id: 'a', value: ' 26,000 ', label: ' students ', icon: 'people' },
          { id: 'b', value: '$41 million', label: 'in scholarships, Class of 2026', icon: 'none' },
        ],
      }),
    ).toEqual([
      { id: 'a', value: '26,000', label: 'students', icon: 'people' },
      { id: 'b', value: '$41 million', label: 'in scholarships, Class of 2026', icon: null },
    ])
  })

  it('an icon it does not know is none; a figure without its number or its words is dropped', () => {
    expect(
      toFigures({
        figures: [
          { id: 'a', value: '27', label: 'schools', icon: 'rocket' },
          { id: 'b', value: '', label: 'volunteers' },
          { id: 'c', value: '12' },
          null,
        ],
      }),
    ).toEqual([{ id: 'a', value: '27', label: 'schools', icon: null }])
  })

  it('no row, or no figures: none', () => {
    for (const doc of [null, undefined, 'x', {}, { figures: 4 }]) expect(toFigures(doc)).toEqual([])
  })
})
