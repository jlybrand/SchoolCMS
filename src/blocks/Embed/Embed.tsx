import { Link } from '@/components/Link'
import type { EmbedBlock } from '@/content/types'
import type { EmbedProvider } from '@/lib/embed-url'

import styles from './Embed.module.css'

/**
 * A third-party embed — a video, form, document, deck or map (`03` §3.1, `07` §6).
 *
 * ============================================================================
 * AN EMBED IS DD2'S ACCESSIBILITY OBLIGATION EVEN THOUGH DD2 DID NOT BUILD IT.
 * ============================================================================
 *
 * Which is why this component is two things, not one: the frame, and a **visible fallback
 * link** (`07` §6). The frame can be blocked at the network, refused by a browser setting, or
 * simply unusable with a visitor's assistive technology — and in every one of those cases the
 * link is what keeps the content reachable. It is not a nicety and it is not conditional.
 *
 * The link points at the vendor's own page for the thing — a YouTube watch page, a form's
 * response page, a document's editor view — never a bare player where one exists.
 *
 * WHAT THIS COMPONENT DOES NOT DO: parse, validate, or allowlist. `src` and `href` arrive
 * already normalized and rebuilt from constants by `src/lib/embed-url.ts`, which the mapper
 * calls. A renderer that re-derived either would be a second definition of what is allowed.
 * What it owns is presentation: the frame's shape and the link's words, per provider.
 *
 * CAPTIONS ARE POLICY, NOT SCHEMA (`07` §6, decided 2026-08-28). They are configured on
 * YouTube, so a field here would record a claim rather than enforce a state. It is owned by
 * whoever publishes the video.
 */

type Shape = 'wide' | 'map' | 'tall'

/**
 * Per provider: the frame's shape, and the fallback link's words.
 *
 * SHAPES. A video or a deck is 16:9. A map is 4:3. A form, a document and the county's lookup
 * app are pages that scroll — they get a fixed tall frame that scrolls inside, because no
 * ratio fits a form on both a phone and a desktop.
 *
 * WORDS. "Watch" only for a video; everything else is "Open", and names the vendor the way a
 * visitor knows it (WCAG 2.4.4). The English is render-layer text, translated by the Phase 7
 * pipeline like every other string the templates own (`08` §4).
 */
const PRESENTATION: Record<EmbedProvider, { shape: Shape; link: (title: string) => string }> = {
  youtube: { shape: 'wide', link: (t) => `Watch “${t}” on YouTube` },
  microsoftForms: { shape: 'tall', link: (t) => `Open “${t}” in Microsoft Forms` },
  googleForms: { shape: 'tall', link: (t) => `Open “${t}” in Google Forms` },
  googleDocs: { shape: 'tall', link: (t) => `Open “${t}” in Google Docs` },
  googleSlides: { shape: 'wide', link: (t) => `Open “${t}” in Google Slides` },
  googleMaps: { shape: 'map', link: (t) => `Open “${t}” in Google Maps` },
  countyMap: { shape: 'tall', link: (t) => `Open “${t}” on Dorchester County’s map site` },
}

/**
 * Browser features the frame may use. Only YouTube's player asks for any; nothing else is
 * granted something it does not need.
 */
const ALLOW: Partial<Record<EmbedProvider, string>> = {
  youtube: 'encrypted-media; picture-in-picture; web-share',
}

export type EmbedProps = {
  readonly block: EmbedBlock
}

export const Embed = ({ block }: EmbedProps) => {
  const { shape, link } = PRESENTATION[block.provider]

  return (
    <figure className={styles.figure}>
      {/*
        The wrapper owns the shape so the frame cannot decide its own height — a frame that
        sizes itself is a layout shift, and this one sits inside a page whose LCP budget is
        fixed (`01` §6).
      */}
      <div className={styles.frame} data-shape={shape}>
        <iframe
          allow={ALLOW[block.provider]}
          allowFullScreen
          className={styles.player}
          /*
           * Below the fold on most pages, and a third-party page is the heaviest thing on any
           * of them.
           */
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          src={block.src}
          // The frame's accessible name (WCAG 4.1.2). Required at the schema, dropped if absent.
          title={block.title}
        />
      </div>

      {/*
        Named for its destination rather than "click here" (WCAG 2.4.4). No `newWindow`:
        leaving for the vendor is ordinary navigation, and `Link` reserves the new-window
        announcement for destinations that genuinely must not replace the page.
      */}
      <figcaption className={styles.caption}>
        <Link href={block.href}>{link(block.title)}</Link>
      </figcaption>
    </figure>
  )
}
