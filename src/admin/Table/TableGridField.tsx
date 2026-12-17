'use client'

import { FieldError, useField } from '@payloadcms/ui'
import type { JSONFieldClientComponent } from 'payload'
import { useId, useState } from 'react'

import { CodeBox } from '@/admin/HtmlSource/CodeBox'
import { HtmlSourceDialog, type HtmlSourceWords } from '@/admin/HtmlSource/HtmlSourceDialog'
import { readGrid, resizeGrid, TABLE_LIMITS, type TableGrid } from '@/lib/table'
import { htmlToTable, tableToHtml, type TableHtmlResult } from '@/lib/table-html'

import styles from './TableGridField.module.css'

/** The HTML window's words for a table (Jason, 2026-12-17: "view/edit in html"). */
const TABLE_WORDS: HtmlSourceWords = {
  label: 'The table as HTML',
  hint: 'Change it, or paste a table in — from a website, Word or a spreadsheet — then choose Update the table. It is checked first: the cells’ words, their links and the headings are kept; anything else is taken out, and you will see what. Tab moves on from the code.',
  update: 'Update the table',
  beforeTitle: 'Before the table changes',
  emptyTitle: 'There is no table in this code',
}

/**
 * THE TABLE'S CELLS, AS A GRID (Jason, 2026-12-17): how many rows and columns, then a box for each cell — the table
 * as it will look, not Payload's lists of lists. Links are under each cell once "Show links" is ticked. The
 * rules (resizing never drops words; what may be saved) are `src/lib/table.ts`; the server checks again.
 *
 * Built, then locked with Playwright + axe (CLAUDE.md's exception for admin views): `tests/e2e/table.spec.ts`.
 */
export const TableGridField: JSONFieldClientComponent = ({ path, readOnly }) => {
  const id = useId()
  const { value, setValue, showError, errorMessage, disabled } = useField<{ cells: TableGrid }>({
    path,
  })
  const parent = path.slice(0, path.lastIndexOf('.'))
  const rowHeadings = useField<boolean>({ path: `${parent}.headerRow` })
  const columnHeadings = useField<boolean>({ path: `${parent}.headerColumn` })
  const headerRow = rowHeadings.value === true
  const headerColumn = columnHeadings.value === true
  const [html, setHtml] = useState<{ code: string; opening: number } | null>(null)
  const [links, setLinks] = useState(() => readGrid(value).some((r) => r.some((c) => c.href)))
  const [blocked, setBlocked] = useState<string | null>(null)
  const locked = readOnly === true || disabled

  const grid = readGrid(value)
  const rows = grid.length
  const columns = grid[0]?.length ?? 0

  const resize = (wantRows: number, wantColumns: number) => {
    const result = resizeGrid(grid, wantRows, wantColumns)
    if ('blocked' in result) {
      setBlocked(result.blocked)
      return
    }
    setBlocked(null)
    setValue({ cells: result.grid })
  }

  const setCell = (r: number, c: number, key: 'text' | 'href', next: string) =>
    setValue({
      cells: grid.map((row, i) =>
        i !== r ? row : row.map((cell, j) => (j !== c ? cell : { ...cell, [key]: next })),
      ),
    })

  const kind = (r: number, c: number) =>
    (headerRow && r === 0) || (headerColumn && c === 0) ? 'heading' : 'cell'

  return (
    <div className={styles.field} id={`field-${path.replace(/\./g, '__')}`}>
      <p className={styles.label} id={`${id}-label`}>
        Table
      </p>
      <div className={styles.size}>
        <label className={styles.count}>
          Rows
          <input
            className={styles.number}
            disabled={locked}
            max={TABLE_LIMITS.rows}
            min={1}
            onChange={(event) => resize(Number(event.target.value), columns)}
            type="number"
            value={rows}
          />
        </label>
        <label className={styles.count}>
          Columns
          <input
            className={styles.number}
            disabled={locked}
            max={TABLE_LIMITS.columns}
            min={1}
            onChange={(event) => resize(rows, Number(event.target.value))}
            type="number"
            value={columns}
          />
        </label>
        <button
          className={styles.htmlButton}
          disabled={locked}
          onClick={() =>
            setHtml({ code: tableToHtml(grid, { headerRow, headerColumn }), opening: Date.now() })
          }
          type="button"
        >
          HTML
        </button>
        <label className={styles.links}>
          <input
            checked={links}
            onChange={(event) => setLinks(event.target.checked)}
            type="checkbox"
          />
          Show links
        </label>
      </div>
      {blocked === null ? null : (
        <p className={styles.blocked} role="alert">
          {blocked}
        </p>
      )}
      <FieldError
        path={path}
        showError={showError}
        {...(errorMessage ? { message: errorMessage } : {})}
      />
      <div className={styles.scroll}>
        <table aria-labelledby={`${id}-label`} className={styles.grid}>
          <tbody>
            {grid.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td data-kind={kind(r, c)} key={c}>
                    <input
                      aria-label={`Row ${r + 1}, column ${c + 1}${kind(r, c) === 'heading' ? ' (heading)' : ''}`}
                      className={styles.text}
                      disabled={locked}
                      onChange={(event) => setCell(r, c, 'text', event.target.value)}
                      type="text"
                      value={cell.text}
                    />
                    {links ? (
                      <input
                        aria-label={`Link for row ${r + 1}, column ${c + 1}`}
                        className={styles.href}
                        disabled={locked}
                        onChange={(event) => setCell(r, c, 'href', event.target.value)}
                        placeholder="/page or https://…"
                        type="text"
                        value={cell.href}
                      />
                    ) : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <HtmlSourceDialog<TableHtmlResult>
        key={html?.opening ?? 0}
        check={(code) => htmlToTable(code)}
        code={html?.code ?? ''}
        codeInput={(props) => <CodeBox {...props} />}
        onApply={(result) => {
          setBlocked(null)
          setValue({ cells: result.grid })
          rowHeadings.setValue(result.headerRow)
          columnHeadings.setValue(result.headerColumn)
          if (result.grid.some((row) => row.some((c) => c.href))) setLinks(true)
          setHtml(null)
        }}
        onClose={() => setHtml(null)}
        open={html !== null}
        words={TABLE_WORDS}
      />
      <p className={styles.hint}>
        Up to {TABLE_LIMITS.rows} rows and {TABLE_LIMITS.columns} columns. A link is a path on this
        site, like /lunch, or a full web address.
      </p>
    </div>
  )
}
