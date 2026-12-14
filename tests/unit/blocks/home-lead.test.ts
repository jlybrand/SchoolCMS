import { describe, expect, it } from 'vitest'

import { homeTilesOf, leadOf } from '@/blocks/HomeLead'
import type { ResolvedPageBlock } from '@/content/types'

/**
 * The top of a home page (Jason, 2026-12-14; Bold Plus): a home page that OPENS with a hero shows
 * it edge to edge under the header, with quick tiles that come straight after it overlapping it.
 * The page decides — never the editor.
 */

const image = { src: '/h.jpg', srcSet: '', width: 1, height: 1, alt: 'Students' }
const hero = {
  kind: 'hero',
  id: 'h',
  images: [image],
  heading: null,
  subheading: null,
  href: null,
  linkLabel: null,
  newTab: false,
} as const satisfies ResolvedPageBlock
const tiles = {
  kind: 'quickTiles',
  id: 't',
  heading: null,
  tiles: [{ label: 'Lunch menu', href: '/lunch', icon: 'lunch', newTab: false }],
} as const satisfies ResolvedPageBlock
const divider = { kind: 'divider', id: 'd' } as const satisfies ResolvedPageBlock

describe('leadOf', () => {
  it('a home page opening with a hero, then tiles: both lead, the rest follows', () => {
    expect(leadOf(true, [hero, tiles, divider])).toEqual({
      lead: { hero, tiles },
      rest: [divider],
    })
  })

  it('a hero alone leads; tiles later on the page stay where they are', () => {
    expect(leadOf(true, [hero, divider, tiles])).toEqual({
      lead: { hero, tiles: null },
      rest: [divider, tiles],
    })
  })

  it('no lead when the page is not the home page, or does not open with a hero', () => {
    expect(leadOf(false, [hero, tiles])).toBeNull()
    expect(leadOf(true, [divider, hero])).toBeNull()
    expect(leadOf(true, [tiles])).toBeNull()
    expect(leadOf(true, [])).toBeNull()
  })
})

/**
 * The home page's Quick tiles in the phone menu, on every page (Jason, 2026-12-14): its FIRST
 * Quick tiles section, wherever it sits on the page; on phones that section leaves the page.
 */
describe('homeTilesOf', () => {
  it('the first Quick tiles section of the page, wherever it is', () => {
    const later = { ...tiles, id: 't2' }
    expect(homeTilesOf([hero, divider, tiles, later])).toBe(tiles)
    expect(homeTilesOf([tiles])).toBe(tiles)
  })

  it('none on the page: none in the menu', () => {
    expect(homeTilesOf([hero, divider])).toBeNull()
    expect(homeTilesOf([])).toBeNull()
  })
})
