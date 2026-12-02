import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import type { EmbedBlock } from '@/content/types'

import { Embed } from './Embed'

/**
 * A third-party embed — a video, form, document, deck or map (`03` §3.1, `07` §6).
 *
 * ============================================================================
 * THE FRAME SOURCE IS `about:blank` IN EVERY STORY, DELIBERATELY.
 * ============================================================================
 *
 * These stories are the fixtures for the component axe gate, which runs in real Chromium on
 * every PR. A live `youtube-nocookie.com` URL here would make that gate depend on YouTube
 * or Google being reachable from a CI runner — a third party's uptime deciding whether this repo's
 * accessibility gate passes.
 *
 * Nothing is lost by pointing it elsewhere. Everything this component is responsible for is
 * outside the frame: its `title`, its ratio, and the visible fallback link. What is INSIDE the
 * frame is the vendor's conformance, which axe cannot see across origins anyway and which
 * `07` §6 tracks through a VPAT rather than through a test.
 *
 * The real URL shape is pinned by `tests/unit/embed-url.test.ts`, where it belongs.
 */
const meta = {
  title: 'Blocks/Embed',
  component: Embed,
} satisfies Meta<typeof Embed>

export default meta

type Story = StoryObj<typeof meta>

const block = (overrides: Partial<EmbedBlock> = {}): EmbedBlock => ({
  kind: 'embed',
  id: 'video',
  provider: 'youtube',
  src: 'about:blank',
  href: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  title: 'Board meeting, 12 August 2026',
  ...overrides,
})

export const Default: Story = {
  args: { block: block() },
}

/**
 * A long title wraps rather than truncating — it is both the frame's accessible name and the
 * fallback link's text, and a truncated link is one whose destination the reader cannot
 * identify (WCAG 2.4.4).
 */
export const LongTitle: Story = {
  args: {
    block: block({
      title:
        'Superintendent’s update on the 2026–2027 calendar, transportation changes and the spring bond referendum',
    }),
  },
}

/** A form scrolls inside a fixed tall frame; the link says "Open", not "Watch". */
export const MicrosoftForm: Story = {
  args: {
    block: block({
      provider: 'microsoftForms',
      href: 'https://forms.office.com/r/A1b2C3d4E5',
      title: 'Volunteer sign-up form',
    }),
  },
}

/** A map is 4:3. */
export const GoogleMap: Story = {
  args: {
    block: block({
      provider: 'googleMaps',
      href: 'https://www.google.com/maps/embed?pb=!1m2',
      title: 'Map of the district office',
    }),
  },
}

/** The county's school lookup — tall, like a form, because it is a page with a search box. */
export const CountySchoolLookup: Story = {
  args: {
    block: block({
      provider: 'countyMap',
      href: 'https://maps.dorchestercounty.net/portal/apps/instant/lookup/index.html?appid=0123456789abcdef0123456789abcdef',
      title: 'Find your school by address',
    }),
  },
}
