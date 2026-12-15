import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { MeetingDates } from './MeetingDates'

/** The dates to come of one type of meeting (Jason, 2026-12-15). */
const meta = {
  title: 'Blocks/MeetingDates',
  component: MeetingDates,
} satisfies Meta<typeof MeetingDates>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: {
    baseLevel: 2,
    block: {
      kind: 'meetingDates',
      id: 'dates',
      heading: null,
      typeName: 'PTA',
      ofDistrict: false,
      dates: [
        { id: '1', iso: '2027-01-06', label: 'Wednesday, January 6, 2027' },
        { id: '2', iso: '2027-02-03', label: 'Wednesday, February 3, 2027' },
        { id: '3', iso: '2027-03-03', label: 'Wednesday, March 3, 2027' },
      ],
    },
  },
}
