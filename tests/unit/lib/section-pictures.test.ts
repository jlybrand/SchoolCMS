import type { Block } from 'payload'
import { describe, expect, it } from 'vitest'

import { blockLibrary } from '@/collections/blocks'

/** Every section has a picture of its own in "Add Section" (Jason, 2026-12-16), on a page and in a column. */
const pictureOf = (block: Block): string | undefined => {
  const thumbnail = block.admin?.images?.thumbnail
  return typeof thumbnail === 'string' ? thumbnail : thumbnail?.url
}
type Nested = { name?: string; fields?: Nested[]; blocks?: Block[] }
const inColumns = blockLibrary.flatMap((block) =>
  (block.fields as Nested[])
    .filter(({ name }) => name === 'columns')
    .flatMap(({ fields }) => fields ?? [])
    .flatMap(({ blocks }) => blocks ?? []),
)

describe('the sections’ pictures', () => {
  it('every section has one, on the page and in a column', () => {
    expect(inColumns.length).toBeGreaterThan(0)
    expect(
      [...blockLibrary, ...inColumns].filter((b) => !pictureOf(b)).map(({ slug }) => slug),
    ).toEqual([])
  })

  it('no two are the same', () => {
    expect(new Set(blockLibrary.map(pictureOf)).size).toBe(blockLibrary.length)
  })

  it('each is a drawing a browser can read, with no part missing', () => {
    for (const block of blockLibrary) {
      const svg = decodeURIComponent(pictureOf(block)!.replace('data:image/svg+xml,', ''))
      expect(svg, block.slug).toMatch(/^<svg .*<\/svg>$/)
      expect(svg, block.slug).not.toMatch(/undefined|NaN/)
    }
  })
})
