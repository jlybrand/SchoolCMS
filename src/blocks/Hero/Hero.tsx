import { Heading } from '@/components/Heading'
import type { HeadingLevel } from '@/components/Heading'
import { Link } from '@/components/Link'
import type { ResolvedHeroBlock } from '@/content/types'
import { ui } from '@/lib/request-ui'

import { HeroPhotos } from './HeroPhotos'
import styles from './Hero.module.css'

/**
 * A hero (Jason, 2026-11-13): large photos across the top of a page, wider than the text column,
 * and — when it has any — its words on a solid band under them (beside them on a wide screen).
 * "Images will not always have a heading", so every word is optional; with none, the hero is the
 * photos alone.
 *
 * UP TO FIVE PHOTOS, CLICKED THROUGH (Jason, 2026-12-14; Bold Plus): previous and next, nothing
 * moving on its own (`HeroPhotos`). One photo: just the photo, no buttons.
 *
 * THE LEAD (Bold Plus): a home page that opens with a hero shows it edge to edge, straight under
 * the header (`lead`); anywhere else it is a section of the page. Either way the editor may choose
 * contained or full width, and a height (Jason, 2026-12-15).
 *
 * THE BAND, NOT TEXT OVER A PHOTO: words on `--color-surface-raised` meet contrast whatever the
 * image, and the button is `Link`'s button, a token pair checked at token level (`07` §3).
 * The heading takes the block's level, as every block's does (`03` §3.2).
 */
export type HeroProps = {
  readonly block: ResolvedHeroBlock
  readonly baseLevel: HeadingLevel
  /** Edge to edge under the header — a home page's opening hero. */
  readonly lead?: boolean
}

/** As wide as the hero can be: the wide measure, or the screen; the screen, as the lead. */
const SIZES = '(min-width: 72rem) 72rem, 100vw'
const LEAD_SIZES = '100vw'

export const heroHasWords = (block: ResolvedHeroBlock): boolean =>
  block.heading !== null || block.subheading !== null || block.href !== null

export const Hero = ({ block, baseLevel, lead = false }: HeroProps) => {
  const words = heroHasWords(block)
  const edgeToEdge = block.width === 'full' || (lead && block.width !== 'contained')
  const sizes = edgeToEdge ? LEAD_SIZES : SIZES
  const [first] = block.images
  if (!first) return null
  const strings = ui()
  return (
    <div
      className={styles.hero}
      // Out of the page's column to the screen's edges: `main` clips the scrollbar's width
      // (`globals.css`). The lead is outside the column already.
      data-full-band={(edgeToEdge && !lead) || undefined}
      data-height={block.height}
      data-lead={lead || undefined}
      data-width={edgeToEdge ? 'full' : 'contained'}
      data-words={words || undefined}
    >
      {block.images.length > 1 ? (
        <HeroPhotos
          images={block.images}
          labels={{
            photos: strings.photos,
            previous: strings.previousPhoto,
            next: strings.nextPhoto,
            position: strings.photoOf,
          }}
          sizes={sizes}
        />
      ) : (
        <div className={styles.photos}>
          {/* eslint-disable-next-line @next/next/no-img-element -- library files, sized by srcSet */}
          <img
            alt={first.alt}
            className={styles.image}
            decoding="async"
            fetchPriority="high"
            height={first.height ?? undefined}
            sizes={sizes}
            src={first.src}
            srcSet={first.srcSet}
            width={first.width ?? undefined}
          />
        </div>
      )}
      {words ? (
        <div className={styles.band}>
          {block.heading === null ? null : (
            <Heading level={baseLevel} size="xl">
              {block.heading}
            </Heading>
          )}
          {block.subheading === null ? null : (
            <p className={styles.subheading}>{block.subheading}</p>
          )}
          {block.href === null || block.linkLabel === null ? null : (
            <p className={styles.action}>
              <Link href={block.href} newWindow={block.newTab} variant="button">
                {block.linkLabel}
              </Link>
            </p>
          )}
        </div>
      ) : null}
    </div>
  )
}
