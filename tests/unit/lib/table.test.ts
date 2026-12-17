import { describe, expect, it } from 'vitest'

import {
  TABLE_LIMITS,
  emptyGrid,
  gridProblems,
  readGrid,
  resizeGrid,
  type TableGrid,
} from '@/lib/table'

/** The Table section's cells (Jason, 2026-12-17): a grid of words, each with an optional link. */
const cell = (text: string, href = '') => ({ text, href })
const BELLS: TableGrid = [
  [cell('Period'), cell('Starts'), cell('Ends')],
  [cell('First'), cell('7:45'), cell('8:40')],
  [cell('Lunch', '/lunch'), cell('11:30'), cell('12:00')],
]

describe('emptyGrid', () => {
  it('rows by columns of empty cells', () => {
    expect(emptyGrid(2, 3)).toEqual([
      [cell(''), cell(''), cell('')],
      [cell(''), cell(''), cell('')],
    ])
  })
})

describe('readGrid', () => {
  it('keeps a stored grid as it is', () => {
    expect(readGrid({ cells: BELLS })).toEqual(BELLS)
  })

  it('makes any stored value a rectangle of cells, every one with text and a link', () => {
    expect(readGrid({ cells: [[{ text: 'A' }], [cell('B'), { text: 7, href: null }]] })).toEqual([
      [cell('A'), cell('')],
      [cell('B'), cell('')],
    ])
    for (const nothing of [null, undefined, 'x', { cells: 'x' }, { cells: [] }]) {
      expect(readGrid(nothing)).toEqual([])
    }
  })
})

describe('resizeGrid', () => {
  it('grows with empty cells', () => {
    const { grid } = resizeGrid(BELLS, 4, 4) as { grid: TableGrid }
    expect(grid).toHaveLength(4)
    expect(grid.every((row) => row.length === 4)).toBe(true)
    expect(grid[2]![0]).toEqual(cell('Lunch', '/lunch'))
    expect(grid[3]).toEqual([cell(''), cell(''), cell(''), cell('')])
  })

  it('shrinks over empty rows and columns', () => {
    const grown = (resizeGrid(BELLS, 5, 4) as { grid: TableGrid }).grid
    expect(resizeGrid(grown, 3, 3)).toEqual({ grid: BELLS })
  })

  it('never drops words: it says which rows or columns to empty first', () => {
    expect(resizeGrid(BELLS, 2, 3)).toEqual({
      blocked: 'Row 3 has words in it. Empty it first, then make the table smaller.',
    })
    expect(resizeGrid(BELLS, 3, 1)).toEqual({
      blocked: 'Columns 2–3 have words in them. Empty them first, then make the table smaller.',
    })
    // A link alone counts as something in it.
    expect(resizeGrid([[cell(''), cell('', '/x')]], 1, 1)).toHaveProperty('blocked')
  })

  it('holds to the limits', () => {
    const { grid } = resizeGrid(BELLS, 999, 999) as { grid: TableGrid }
    expect(grid).toHaveLength(TABLE_LIMITS.rows)
    expect(grid[0]).toHaveLength(TABLE_LIMITS.columns)
    // Never smaller than one cell.
    const one = [
      [cell('Period'), cell('')],
      [cell(''), cell('')],
    ]
    expect((resizeGrid(one, 0, 0) as { grid: TableGrid }).grid).toEqual([[cell('Period')]])
  })
})

describe('gridProblems', () => {
  it('none for a table with words and good links', () => {
    expect(gridProblems({ cells: BELLS })).toBeNull()
  })

  it('a table needs some words', () => {
    expect(gridProblems({ cells: emptyGrid(2, 2) })).toBe('Type something in the table.')
    expect(gridProblems(undefined)).toBe('Type something in the table.')
  })

  it('names the cell whose link cannot be used', () => {
    const bad = BELLS.map((row) => row.map((c) => ({ ...c })))
    bad[1]![2] = cell('8:40', 'javascript:alert(1)')
    expect(gridProblems({ cells: bad })).toMatch(/^Row 2, column 3: /)
  })
})

describe('the Table section on a page', async () => {
  const { toPageBlocks } = await import('@/content/blocks')
  const { schoolPalette, checkSchoolLayout } = await import('@/access/school-layout')
  const { mapPageBlocks } = await import('@/lib/translation/tree')
  const { diffLayout } = await import('@/admin/Approvals/page-diff')
  const row = (over: Record<string, unknown> = {}) => ({
    id: 't',
    blockType: 'table',
    heading: 'Bell schedule',
    caption: 'Monday to Friday',
    headerRow: true,
    headerColumn: true,
    style: 'striped',
    table: { cells: BELLS },
    ...over,
  })

  it('reaches the page with its headers, style and safe links', () => {
    expect(toPageBlocks([row()])).toEqual([
      {
        kind: 'table',
        id: 't',
        heading: 'Bell schedule',
        caption: 'Monday to Friday',
        headerRow: true,
        headerColumn: true,
        style: 'striped',
        rows: BELLS.map((r) =>
          r.map((c) => ({ text: c.text, href: c.href === '' ? null : c.href })),
        ),
      },
    ])
  })

  it('an unsafe link costs the cell its link, not the cell; an empty table is dropped', () => {
    const bad = BELLS.map((r) => r.map((c) => ({ ...c })))
    bad[2]![0] = cell('Lunch', 'javascript:alert(1)')
    const [block] = toPageBlocks([row({ table: { cells: bad } })]) as { rows: unknown[][] }[]
    expect(block!.rows[2]![0]).toEqual({ text: 'Lunch', href: null })
    expect(toPageBlocks([row({ table: { cells: emptyGrid(2, 2) } })])).toEqual([])
    // Unknown style: plain. Headers off unless chosen.
    expect(toPageBlocks([row({ style: 'neon', headerRow: undefined })])[0]).toMatchObject({
      style: 'plain',
      headerRow: false,
    })
  })

  it('standard width unless chosen; contained or full width when chosen (Jason, 2026-12-17)', () => {
    expect(toPageBlocks([row()])[0]).not.toHaveProperty('width')
    expect(toPageBlocks([row({ width: 'contained' })])[0]).toMatchObject({ width: 'contained' })
    expect(toPageBlocks([row({ width: 'full' })])[0]).toMatchObject({ width: 'full' })
  })

  it('a school may add one (Jason, 2026-12-17)', () => {
    expect(schoolPalette([])).toContain('table')
    expect(checkSchoolLayout([], [row()]).ok).toBe(true)
  })

  it('every cell, the heading and the caption are translated; links are not', () => {
    const [block] = toPageBlocks([row()])
    // A table needs nothing loaded at render: the stored block is the rendered one.
    const [translated] = mapPageBlocks([block as never], (t) => t.toUpperCase()) as {
      heading: string
      caption: string
      rows: { text: string; href: string | null }[][]
    }[]
    expect(translated!.heading).toBe('BELL SCHEDULE')
    expect(translated!.caption).toBe('MONDAY TO FRIDAY')
    expect(translated!.rows[2]![0]).toEqual({ text: 'LUNCH', href: '/lunch' })
  })

  it('the approval view says what changed in it', () => {
    const changed = BELLS.map((r) => r.map((c) => ({ ...c })))
    changed[1]![2] = cell('8:45')
    expect(JSON.stringify(diffLayout([row()], [row({ table: { cells: changed } })]))).toContain(
      'Table',
    )
  })
})
