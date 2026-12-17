import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { TableBlock } from '@/content/types'

import { Table } from './Table'

/**
 * The Table section (Jason, 2026-12-17): each look, with and without headings. The component axe gate runs every
 * story left-to-right and right-to-left.
 */
const meta = { title: 'Blocks/Table', component: Table } satisfies Meta<typeof Table>

export default meta

type Story = StoryObj<typeof meta>

const cell = (text: string, href: string | null = null) => ({ text, href })

const BELLS: TableBlock = {
  kind: 'table',
  id: 'bells',
  heading: 'Bell schedule',
  caption: 'Monday to Friday',
  headerRow: true,
  headerColumn: true,
  style: 'plain',
  rows: [
    [cell('Period'), cell('Starts'), cell('Ends')],
    [cell('First'), cell('7:45'), cell('8:40')],
    [cell('Second'), cell('8:45'), cell('9:40')],
    [cell('Lunch', '/lunch'), cell('11:30'), cell('12:00')],
    [cell('Last'), cell('2:10'), cell('3:05')],
  ],
}

export const Plain: Story = { args: { block: BELLS, baseLevel: 2 } }

export const StripedRows: Story = { args: { block: { ...BELLS, style: 'striped' }, baseLevel: 2 } }

export const Lined: Story = { args: { block: { ...BELLS, style: 'lined' }, baseLevel: 2 } }

/** No headings and no caption: its scrolling box is named "Table". */
export const NoHeadings: Story = {
  args: {
    block: { ...BELLS, heading: null, caption: null, headerRow: false, headerColumn: false },
    baseLevel: 2,
  },
}

/** Wide: on a phone it scrolls sideways in its own box. */
export const Wide: Story = {
  args: {
    block: {
      ...BELLS,
      id: 'supplies',
      heading: 'Supply list',
      caption: null,
      headerColumn: false,
      rows: [
        ['Grade', 'Pencils', 'Notebooks', 'Folders', 'Crayons', 'Glue', 'Scissors', 'Tissues'].map(
          (t) => cell(t),
        ),
        ['K', '24', '2', '2', '1 box', '4', '1', '1 box'].map((t) => cell(t)),
        ['1', '24', '3', '3', '1 box', '4', '1', '1 box'].map((t) => cell(t)),
      ],
    },
    baseLevel: 2,
  },
}

/** Contained: wider than the text it sits among. */
export const Contained: Story = {
  args: { block: { ...BELLS, style: 'lined', width: 'contained' }, baseLevel: 2 },
}
