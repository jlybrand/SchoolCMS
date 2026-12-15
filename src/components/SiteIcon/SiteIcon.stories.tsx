import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { FIGURE_ICONS, TILE_ICONS } from '@/content/types'

import { SiteIcon } from './SiteIcon'

const meta = {
  title: 'Components/SiteIcon',
  component: SiteIcon,
} satisfies Meta<typeof SiteIcon>

export default meta

type Story = StoryObj<typeof meta>

/** Every icon an editor may choose, with its name. */
export const All: Story = {
  args: { name: 'people' },
  render: () => (
    <ul>
      {[...new Set([...TILE_ICONS, ...FIGURE_ICONS])].map((name) => (
        <li key={name}>
          <SiteIcon name={name} /> {name}
        </li>
      ))}
    </ul>
  ),
}
