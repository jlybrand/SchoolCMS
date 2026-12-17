// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import { htmlToTable, tableToHtml } from '@/lib/table-html'
import { TABLE_LIMITS, type TableGrid } from '@/lib/table'

/** A table as HTML, both ways (Jason, 2026-12-17: "view/edit in html"). */
const cell = (text: string, href = '') => ({ text, href })
const BELLS: TableGrid = [
  [cell('Period'), cell('Starts')],
  [cell('First'), cell('7:45')],
  [cell('Lunch', '/lunch'), cell('11:30')],
]

describe('tableToHtml', () => {
  it('writes the headings as th, the rest as td, links as links', () => {
    expect(tableToHtml(BELLS, { headerRow: true, headerColumn: true })).toBe(
      [
        '<table>',
        '  <thead>',
        '    <tr>',
        '      <th scope="col">Period</th>',
        '      <th scope="col">Starts</th>',
        '    </tr>',
        '  </thead>',
        '  <tbody>',
        '    <tr>',
        '      <th scope="row">First</th>',
        '      <td>7:45</td>',
        '    </tr>',
        '    <tr>',
        '      <th scope="row"><a href="/lunch">Lunch</a></th>',
        '      <td>11:30</td>',
        '    </tr>',
        '  </tbody>',
        '</table>',
      ].join('\n'),
    )
  })

  it('escapes what would be code', () => {
    expect(
      tableToHtml([[cell('<b>&"', '/a?b=1&c="2"')]], { headerRow: false, headerColumn: false }),
    ).toContain('<a href="/a?b=1&amp;c=&quot;2&quot;">&lt;b&gt;&amp;"</a>')
  })
})

describe('htmlToTable', () => {
  it('reads back what it wrote, headings and all', () => {
    const html = tableToHtml(BELLS, { headerRow: true, headerColumn: true })
    expect(htmlToTable(html)).toEqual({
      grid: BELLS,
      headerRow: true,
      headerColumn: true,
      removals: [],
      empty: false,
    })
  })

  it('a table pasted from elsewhere: words kept, formatting and unsafe links named as removed', () => {
    const result = htmlToTable(
      '<p>Intro</p><table style="color:red"><tr><td><b>Grade</b></td><td>Pencils</td></tr>' +
        '<tr><td>K</td><td><a href="javascript:x">24</a><img src="x.png"></td></tr></table>',
    )
    expect(result.grid).toEqual([
      [cell('Grade'), cell('Pencils')],
      [cell('K'), cell('24')],
    ])
    expect(result.headerRow).toBe(false)
    expect(result.removals.map(({ kind }) => kind)).toEqual([
      'outside',
      'link',
      'image',
      'formatting',
    ])
    expect(result.removals.every(({ message }) => message.length > 10)).toBe(true)
  })

  it('merged cells are split, the words in the first', () => {
    const { grid, removals } = htmlToTable(
      '<table><tr><td colspan="2">Monday</td></tr><tr><td>A</td><td>B</td></tr></table>',
    )
    expect(grid).toEqual([
      [cell('Monday'), cell('')],
      [cell('A'), cell('B')],
    ])
    expect(removals.map(({ kind }) => kind)).toEqual(['merged'])
  })

  it('past the limits: cut, and said so', () => {
    const row = `<tr>${'<td>x</td>'.repeat(TABLE_LIMITS.columns + 2)}</tr>`
    const { grid, removals } = htmlToTable(`<table>${row.repeat(TABLE_LIMITS.rows + 1)}</table>`)
    expect(grid).toHaveLength(TABLE_LIMITS.rows)
    expect(grid[0]).toHaveLength(TABLE_LIMITS.columns)
    expect(removals.map(({ kind }) => kind)).toContain('size')
  })

  it('no table, or a second one: said so', () => {
    expect(htmlToTable('<p>Just words</p>')).toMatchObject({ empty: true, grid: [] })
    const two = htmlToTable('<table><tr><td>A</td></tr></table><table><tr><td>B</td></tr></table>')
    expect(two.grid).toEqual([[cell('A')]])
    expect(two.removals.map(({ kind }) => kind)).toEqual(['outside'])
  })
})
