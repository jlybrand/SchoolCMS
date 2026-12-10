import type { Meta, StoryObj } from '@storybook/nextjs-vite'
import type React from 'react'

/**
 * The shared section layout (`sections.css`, Bold Plus 2026-12-10), on its own: the `dd2-` classes
 * every section sits in. Sample words only — the sections that use these arrive with the page
 * frame and the section library. Switch the school color, direction and language in the toolbar.
 */
const meta = {
  title: 'Layout/Section layout',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta

type Story = StoryObj<typeof meta>

const Head = ({ title, link }: { title: string; link: string }) => (
  <div className="dd2-section-head">
    <h2>{title}</h2>
    <a href="#more">{link}</a>
  </div>
)

const Para = ({ children }: { children: React.ReactNode }) => <p>{children}</p>

/** The three band tones, edge to edge, each holding the wide layout. */
export const Bands: Story = {
  render: () => (
    <div>
      <section className="dd2-band" data-tone="plain" aria-labelledby="plain">
        <div className="dd2-wide">
          <div className="dd2-section-head">
            <h2 id="plain">Upcoming events</h2>
            <a href="#calendar">Full calendar</a>
          </div>
          <Para>A white band: the events strip sits in one of these.</Para>
        </div>
      </section>
      <section className="dd2-band" data-tone="subtle" aria-labelledby="subtle">
        <div className="dd2-wide">
          <div className="dd2-section-head">
            <h2 id="subtle">News</h2>
            <a href="#news">More news</a>
          </div>
          <Para>The page’s light slate, the color behind the cards.</Para>
        </div>
      </section>
      <section className="dd2-band" data-tone="brand" aria-labelledby="brand">
        <div className="dd2-wide">
          <div className="dd2-section-head">
            <h2 id="brand">By the numbers</h2>
            <a href="#about">About the district</a>
          </div>
          <Para>
            The site’s own color, with the words and the focus ring derived to read on it.
          </Para>
        </div>
      </section>
    </div>
  ),
}

/** The centered column (news) inside a band, against the wide layout above it. */
export const NarrowColumn: Story = {
  render: () => (
    <section className="dd2-band" data-tone="subtle" aria-labelledby="narrow">
      <div className="dd2-narrow">
        <Head title="News" link="More news" />
        <Para>
          The centered column: at most 1200px wide, and never closer to the screen’s edge than the
          page gutter.
        </Para>
      </div>
    </section>
  ),
}

/** White cards on the page, in a stack with the section gap between them. */
export const SurfacesInAStack: Story = {
  render: () => (
    <div className="dd2-band" data-tone="subtle">
      <div className="dd2-wide dd2-stack">
        <section className="dd2-surface" aria-labelledby="message">
          <h2 id="message">From the principal</h2>
          <Para>A white card with rounded corners — the principal’s message sits on one.</Para>
          <a href="#message-full">Read the full message</a>
        </section>
        <section className="dd2-surface" aria-labelledby="office">
          <h2 id="office">Main office</h2>
          <Para>Office hours: [7:30 AM – 4:00 PM]</Para>
        </section>
      </div>
    </div>
  ),
}

/** A section pulled up over the one before it, painted above it (the tiles over the hero). */
export const Overlap: Story = {
  render: () => (
    <div>
      <div className="dd2-band" data-tone="brand">
        <div className="dd2-wide">
          <Para>The band before: in a page, the hero photos.</Para>
        </div>
      </div>
      <nav className="dd2-wide dd2-overlap" aria-label="Quick links">
        <div className="dd2-surface">
          <a href="#lunch">Lunch menu</a>
        </div>
      </nav>
    </div>
  ),
}
