import { describe, expect, it } from 'vitest'

import { inListOrder, moveInList, savedPostOrder } from '@/lib/list-order'

/**
 * A board's list order (Jason, 2026-12-03): the district arranges a board's posts with Move up /
 * Move down, and a feed set to "list order" shows them that way. The order is kept on the BOARD
 * as post ids; a post it does not name — new, or moved in from another board — goes on top,
 * newest first, so a new post is never buried at the bottom of an arranged board.
 */

const post = (id: string, boardId: string, publishedDate: string | null) => ({
  id,
  boardId,
  publishedDate,
})

describe('inListOrder', () => {
  const a = post('1', 'b', '2026-10-01T00:00:00.000Z')
  const b = post('2', 'b', '2026-11-01T00:00:00.000Z')
  const c = post('3', 'b', '2026-12-01T00:00:00.000Z')

  it('a board never arranged: newest first', () => {
    expect(inListOrder([a, b, c], new Map()).map((p) => p.id)).toEqual(['3', '2', '1'])
  })

  it('an arranged board: its saved order', () => {
    const orders = new Map([['b', ['1', '3', '2']]])
    expect(inListOrder([c, b, a], orders).map((p) => p.id)).toEqual(['1', '3', '2'])
  })

  it('a post the order does not name goes on top, newest first', () => {
    const d = post('4', 'b', '2026-12-02T00:00:00.000Z')
    const e = post('5', 'b', '2026-12-03T00:00:00.000Z')
    const orders = new Map([['b', ['1', '3', '2']]])
    expect(inListOrder([a, b, c, d, e], orders).map((p) => p.id)).toEqual(['5', '4', '1', '3', '2'])
  })

  it('a post moved in from another board is new here, though the old board still names it', () => {
    const moved = post('5', 'b', '2026-01-01T00:00:00.000Z')
    const orders = new Map([
      ['b', ['1', '2']],
      ['old', ['5']],
    ])
    expect(inListOrder([a, b, moved], orders).map((p) => p.id)).toEqual(['5', '1', '2'])
  })

  it('ids the order names but are gone (deleted, moved away) are skipped', () => {
    const orders = new Map([['b', ['9', '2', '8', '1']]])
    expect(inListOrder([a, b], orders).map((p) => p.id)).toEqual(['2', '1'])
  })

  it('no date sorts as oldest; equal dates fall back to the higher id first', () => {
    const undated = post('7', 'b', null)
    const twin = post('10', 'b', b.publishedDate)
    expect(inListOrder([undated, b, twin], new Map()).map((p) => p.id)).toEqual(['10', '2', '7'])
  })

  /**
   * A feed of SEVERAL boards: each board's first, then each board's second, and so on — the
   * boards' own orders are kept, and new posts still lead.
   */
  it('several boards: interleaved by place in their own board, new posts first', () => {
    const x1 = post('11', 'x', '2026-01-01T00:00:00.000Z')
    const x2 = post('12', 'x', '2026-01-02T00:00:00.000Z')
    const y1 = post('21', 'y', '2026-02-01T00:00:00.000Z')
    const y2 = post('22', 'y', '2026-02-02T00:00:00.000Z')
    const fresh = post('30', 'y', '2026-03-01T00:00:00.000Z')
    const orders = new Map([
      ['x', ['11', '12']],
      ['y', ['22', '21']],
    ])
    expect(inListOrder([x1, x2, y1, y2, fresh], orders).map((p) => p.id)).toEqual([
      '30',
      '22',
      '11',
      '21',
      '12',
    ])
  })
})

describe('moveInList', () => {
  const ids = ['1', '2', '3']

  it('up swaps with the one above', () => {
    expect(moveInList(ids, '2', 'up')).toEqual(['2', '1', '3'])
  })

  it('down swaps with the one below', () => {
    expect(moveInList(ids, '2', 'down')).toEqual(['1', '3', '2'])
  })

  it('the first cannot go up, nor the last down: unchanged', () => {
    expect(moveInList(ids, '1', 'up')).toEqual(ids)
    expect(moveInList(ids, '3', 'down')).toEqual(ids)
  })

  it('an id not in the list: null — nothing to move', () => {
    expect(moveInList(ids, '9', 'up')).toBeNull()
  })

  it('never changes the list it was given', () => {
    const before = [...ids]
    moveInList(ids, '2', 'up')
    expect(ids).toEqual(before)
  })
})

describe('savedPostOrder', () => {
  it('post ids as stored; nothing stored, or anything not an id, is dropped', () => {
    expect(savedPostOrder(['3', '1'])).toEqual(['3', '1'])
    expect(savedPostOrder(null)).toEqual([])
    expect(savedPostOrder({ a: 1 })).toEqual([])
    expect(savedPostOrder(['3', 4, null, '1'])).toEqual(['3', '1'])
  })
})
