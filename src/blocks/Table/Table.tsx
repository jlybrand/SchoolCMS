import { Heading } from '@/components/Heading'
import type { HeadingLevel } from '@/components/Heading'
import { Link } from '@/components/Link'
import type { TableBlock, TableCellValue } from '@/content/types'
import { ui } from '@/lib/request-ui'

import styles from './Table.module.css'

/**
 * A table (Jason, 2026-12-17): a bell schedule, a supply list, lunch times — words a screen reader can walk and
 * a translation can reach, not a picture of them. A real `<table>`: the first row as column headings and the
 * first column as row headings when chosen (`th` with `scope`, WCAG 1.3.1), the caption as its name.
 *
 * A WIDE TABLE scrolls sideways in its own box on a phone instead of squeezing (1.4.10 allows a data table
 * two dimensions). The box is a named, focusable region so a keyboard can scroll it.
 */
export type TableProps = {
  readonly block: TableBlock
  readonly baseLevel: HeadingLevel
}

const Words = ({ cell }: { cell: TableCellValue }) =>
  cell.href === null ? <>{cell.text}</> : <Link href={cell.href}>{cell.text || cell.href}</Link>

export const Table = ({ block, baseLevel }: TableProps) => {
  const headingId = `${block.id}-heading`
  const captionId = `${block.id}-caption`
  const [head, body] = block.headerRow
    ? [block.rows[0] ?? [], block.rows.slice(1)]
    : [null, block.rows]
  const name = block.caption ?? block.heading ?? ui().table

  return (
    <section
      aria-labelledby={block.heading === null ? undefined : headingId}
      className={styles.section}
      data-width={block.width}
    >
      {block.heading === null ? null : (
        <Heading id={headingId} level={baseLevel}>
          {block.heading}
        </Heading>
      )}
      <div
        aria-label={block.caption === null ? name : undefined}
        aria-labelledby={block.caption === null ? undefined : captionId}
        className={styles.scroll}
        role="region"
        // Scrollable, so reachable by keyboard (axe: scrollable-region-focusable).
        tabIndex={0}
      >
        <table className={styles.table} data-style={block.style}>
          {block.caption === null ? null : (
            <caption className={styles.caption} id={captionId}>
              {block.caption}
            </caption>
          )}
          {head === null ? null : (
            <thead>
              <tr>
                {head.map((cell, c) => (
                  <th key={c} scope="col">
                    <Words cell={cell} />
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {body.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) =>
                  c === 0 && block.headerColumn ? (
                    <th key={c} scope="row">
                      <Words cell={cell} />
                    </th>
                  ) : (
                    <td key={c}>
                      <Words cell={cell} />
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
