import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { InfoCard } from './InfoCard'

/** See `Blocks/BoardCard` and `Blocks/SchoolCard` for it in use. */
const meta = {
  title: 'Components/InfoCard',
  component: InfoCard,
} satisfies Meta<typeof InfoCard>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: {
    id: 'card',
    heading: 'Main office',
    level: 2,
    label: 'Office hours',
    fact: <p>Monday–Friday, 7:30 AM – 4:00 PM</p>,
    links: [
      { href: '/contact', label: 'Contact us' },
      { href: '/enroll', label: 'Enroll' },
    ],
  },
}
