import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { ResolvedHeroBlock } from '@/content/types'

import { Hero } from './Hero'

/**
 * A hero, as the resolve pass hands it over (Jason, 2026-11-13). "Images will not always have a
 * heading": with words, they sit on a band under the image (beside it when wide); without, the
 * image alone. Inline placeholder picture.
 */
const meta = {
  title: 'Blocks/Hero',
  component: Hero,
} satisfies Meta<typeof Hero>

export default meta

type Story = StoryObj<typeof meta>

const PICTURE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'><rect width='1600' height='900' fill='%232f5d8a'/><circle cx='1100' cy='420' r='300' fill='%23c9a227'/></svg>"

const SECOND =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'><rect width='1600' height='900' fill='%237a1f2b'/><rect x='300' y='300' width='500' height='400' fill='%23f5f6fb'/></svg>"

const photo = (src: string, alt: string) => ({ src, width: 1600, height: 900, alt, srcSet: '' })

const block = (over: Partial<ResolvedHeroBlock> = {}): ResolvedHeroBlock => ({
  kind: 'hero',
  id: 'hero',
  images: [photo(PICTURE, 'The front of the school on the first day')],
  heading: 'Welcome to Southside High',
  subheading: 'Home of the Hawks.',
  href: '/enroll',
  linkLabel: 'Start enrollment',
  newTab: false,
  ...over,
})

export const Everything: Story = { args: { block: block(), baseLevel: 2 } }

export const ImageOnly: Story = {
  args: {
    block: block({ heading: null, subheading: null, href: null, linkLabel: null }),
    baseLevel: 2,
  },
}

export const HeadingOnly: Story = {
  args: { block: block({ subheading: null, href: null, linkLabel: null }), baseLevel: 2 },
}

const photosOnly = {
  heading: null,
  subheading: null,
  href: null,
  linkLabel: null,
  images: [
    photo(PICTURE, 'The front of the school on the first day'),
    photo(SECOND, 'Students in the library'),
  ],
} as const

/** Photos clicked through with previous and next (Jason, 2026-12-14); nothing moves on its own. */
export const Photos: Story = {
  args: { block: block({ ...photosOnly, images: [...photosOnly.images] }), baseLevel: 2 },
}

/** A home page's opening hero: edge to edge under the header (Bold Plus). */
export const Lead: Story = {
  args: {
    block: block({ ...photosOnly, images: [...photosOnly.images] }),
    baseLevel: 2,
    lead: true,
  },
  parameters: { layout: 'fullscreen' },
}
