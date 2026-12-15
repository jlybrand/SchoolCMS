import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { QuickTilesBlock, ResolvedHeroBlock } from '@/content/types'

import { HomeLead } from './HomeLead'

/**
 * The top of a home page (Jason, 2026-12-14; Bold Plus): the hero edge to edge, quick tiles
 * overlapping its photos. With words under the hero, the tiles sit below them instead.
 */
const meta = {
  title: 'Blocks/HomeLead',
  component: HomeLead,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof HomeLead>

export default meta

type Story = StoryObj<typeof meta>

const PICTURE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'><rect width='1600' height='900' fill='%232f5d8a'/><circle cx='1100' cy='420' r='300' fill='%23c9a227'/></svg>"
const SECOND =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'><rect width='1600' height='900' fill='%237a1f2b'/><rect x='300' y='300' width='500' height='400' fill='%23f5f6fb'/></svg>"

const hero = (over: Partial<ResolvedHeroBlock> = {}): ResolvedHeroBlock => ({
  kind: 'hero',
  id: 'hero',
  images: [
    { src: PICTURE, width: 1600, height: 900, alt: 'The front of the school', srcSet: '' },
    { src: SECOND, width: 1600, height: 900, alt: 'Students in the library', srcSet: '' },
  ],
  heading: null,
  subheading: null,
  href: null,
  linkLabel: null,
  newTab: false,
  ...over,
})

const tiles: QuickTilesBlock = {
  kind: 'quickTiles',
  id: 'tiles',
  heading: null,
  tiles: [
    { label: 'Lunch menu', href: '/lunch', icon: 'lunch', newTab: false },
    { label: 'Bell schedule', href: '/bell-schedule', icon: 'clock', newTab: false },
    { label: 'Calendar', href: '/calendar', icon: 'calendar', newTab: false },
    { label: 'Enroll', href: '/enroll', icon: 'enroll', newTab: false },
  ],
}

export const PhotosAndTiles: Story = { args: { hero: hero(), tiles, baseLevel: 2 } }

export const PhotosAlone: Story = { args: { hero: hero(), tiles: null, baseLevel: 2 } }

/** Words under the hero: the tiles do not cover them. */
export const WithWords: Story = {
  args: {
    hero: hero({ heading: 'Welcome to Alston Middle', subheading: 'Home of the Eagles.' }),
    tiles,
    baseLevel: 2,
  },
}

/** The editor's choices (Jason, 2026-12-15). */
export const Contained: Story = {
  args: { hero: hero({ width: 'contained' }), tiles, baseLevel: 2 },
}

export const SmallWithWideTiles: Story = {
  args: { hero: hero({ height: 'small' }), tiles: { ...tiles, width: 'full' }, baseLevel: 2 },
}

export const Large: Story = {
  args: { hero: hero({ height: 'large' }), tiles, baseLevel: 2 },
}
