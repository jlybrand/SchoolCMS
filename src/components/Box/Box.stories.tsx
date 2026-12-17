import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { Link } from '@/components/Link'

import { Box } from './Box'

/**
 * A box around words (Jason, 2026-12-17): every background and every border, each with a heading, words and a link,
 * so the component axe gate checks what reads on each — left-to-right and right-to-left.
 */
const meta = { title: 'Foundation/Box', component: Box } satisfies Meta<typeof Box>

export default meta

type Story = StoryObj<typeof meta>

const words = (
  <>
    <h2>Open house</h2>
    <p>
      Families are welcome on Thursday from 5 to 7 in the library.{' '}
      <Link href="/open-house">See the schedule</Link>.
    </p>
  </>
)

export const LightGray: Story = { args: { look: { background: 'gray' }, children: words } }
export const LightPrimary: Story = {
  args: { look: { background: 'primaryLight' }, children: words },
}
export const Primary: Story = { args: { look: { background: 'primary' }, children: words } }
export const LightSecondary: Story = {
  args: { look: { background: 'secondaryLight' }, children: words },
}
export const Secondary: Story = { args: { look: { background: 'secondary' }, children: words } }
export const GrayLine: Story = { args: { look: { border: 'gray' }, children: words } }
export const PrimaryLine: Story = { args: { look: { border: 'primary' }, children: words } }
export const SecondaryLine: Story = { args: { look: { border: 'secondary' }, children: words } }
export const PrimaryBar: Story = { args: { look: { border: 'primaryBar' }, children: words } }
export const SecondaryBarOnLightGray: Story = {
  args: { look: { background: 'gray', border: 'secondaryBar' }, children: words },
}
