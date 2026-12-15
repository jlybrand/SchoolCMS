import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { ResolvedPrincipalMessageBlock } from '@/content/types'

import { PrincipalMessage } from './PrincipalMessage'

/**
 * The Leader's message (Jason, 2026-12-14): a band in the school's color with a photo showing
 * through. Use the toolbar's "School color": a dark color lets the photo show; a mid-tone stays
 * solid so its words still read.
 */
const meta = {
  title: 'Blocks/LeaderMessage',
  component: PrincipalMessage,
} satisfies Meta<typeof PrincipalMessage>

export default meta

type Story = StoryObj<typeof meta>

const PHOTO =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'><rect width='1600' height='900' fill='%23f2efe6'/><rect x='0' y='520' width='1600' height='380' fill='%23263238'/><circle cx='1250' cy='260' r='170' fill='%23ffd25e'/><rect x='180' y='300' width='420' height='300' fill='%23ffffff'/></svg>"
const PORTRAIT =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='380'><rect width='300' height='380' fill='%23d9d4c7'/><circle cx='150' cy='140' r='70' fill='%23ffffff'/><rect x='60' y='230' width='180' height='150' rx='90' fill='%23ffffff'/></svg>"

const block = (
  over: Partial<ResolvedPrincipalMessageBlock> = {},
): ResolvedPrincipalMessageBlock => ({
  kind: 'principalMessage',
  id: 'principal',
  heading: null,
  message: [
    'Welcome back, Eagles! I hope your winter break was restful and full of time with family.',
    'This semester we start a new reading program in every grade, and our clubs fair is January 22.',
  ],
  background: { src: PHOTO, srcSet: '', width: 1600, height: 900, alt: '' },
  href: '/principal',
  linkLabel: 'Read the full letter',
  newTab: false,
  leads: 'school',
  leader: {
    id: 'p1',
    name: 'Dr. Michelle Leviner',
    title: 'Principal',
    photo: { src: PORTRAIT, srcSet: '', width: 300, height: 380, alt: 'Dr. Michelle Leviner' },
    email: null,
    featured: true,
  },
  ...over,
})

export const WithPhoto: Story = { args: { block: block(), baseLevel: 2 } }

/** No photo behind: the solid school color. */
export const NoPhoto: Story = { args: { block: block({ background: null }), baseLevel: 2 } }

/** No principal in the administrators list yet: the message stands alone. */
export const NoPrincipal: Story = {
  args: { block: block({ leader: null, href: null, linkLabel: null }), baseLevel: 2 },
}

/** The district's site: the superintendent's (Jason, 2026-12-15). */
export const Superintendent: Story = {
  args: {
    block: block({
      leads: 'district',
      leader: {
        id: 's1',
        name: 'Dr. Robin Vale',
        title: 'Superintendent',
        photo: { src: PORTRAIT, srcSet: '', width: 300, height: 380, alt: 'Dr. Robin Vale' },
        email: null,
        featured: true,
      },
    }),
    baseLevel: 2,
  },
}

/** The editor's choices (Jason, 2026-12-15). */
export const Contained: Story = { args: { block: block({ width: 'contained' }), baseLevel: 2 } }

export const FullWidth: Story = { args: { block: block({ width: 'full' }), baseLevel: 2 } }
