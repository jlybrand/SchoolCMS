import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { QuickTilesBlock } from '@/content/types'

import { QuickTiles } from './QuickTiles'

/**
 * Quick tiles (Jason, 2026-12-14; Bold Plus): icon tiles that link somewhere. Each tile is one
 * link named by its words; the icon is decoration. Use the toolbar's "School color" to see the
 * icon in each school's tint.
 */
const meta = {
  title: 'Blocks/QuickTiles',
  component: QuickTiles,
} satisfies Meta<typeof QuickTiles>

export default meta

type Story = StoryObj<typeof meta>

const block = (over: Partial<QuickTilesBlock> = {}): QuickTilesBlock => ({
  kind: 'quickTiles',
  id: 'tiles',
  heading: null,
  tiles: [
    { label: 'Lunch menu', href: '/lunch', icon: 'lunch', newTab: false },
    { label: 'Bell schedule', href: '/bell-schedule', icon: 'clock', newTab: false },
    { label: 'Calendar', href: '/calendar', icon: 'calendar', newTab: false },
    { label: 'Enroll', href: 'https://enroll.example.org', icon: 'enroll', newTab: true },
  ],
  ...over,
})

export const Four: Story = { args: { block: block() } }

/** Eight tiles wrap into rows; the grid never scrolls sideways. */
export const Eight: Story = {
  args: {
    block: block({
      tiles: [
        { label: 'Lunch menu', href: '/lunch', icon: 'lunch', newTab: false },
        { label: 'Bell schedule', href: '/bell', icon: 'clock', newTab: false },
        { label: 'Calendar', href: '/calendar', icon: 'calendar', newTab: false },
        { label: 'Enroll', href: '/enroll', icon: 'enroll', newTab: false },
        { label: 'Bus routes', href: '/bus', icon: 'bus', newTab: false },
        { label: 'Athletics', href: '/athletics', icon: 'athletics', newTab: false },
        { label: 'Health services', href: '/health', icon: 'health', newTab: false },
        { label: 'Pay fees online', href: '/pay', icon: 'payments', newTab: false },
      ],
    }),
  },
}

/** Across the screen (Jason, 2026-12-15): every tile on one row if it fits. */
export const FullWidth: Story = {
  args: { block: block({ ...Eight.args?.block, width: 'full' }) },
}
