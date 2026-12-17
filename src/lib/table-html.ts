import type { HtmlParser } from './paste-normalizer'
import { toSafeHref } from './href'
import { TABLE_LIMITS, type TableGrid } from './table'

/**
 * A TABLE AS HTML, BOTH WAYS (Jason, 2026-12-17: "view/edit in html"). The table section's cells are written as
 * clean HTML — `th` for headings, links as links — and read back from any HTML, a table pasted from elsewhere
 * included. Only words and safe links are kept; everything else is named in `removals`, which the dialog shows
 * before anything changes (as the Text section's HTML view does). PURE: DOM only, the parser injected.
 */
export type TableHtmlRemovalKind =
  'outside' | 'script' | 'link' | 'image' | 'merged' | 'size' | 'formatting'

export type TableHtmlRemoval = { kind: TableHtmlRemovalKind; message: string }

export type TableHtmlResult = {
  grid: TableGrid
  headerRow: boolean
  headerColumn: boolean
  removals: TableHtmlRemoval[]
  /** True when there is no table with words in it. */
  empty: boolean
}

const ORDER: readonly TableHtmlRemovalKind[] = [
  'outside',
  'script',
  'link',
  'image',
  'merged',
  'size',
  'formatting',
]

const MESSAGES: Record<TableHtmlRemovalKind, string> = {
  outside:
    'We kept only the first table’s cells. Words outside it, a caption or a second table are not part of this table — the caption and heading have their own boxes.',
  script:
    'We removed code that runs in the browser — a script, or an action on a click. The site does not allow it: it can break pages and put visitors at risk.',
  link: 'We removed links whose address is not a path on this site or a web, email or phone address. Their words stay.',
  image: 'We removed images. A table holds words; put a picture in an Image section beside it.',
  merged:
    'We split merged cells — a cell across several rows or columns. Its words are in the first of them; the others are empty. Merged cells are hard to follow with a screen reader.',
  size: `We kept the first ${TABLE_LIMITS.rows} rows and ${TABLE_LIMITS.columns} columns. A bigger table is easier to read as a file: upload it and link to it.`,
  formatting:
    'We removed formatting — bold, colors, fonts, sizes and classes. The site’s design decides how a table looks, so it stays readable for everyone.',
}

const escapeText = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const escapeAttribute = (value: string): string => escapeText(value).replace(/"/g, '&quot;')

/** The grid as HTML, one element a line, so it reads and edits easily. */
export const tableToHtml = (
  grid: TableGrid,
  { headerRow, headerColumn }: { headerRow: boolean; headerColumn: boolean },
): string => {
  const words = (c: TableGrid[number][number]) =>
    c.href.trim() === ''
      ? escapeText(c.text)
      : `<a href="${escapeAttribute(c.href.trim())}">${escapeText(c.text)}</a>`
  const row = (cells: TableGrid[number], indent: string, head: boolean) =>
    [
      `${indent}<tr>`,
      ...cells.map((c, i) =>
        head
          ? `${indent}  <th scope="col">${words(c)}</th>`
          : headerColumn && i === 0
            ? `${indent}  <th scope="row">${words(c)}</th>`
            : `${indent}  <td>${words(c)}</td>`,
      ),
      `${indent}</tr>`,
    ].join('\n')
  const [head, body] = headerRow ? [grid.slice(0, 1), grid.slice(1)] : [[], grid]
  return [
    '<table>',
    ...(head.length > 0
      ? ['  <thead>', ...head.map((r) => row(r, '    ', true)), '  </thead>']
      : []),
    '  <tbody>',
    ...body.map((r) => row(r, '    ', false)),
    '  </tbody>',
    '</table>',
  ].join('\n')
}

const defaultParse: HtmlParser = (html) => new DOMParser().parseFromString(html, 'text/html')

/** What our own HTML carries, and nothing else counts as formatting. */
const KEPT_ATTRIBUTES = new Set(['scope', 'href', 'colspan', 'rowspan'])
const KEPT_ELEMENTS = new Set(['TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'A', 'BR'])

const span = (element: Element, name: 'colspan' | 'rowspan') =>
  Math.max(1, Math.min(Number.parseInt(element.getAttribute(name) ?? '1', 10) || 1, 100))

export const htmlToTable = (html: string, parse: HtmlParser = defaultParse): TableHtmlResult => {
  const found = new Set<TableHtmlRemovalKind>()
  const document = parse(html)
  const tables = [...document.querySelectorAll('table')].filter(
    (t) => !t.parentElement?.closest('table'),
  )
  const table = tables[0]
  if (!table) return { grid: [], headerRow: false, headerColumn: false, removals: [], empty: true }

  // Anything outside the first table: other tables, words around it, its caption.
  const outside = (document.body.textContent ?? '').replace(/\s+/g, '')
  const inCells = [...table.querySelectorAll('th, td')]
    .map((c) => c.textContent ?? '')
    .join('')
    .replace(/\s+/g, '')
  if (tables.length > 1 || outside !== inCells) found.add('outside')

  const all = [...table.querySelectorAll('*')]
  if (
    document.querySelector('script') !== null ||
    [table, ...all].some((e) =>
      [...e.attributes].some((a) => a.name.toLowerCase().startsWith('on')),
    )
  )
    found.add('script')
  if (table.querySelector('img, picture, svg') !== null) found.add('image')
  if (
    [table, ...all].some(
      (e) =>
        !['IMG', 'PICTURE', 'SVG', 'SCRIPT'].includes(e.tagName.toUpperCase()) &&
        (!KEPT_ELEMENTS.has(e.tagName.toUpperCase()) ||
          [...e.attributes].some(
            (a) =>
              !KEPT_ATTRIBUTES.has(a.name.toLowerCase()) && !a.name.toLowerCase().startsWith('on'),
          )),
    )
  )
    found.add('formatting')

  // The cells, merged ones split: the words in the first, the rest empty.
  const rows = [...table.querySelectorAll('tr')].filter((tr) => tr.closest('table') === table)
  const taken: (true | undefined)[][] = []
  const grid: { text: string; href: string; th: boolean }[][] = []
  rows.forEach((tr, r) => {
    grid[r] ??= []
    taken[r] ??= []
    let c = 0
    for (const cellOf of [...tr.children].filter((e) => /^T[HD]$/i.test(e.tagName))) {
      while (taken[r]![c]) c += 1
      const [cols, rowsDown] = [span(cellOf, 'colspan'), span(cellOf, 'rowspan')]
      if (cols > 1 || rowsDown > 1) found.add('merged')
      const link = cellOf.querySelector('a[href]')
      const raw = link?.getAttribute('href') ?? ''
      const href = raw.trim() === '' ? '' : (toSafeHref(raw) ?? '')
      if (raw.trim() !== '' && href === '') found.add('link')
      for (let dr = 0; dr < rowsDown; dr += 1)
        for (let dc = 0; dc < cols; dc += 1) {
          const at = r + dr
          taken[at] ??= []
          grid[at] ??= []
          taken[at]![c + dc] = true
          grid[at]![c + dc] =
            dr === 0 && dc === 0
              ? {
                  text: (cellOf.textContent ?? '').replace(/\s+/g, ' ').trim(),
                  href,
                  th: cellOf.tagName.toUpperCase() === 'TH',
                }
              : { text: '', href: '', th: false }
        }
      c += cols
    }
  })

  const width = Math.max(0, ...grid.map((row) => row.length))
  if (grid.length > TABLE_LIMITS.rows || width > TABLE_LIMITS.columns) found.add('size')
  const full = grid
    .slice(0, TABLE_LIMITS.rows)
    .map((row) =>
      Array.from(
        { length: Math.min(width, TABLE_LIMITS.columns) },
        (_, i) => row[i] ?? { text: '', href: '', th: false },
      ),
    )

  const first = full[0] ?? []
  const headerRow =
    table.querySelector('thead') !== null || (first.length > 0 && first.every((c) => c.th))
  const bodyRows = headerRow ? full.slice(1) : full
  const headerColumn = bodyRows.length > 0 && bodyRows.every((row) => row[0]?.th === true)

  const out: TableGrid = full.map((row) => row.map(({ text, href }) => ({ text, href })))
  return {
    grid: out,
    headerRow,
    headerColumn,
    removals: ORDER.filter((kind) => found.has(kind)).map((kind) => ({
      kind,
      message: MESSAGES[kind],
    })),
    empty: !out.some((row) => row.some((c) => c.text !== '')),
  }
}
