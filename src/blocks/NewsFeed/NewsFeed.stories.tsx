import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { ResolvedFeedBlock } from '@/content/types'

import { NewsFeed } from './NewsFeed'

/**
 * A news feed, as the resolve pass hands it over (Jason, 2026-10-28) — ready items, no query.
 * No empty story: an empty feed renders nothing, and the component axe gate waits for the root
 * to have a child (see `ChildPageNav.stories.tsx`).
 */
const meta = {
  title: 'Blocks/NewsFeed',
  component: NewsFeed,
} satisfies Meta<typeof NewsFeed>

export default meta

type Story = StoryObj<typeof meta>

const block = (overrides: Partial<ResolvedFeedBlock> = {}): ResolvedFeedBlock => ({
  kind: 'feed',
  id: 'feed',
  layout: 'list',
  heading: 'District news',
  items: [
    {
      id: '1',
      title: 'Snow day: schools closed Friday',
      href: 'https://dd2.org/news/snow-day',
      date: { iso: '2026-10-28T15:00:00.000Z', label: 'October 28, 2026' },
      summary: 'All schools and offices are closed. Meals are available at the high school.',
      thumbnail: null,
    },
    {
      id: '2',
      title: 'Picture day is Thursday',
      href: '/news/picture-day',
      date: { iso: '2026-10-27T15:00:00.000Z', label: 'October 27, 2026' },
      summary: null,
      thumbnail: null,
    },
  ],
  moreHref: '/news',
  ...overrides,
})

export const Default: Story = { args: { block: block(), baseLevel: 2 } }

/** Without a heading, the headlines take the block's own level. */
export const WithoutAHeading: Story = { args: { block: block({ heading: null }), baseLevel: 2 } }

/**
 * A feed showing the date and time, titles not linked (Jason, 2026-12-03): each headline is plain
 * text, and "More news" is the only link.
 */
export const TimeAndUnlinkedTitles: Story = {
  args: {
    block: block({
      items: block().items.map((item) => ({
        ...item,
        href: null,
        date: item.date && { ...item.date, label: `${item.date.label} at 11:00 AM` },
      })),
    }),
    baseLevel: 2,
  },
}

/** A feed showing no titles: each post is its date and summary, with no heading. */
export const NoTitles: Story = {
  args: {
    block: block({
      items: block().items.map((item) => ({ ...item, title: null, href: null })),
    }),
    baseLevel: 2,
  },
}

const picture = (fill: string, shape: string) => ({
  src: `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1600' height='900'><rect width='1600' height='900' fill='${encodeURIComponent(fill)}'/>${shape}</svg>`,
  srcSet: '',
  width: 1600,
  height: 900,
  // The headline says what it is (`NewsItem.thumbnail`).
  alt: '',
})

const leadItems = [
  {
    id: '1',
    title: 'Students build a working weather station',
    href: '/news/weather-station',
    date: { iso: '2026-12-09T15:00:00.000Z', label: 'December 9' },
    summary:
      'Eighth graders at Alston Middle measured rain, wind and sun for a month — and shared it.',
    thumbnail: picture('#2f5d8a', "<circle cx='1100' cy='420' r='300' fill='%23c9a227'/>"),
  },
  {
    id: '2',
    title: 'Winter concert tickets on sale',
    href: '/news/winter-concert',
    date: { iso: '2026-12-04T15:00:00.000Z', label: 'December 4' },
    summary: null,
    thumbnail: picture(
      '#7a1f2b',
      "<rect x='300' y='300' width='500' height='400' fill='%23f5f6fb'/>",
    ),
  },
  {
    id: '3',
    title: 'Food drive collects 3,000 cans',
    href: '/news/food-drive',
    date: { iso: '2026-12-01T15:00:00.000Z', label: 'December 1' },
    summary: null,
    thumbnail: picture('#1f5f3a', "<circle cx='800' cy='450' r='250' fill='%23f6cb49'/>"),
  },
]

/**
 * A lead story (Bold Plus, Jason 2026-12-14): the first large, the next two beside it, More news
 * by the heading. Narrower than 48rem: the lead alone and a More news button.
 */
export const LeadStory: Story = {
  args: { block: block({ layout: 'lead', items: leadItems }), baseLevel: 2 },
}

/** A lead story with no pictures: the words alone, on the same cards. */
export const LeadStoryWithoutPictures: Story = {
  args: {
    block: block({
      layout: 'lead',
      items: leadItems.map((item) => ({ ...item, thumbnail: null })),
    }),
    baseLevel: 2,
  },
}
