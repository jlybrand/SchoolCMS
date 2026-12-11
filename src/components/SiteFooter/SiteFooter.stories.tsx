import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { MenuLink } from '@/content/types'

import { SiteFooter } from './SiteFooter'

const link = (label: string, href: string, newTab = false): MenuLink => ({
  id: label,
  label,
  href,
  newTab,
})

const meta = {
  title: 'Site/SiteFooter',
  component: SiteFooter,
  args: {
    siteName: 'Summerville Middle School',
    // The district's Resources (Jason, 2026-12-10/11), on every site.
    links: [
      link('Submit an anonymous tip (STOPit)', 'https://stopit.example.org', true),
      link('Schoology support', 'https://ddtwo.example.org/schoology'),
      link('PowerSchool support', 'https://powerschool.example.org', true),
      link('Submit a tech ticket', 'https://help.example.org', true),
      link('Site map', 'https://ddtwo.example.org/site-map'),
      link('Nondiscrimination / Equal opportunity', 'https://ddtwo.example.org/equal', true),
      link('Title IX training', 'https://ddtwo.example.org/title-ix'),
      link('Website accessibility', 'https://ddtwo.example.org/accessibility'),
    ],
    contact: {
      address: ['123 Main Street', 'Summerville, SC 29483'],
      phone: { text: '(843) 555-0100', href: 'tel:8435550100' },
      fax: '(843) 555-0101',
      email: { text: 'office@example.org', href: 'mailto:office@example.org' },
    },
    social: [
      { id: 'fb', platform: 'facebook', label: 'Facebook', href: 'https://www.facebook.com/' },
      { id: 'yt', platform: 'youtube', label: 'YouTube', href: 'https://www.youtube.com/' },
    ],
    currentPath: '/contact',
    locale: 'en',
  },
} satisfies Meta<typeof SiteFooter>

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {}

/** No footer links yet: no empty `<nav>`. */
export const NoLinks: Story = { args: { links: [] } }

/** A site set up this morning: the landmark and the name, and nothing empty around them. */
export const NameOnly: Story = {
  args: { links: [], social: [], contact: { address: [], phone: null, fax: null, email: null } },
}

/** Every platform's icon (Jason, 2026-12-10), ParentSquare included. */
export const EveryPlatform: Story = {
  args: {
    siteName: 'Dorchester School District Two',
    social: (['facebook', 'instagram', 'x', 'youtube', 'linkedin', 'parentsquare'] as const).map(
      (platform) => ({
        id: platform,
        platform,
        label: platform,
        href: `https://${platform}.example.org/`,
      }),
    ),
  },
}

/** The secondary logo beside the name (Jason, 2026-12-11), silent — the name says it. */
export const WithSecondaryLogo: Story = {
  args: {
    secondaryLogo: {
      src: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><circle cx='60' cy='60' r='58' fill='%237a1f2b'/><circle cx='60' cy='60' r='30' fill='%23c9a227'/></svg>",
      srcSet: '',
      width: 120,
      height: 120,
      alt: 'Summerville Middle School',
    },
  },
}
