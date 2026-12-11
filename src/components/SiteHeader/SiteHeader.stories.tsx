import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { MenuLink } from '@/content/types'

import { SiteHeader } from './SiteHeader'

const link = (label: string, href: string, newTab = false): MenuLink => ({
  id: label,
  label,
  href,
  newTab,
})

const primary = [
  link('About', '/about'),
  link('Academics', '/academics'),
  link('Calendar', '/calendar'),
  link('Families', '/families'),
  link('Contact', '/contact'),
]

const utility = [
  link('Parent portal', 'https://portal.example.org', true),
  link('Staff email', 'https://outlook.office.com', true),
]

const meta = {
  title: 'Site/SiteHeader',
  component: SiteHeader,
  args: {
    siteName: 'Summerville Middle School',
    primary,
    utility,
    currentPath: '/calendar',
    locale: 'en',
    locales: ['en', 'es'],
  },
} satisfies Meta<typeof SiteHeader>

export default meta

type Story = StoryObj<typeof meta>

/** "Calendar" is the current page: heavier, and announced as current. */
export const Default: Story = {}

/** A tenant created this morning — no `navigation` row yet. A name, and no empty landmarks. */
export const NoMenus: Story = { args: { primary: [], utility: [], locales: ['en'] } }

/**
 * The ceiling: eight main links and six quick links, with long labels. Narrow the preview to
 * 320px — every link stays, in order, on more rows.
 */
export const FullMenus: Story = {
  args: {
    siteName: 'Dorchester School District Two Early Childhood Center',
    primary: [
      ...primary,
      link('Athletics and activities', '/athletics'),
      link('Counseling and student services', '/counseling'),
      link('Media center', '/media-center'),
    ],
    utility: [
      ...utility,
      link('Lunch menus', '/lunch'),
      link('Bus routes', '/buses'),
      link('Report an absence', '/absence'),
      link('Employment', 'https://jobs.example.org', true),
    ],
    locales: ['en', 'es', 'zh-Hans', 'ko', 'pt', 'ar', 'fr', 'it', 'ru', 'tl', 'ja'],
  },
}

/**
 * The site's primary logo beside its name (Jason, 2026-11-18; Site settings), in the same link —
 * the logo silent (empty alt), the name naming the link.
 */
export const WithLogo: Story = {
  args: {
    logo: {
      src: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><circle cx='60' cy='60' r='58' fill='%232b3170'/><circle cx='60' cy='60' r='30' fill='%2399a1e7'/></svg>",
      srcSet: '',
      width: 120,
      height: 120,
      alt: 'Dorchester School District Two',
    },
  },
}

/**
 * The district's header (Jason, 2026-12-10): a smaller second line under the name, from Site
 * settings → Header — here its full name, plain text.
 */
export const WithSecondLine: Story = {
  args: {
    siteName: 'DDTwo',
    secondLine: { text: 'Dorchester School District Two', href: null },
  },
}

/** A school's second line, linking to the district's site. */
export const SecondLineLinksToTheDistrict: Story = {
  args: {
    secondLine: { text: 'A DDTwo School', href: 'https://ddtwo.example.org' },
  },
}

/**
 * On a phone (Jason, 2026-12-10): the header stays at the top, with the search icon and a
 * labelled "Menu" button; the menu, quick links and languages open under it.
 */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1', isRotated: false } },
}

/**
 * "Our schools" (Jason, 2026-12-10; Bold Plus 3b-2): a quick link that opens every school, by
 * level, over the whole screen. `OurSchoolsOpen` opens it, so the axe gate checks the list.
 */
export const OurSchools: Story = {
  args: {
    siteName: 'DDTwo',
    utility: [...utility, { kind: 'schools', id: 'schools', label: 'Our schools' }],
    schools: [
      {
        level: 'elementary',
        schools: [
          { id: 'a', name: 'Beech Hill Elementary', href: 'https://bhe.example.org/' },
          { id: 'b', name: 'Givhans School of Discovery', href: 'https://gsd.example.org/' },
          { id: 'c', name: 'Knightsville Elementary', href: 'https://kes.example.org/' },
        ],
      },
      {
        level: 'middle',
        schools: [
          { id: 'd', name: 'Alston Middle', href: 'https://ams.example.org/' },
          { id: 'b', name: 'Givhans School of Discovery', href: 'https://gsd.example.org/' },
        ],
      },
      {
        level: 'high',
        schools: [
          { id: 'e', name: 'Ashley Ridge High', href: 'https://arh.example.org/' },
          { id: 'f', name: 'Summerville High', href: 'https://shs.example.org/' },
        ],
      },
    ],
  },
}

/** The list open, over the page — the levels side by side on a wide screen, stacked on a phone. */
export const OurSchoolsOpen: Story = {
  args: { ...OurSchools.args },
  play: async ({ canvasElement }) => {
    canvasElement
      .querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]:not([aria-label])')
      ?.click()
  },
}
