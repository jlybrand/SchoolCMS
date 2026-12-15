import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { BlockList } from '@/blocks'
import type { ResolvedBoardCardBlock } from '@/content/types'

import { BoardCard } from './BoardCard'

/**
 * The Board of Trustees card (Jason, 2026-12-15): the next meeting, then its links. `BesideMessage`
 * is the district home page's arrangement — side by side from 64rem, one above the other under it.
 */
const meta = {
  title: 'Blocks/BoardCard',
  component: BoardCard,
} satisfies Meta<typeof BoardCard>

export default meta

type Story = StoryObj<typeof meta>

const block = (over: Partial<ResolvedBoardCardBlock> = {}): ResolvedBoardCardBlock => ({
  kind: 'boardCard',
  id: 'board',
  heading: null,
  nextMeeting: {
    start: '2027-01-11T23:30:00.000Z',
    date: 'Monday, January 11, 2027',
    time: '6:30 PM',
  },
  links: [
    { kind: 'agendas', href: '/board/agendas' },
    { kind: 'boardMembers', href: '/board/members' },
    { kind: 'watchMeetings', href: '/board/watch' },
  ],
  ...over,
})

export const Default: Story = { args: { block: block(), baseLevel: 2 } }

/** No meeting on the calendar: the links alone. */
export const NoMeeting: Story = { args: { block: block({ nextMeeting: null }), baseLevel: 2 } }

export const BesideMessage: Story = {
  args: { block: block(), baseLevel: 2 },
  render: ({ block: card }) => (
    <div style={{ maxInlineSize: '72rem', marginInline: 'auto' }}>
      <BlockList
        blocks={[
          {
            kind: 'principalMessage',
            id: 'message',
            heading: 'A message from our superintendent',
            message: [
              'Welcome back! I hope your winter break was restful and full of time with family.',
              'This semester every school starts a new reading program, and we would love your help.',
            ],
            background: null,
            leads: 'district',
            leader: null,
            href: '/superintendent',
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
