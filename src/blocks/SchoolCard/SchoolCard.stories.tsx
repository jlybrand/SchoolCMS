import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { BlockList } from '@/blocks'
import type { ResolvedSchoolCardBlock } from '@/content/types'

import { SchoolCard } from './SchoolCard'

/**
 * The School card (Jason, 2026-12-15): the office hours, then its links. `BesideMessage`
 * is a school home page's arrangement — side by side from 64rem, one above the other under it.
 */
const meta = {
  title: 'Blocks/SchoolCard',
  component: SchoolCard,
} satisfies Meta<typeof SchoolCard>

export default meta

type Story = StoryObj<typeof meta>

const block = (over: Partial<ResolvedSchoolCardBlock> = {}): ResolvedSchoolCardBlock => ({
  kind: 'schoolCard',
  id: 'school',
  heading: null,
  officeHours: ['Monday–Friday', '7:30 AM – 4:00 PM'],
  links: [
    { kind: 'contactUs', href: '/contact' },
    { kind: 'reportAbsence', href: '/absence' },
    { kind: 'enroll', href: '/enroll' },
    { kind: 'stateReportCard', href: 'https://screportcards.com/' },
  ],
  ...over,
})

export const Default: Story = { args: { block: block(), baseLevel: 2 } }

/** No office hours in Site settings: the links alone. */
export const NoHours: Story = { args: { block: block({ officeHours: [] }), baseLevel: 2 } }

export const BesideMessage: Story = {
  args: { block: block(), baseLevel: 2 },
  render: ({ block: card }) => (
    <div style={{ maxInlineSize: '72rem', marginInline: 'auto' }}>
      <BlockList
        blocks={[
          {
            kind: 'principalMessage',
            id: 'message',
            heading: 'A message from our principal',
            message: [
              'Welcome back! I hope your winter break was restful and full of time with family.',
              'This semester we start a new reading program, and we would love your help.',
            ],
            background: null,
            leads: 'school',
            leader: null,
            href: '/principal',
            linkLabel: 'Read the full letter',
            newTab: false,
          },
          card,
        ]}
        childPages={[]}
      />
    </div>
  ),
}
