import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { StateRequired } from './StateRequired'

/** The district's state-required information (Jason, 2026-12-17), LTR and RTL in the component axe gate. */
const meta = { title: 'Blocks/StateRequired', component: StateRequired } satisfies Meta<
  typeof StateRequired
>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: {
    baseLevel: 2,
    block: {
      kind: 'stateRequired',
      id: 'state',
      heading: null,
      show: 'both',
      orientationPercent: 86,
      items: [
        { label: 'Annual budget', href: '/about/budget', kind: 'page' },
        { label: 'Annual audit', href: '/api/resources/file/audit.pdf', kind: 'file' },
        { label: 'Sex offender registry', href: 'https://sor.sled.sc.gov', kind: 'address' },
        { label: 'McKinney-Vento information', href: '/mckinney-vento', kind: 'page' },
      ],
    },
  },
}

/** The figure alone, as on the school board's page. */
export const OrientationOnly: Story = {
  args: {
    baseLevel: 2,
    block: {
      kind: 'stateRequired',
      id: 'board',
      heading: null,
      show: 'figure',
      orientationPercent: 86,
      items: [],
    },
  },
}
