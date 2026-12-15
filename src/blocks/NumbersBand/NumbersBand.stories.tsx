import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { ResolvedNumbersBandBlock } from '@/content/types'

import { NumbersBand } from './NumbersBand'

/**
 * The numbers band (Jason, 2026-12-15). The figures here are made up. `WhitePhoto` is the hardest
 * photo to read over: try it in each "School color" from the toolbar.
 */
const meta = {
  title: 'Blocks/NumbersBand',
  component: NumbersBand,
} satisfies Meta<typeof NumbersBand>

export default meta

type Story = StoryObj<typeof meta>

const photo = (svg: string) => ({
  src: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='600'>${svg}</svg>`,
  srcSet: '',
  width: 1600,
  height: 600,
  alt: '',
})

const block = (over: Partial<ResolvedNumbersBandBlock> = {}): ResolvedNumbersBandBlock => ({
  kind: 'numbersBand',
  id: 'numbers',
  heading: 'DDTwo by the numbers',
  background: null,
  figures: [
    { id: 'a', value: '12,345', label: 'students', icon: 'people' },
    { id: 'b', value: '27', label: 'schools', icon: 'school' },
    { id: 'c', value: '16', label: 'career clusters', icon: 'career' },
    { id: 'd', value: '1,234', label: 'volunteers', icon: 'volunteers' },
    {
      id: 'e',
      value: '$12 million',
      label: 'in scholarship offers, Class of 2026',
      icon: 'scholarship',
    },
  ],
  ...over,
})

export const Default: Story = { args: { block: block(), baseLevel: 2 } }

export const WithPhoto: Story = {
  args: {
    block: block({
      background: photo(
        "<rect width='1600' height='600' fill='%23f2efe6'/><rect y='360' width='1600' height='240' fill='%23263238'/><circle cx='1250' cy='180' r='140' fill='%23ffd25e'/><rect x='180' y='180' width='420' height='260' fill='%23ffffff'/>",
      ),
    }),
    baseLevel: 2,
  },
}

export const WhitePhoto: Story = {
  args: {
    block: block({ background: photo("<rect width='1600' height='600' fill='%23ffffff'/>") }),
    baseLevel: 2,
  },
}

export const NoIcons: Story = {
  args: {
    block: block({
      heading: null,
      figures: block()
        .figures.slice(0, 3)
        .map((figure) => ({ ...figure, icon: null })),
    }),
    baseLevel: 2,
  },
}

/** The editor's choices (Jason, 2026-12-15). */
export const Contained: Story = {
  args: { block: block({ width: 'contained' }), baseLevel: 2 },
}

export const Small: Story = { args: { block: block({ height: 'small' }), baseLevel: 2 } }

export const Large: Story = { args: { block: block({ height: 'large' }), baseLevel: 2 } }
