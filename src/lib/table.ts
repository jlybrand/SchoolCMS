import { toSafeHref } from './href'

/**
 * THE TABLE SECTION'S CELLS (Jason, 2026-12-17): bell schedules, supply lists and lunch times as a real table, not a
 * picture of one. A grid of words, each cell with an optional link (a path on the site or a web address).
 * Stored as one value, `{ cells }`, edited as a grid (`TableGridField`). PURE.
 */
export type TableCell = { text: string; href: string }
export type TableGrid = TableCell[][]

/** Past these a table is a spreadsheet: link the file instead. */
export const TABLE_LIMITS = { rows: 50, columns: 8 } as const

export const TABLE_STYLES = [
  { value: 'plain', label: 'Plain' },
  { value: 'striped', label: 'Striped rows' },
  { value: 'lined', label: 'Lined' },
] as const

export type TableStyle = (typeof TABLE_STYLES)[number]['value']

const blank = (): TableCell => ({ text: '', href: '' })

export const emptyGrid = (rows: number, columns: number): TableGrid =>
  Array.from({ length: rows }, () => Array.from({ length: columns }, blank))

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const words = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Whatever is stored, as a rectangle of cells; an empty grid for nothing usable. */
export const readGrid = (value: unknown): TableGrid => {
  const rows = isObject(value) && Array.isArray(value.cells) ? value.cells : []
  const read = rows
    .filter(Array.isArray)
    .map((row: unknown[]) =>
      row.map((c) => (isObject(c) ? { text: words(c.text), href: words(c.href) } : blank())),
    )
  const width = Math.max(0, ...read.map((row) => row.length))
  return read.map((row) => [...row, ...Array.from({ length: width - row.length }, blank)])
}

const filled = (c: TableCell | undefined) =>
  c !== undefined && (c.text.trim() !== '' || c.href.trim() !== '')

const span = (from: number, to: number) => (from === to ? `${from}` : `${from}–${to}`)

const clamp = (n: number, most: number) => Math.min(Math.max(Math.round(n) || 1, 1), most)

/**
 * The grid at a new size. Growing adds empty cells; shrinking drops only empty rows and columns, so words are never
 * lost: with words in the way, it says where.
 */
export const resizeGrid = (
  grid: TableGrid,
  rowsWanted: number,
  columnsWanted: number,
): { grid: TableGrid } | { blocked: string } => {
  const rows = clamp(rowsWanted, TABLE_LIMITS.rows)
  const columns = clamp(columnsWanted, TABLE_LIMITS.columns)
  const width = grid[0]?.length ?? 0

  const lostRows = grid.slice(rows).flatMap((row, i) => (row.some(filled) ? [rows + i + 1] : []))
  if (lostRows.length > 0) {
    const [first, last] = [rows + 1, grid.length]
    return {
      blocked:
        first === last
          ? `Row ${first} has words in it. Empty it first, then make the table smaller.`
          : `Rows ${span(first, last)} have words in them. Empty them first, then make the table smaller.`,
    }
  }
  const lostColumns = Array.from(
    { length: Math.max(0, width - columns) },
    (_, i) => columns + i,
  ).filter((c) => grid.some((row) => filled(row[c])))
  if (lostColumns.length > 0) {
    const [first, last] = [columns + 1, width]
    return {
      blocked:
        first === last
          ? `Column ${first} has words in it. Empty it first, then make the table smaller.`
          : `Columns ${span(first, last)} have words in them. Empty them first, then make the table smaller.`,
    }
  }
  return {
    grid: Array.from({ length: rows }, (_, r) =>
      Array.from({ length: columns }, (_, c) => ({ ...blank(), ...grid[r]?.[c] })),
    ),
  }
}

/** Why the table cannot be saved, in words; null when it can. */
export const gridProblems = (value: unknown): string | null => {
  const grid = readGrid(value)
  if (!grid.some((row) => row.some((c) => c.text.trim() !== '')))
    return 'Type something in the table.'
  for (const [r, row] of grid.entries())
    for (const [c, cellOf] of row.entries())
      if (cellOf.href.trim() !== '' && toSafeHref(cellOf.href) === null)
        return `Row ${r + 1}, column ${c + 1}: use a path on this site that starts with / (like /lunch), or a full web address starting https://.`
  return null
}
