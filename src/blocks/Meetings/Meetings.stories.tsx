import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { MeetingRecord, ResolvedMeetingsBlock, RichText } from '@/content/types'

import { Meetings } from './Meetings'

/** Meetings with their agendas and minutes (Jason, 2026-12-15): open one, then try the arrow keys. */
const meta = { title: 'Blocks/Meetings', component: Meetings } satisfies Meta<typeof Meetings>

export default meta

type Story = StoryObj<typeof meta>

const words = (...lines: string[]): RichText =>
  lines.map((text) => ({ kind: 'paragraph', children: [{ kind: 'text', text, marks: [] }] }))

const meeting = (
  id: string,
  iso: string,
  label: string,
  over: Partial<MeetingRecord> = {},
): MeetingRecord => ({
  id,
  iso,
  label,
  agenda: words('Welcome and introductions', 'School updates', 'Questions and next steps'),
  minutes: words('Seven members were present.', 'The September minutes were approved.'),
  ...over,
})

const block = (over: Partial<ResolvedMeetingsBlock> = {}): ResolvedMeetingsBlock => ({
  kind: 'meetings',
  id: 'meetings',
  heading: null,
  typeName: 'SIC',
  ofDistrict: false,
  current: [
    meeting('1', '2026-09-16', 'Wednesday, September 16, 2026'),
    meeting('2', '2026-10-28', 'Wednesday, October 28, 2026'),
    meeting('3', '2026-11-11', 'Wednesday, November 11, 2026', { minutes: [] }),
  ],
  earlier: [meeting('0', '2026-05-06', 'Wednesday, May 6, 2026')],
  ...over,
})

export const Default: Story = { args: { block: block(), baseLevel: 2 } }

/** Opened, so axe sees the tabs and their panel. */
export const Open: Story = {
  args: { block: block(), baseLevel: 2 },
  play: ({ canvasElement }) => {
    for (const details of canvasElement.querySelectorAll('details')) details.open = true
  },
}

/** The district's own type, and nothing older. */
export const DistrictType: Story = {
  args: {
    block: block({ typeName: 'Calendar committee', ofDistrict: true, earlier: [] }),
    baseLevel: 2,
  },
}
