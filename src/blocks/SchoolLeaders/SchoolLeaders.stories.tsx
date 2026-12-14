import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { SchoolLeader } from '@/content/types'

import { SchoolLeaders } from './SchoolLeaders'

const face = (fill: string) => ({
  src: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><rect width='240' height='240' fill='${encodeURIComponent(fill)}'/><circle cx='120' cy='95' r='45' fill='%23ffffff'/><rect x='55' y='150' width='130' height='90' rx='60' fill='%23ffffff'/></svg>`,
  srcSet: '',
  width: 240,
  height: 240,
  alt: '',
})

const person = (
  id: string,
  name: string,
  title: string,
  extra: Partial<SchoolLeader> = {},
): SchoolLeader => ({
  id,
  name,
  title,
  photo: null,
  email: null,
  featured: false,
  ...extra,
})

const leaders: SchoolLeader[] = [
  person('a', 'Ana Ruiz', 'Principal', {
    featured: true,
    photo: { ...face('#7a1f2b'), alt: 'Ana Ruiz' },
    email: { text: 'aruiz@ddtwo.example', href: 'mailto:aruiz@ddtwo.example' },
  }),
  person('b', 'Tom Lee', 'Assistant principal', {
    photo: { ...face('#1f5f3a'), alt: 'Tom Lee' },
    email: { text: 'tlee@ddtwo.example', href: 'mailto:tlee@ddtwo.example' },
  }),
  person('c', 'Kim Wu', 'Assistant principal', { photo: { ...face('#0f5e8c'), alt: 'Kim Wu' } }),
  person('d', 'Sam Oh', 'Dean of students'),
]

const meta = {
  title: 'Blocks/SchoolLeaders',
  component: SchoolLeaders,
  args: {
    baseLevel: 2,
    block: {
      kind: 'schoolLeaders',
      id: 'leaders',
      heading: 'Our administrators',
      emailDisplay: 'address',
      leaders,
    },
  },
} satisfies Meta<typeof SchoolLeaders>

export default meta

type Story = StoryObj<typeof meta>

/** The principal slightly larger, in a row of their own; the others below (Jason, 2026-12-11). */
export const Default: Story = {}

/** No heading: just the people, no region. */
export const NoHeading: Story = {
  args: {
    block: {
      kind: 'schoolLeaders',
      id: 'leaders',
      heading: null,
      emailDisplay: 'address',
      leaders,
    },
  },
}

/** A school whose people have no photos yet. */
export const NoPhotos: Story = {
  args: {
    block: {
      kind: 'schoolLeaders',
      id: 'leaders',
      heading: 'Our administrators',
      emailDisplay: 'address',
      leaders: leaders.map((p) => ({ ...p, photo: null })),
    },
  },
}

/** The email as a link on the person's name (Jason, 2026-12-14). */
export const EmailOnName: Story = {
  args: {
    block: {
      kind: 'schoolLeaders',
      id: 'leaders',
      heading: 'Our administrators',
      emailDisplay: 'name',
      leaders,
    },
  },
}

/** The email as an icon, named "Email <name>" for a screen reader (Jason, 2026-12-14). */
export const EmailIcon: Story = {
  args: {
    block: {
      kind: 'schoolLeaders',
      id: 'leaders',
      heading: 'Our administrators',
      emailDisplay: 'icon',
      leaders,
    },
  },
}
