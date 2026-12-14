import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { QuickTile } from '@/content/types'

import { Tiles } from './Tiles'

/**
 * Icon tiles (Jason, 2026-12-14): a page's Quick tiles section, or the home page's tiles in the
 * open phone menu — two to a row, the icon above the words.
 */
const meta = {
  title: 'Components/Tiles',
  component: Tiles,
} satisfies Meta<typeof Tiles>

export default meta

type Story = StoryObj<typeof meta>

const tiles: QuickTile[] = [
  { label: 'Enroll', href: '/enroll', icon: 'forms', newTab: false },
  { label: 'Calendar', href: '/calendar', icon: 'calendar', newTab: false },
  { label: 'Menu', href: '/lunch', icon: 'lunch', newTab: false },
  { label: 'Transportation', href: '/bus', icon: 'bus', newTab: false },
]

export const Section: Story = { args: { tiles } }

/** In the open phone menu: always two to a row, the icon above the words. */
export const Menu: Story = {
  args: { tiles, variant: 'menu' },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
}
