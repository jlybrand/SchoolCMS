'use client'

import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'

import type { ImageAsset } from '@/content/types'
import { VisuallyHidden } from '@/components/VisuallyHidden'
import { fillUi } from '@/lib/ui-strings'

import styles from './Hero.module.css'

/**
 * A hero's photos, clicked through (Jason, 2026-12-14; Bold Plus). NOTHING MOVES ON ITS OWN, so
 * there is no pause control to need (2.2.2). Previous and next go round; a screen reader hears
 * "Photo 2 of 3" as it changes, from a polite region. Without a script the first photo shows and
 * the buttons do nothing — the page still works.
 *
 * Every photo is in the page, the hidden ones `hidden` and lazy, so only the one on screen loads.
 * The words come in the page's language from the server (Phase 7 PR 2b).
 */
export type HeroPhotosProps = {
  readonly images: readonly ImageAsset[]
  readonly sizes: string
  readonly labels: {
    readonly photos: string
    readonly previous: string
    readonly next: string
    /** "Photo {n} of {total}", in the page's language; the numbers are put in here. */
    readonly position: string
  }
}

export const HeroPhotos = ({ images, sizes, labels }: HeroPhotosProps) => {
  const [shown, setShown] = useState(0)
  const go = (step: number) => setShown((n) => (n + step + images.length) % images.length)
  return (
    <section aria-label={labels.photos} aria-roledescription="carousel" className={styles.photos}>
      {images.map((image, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- library files, sized by srcSet
        <img
          alt={image.alt}
          className={styles.image}
          decoding="async"
          fetchPriority={i === 0 ? 'high' : undefined}
          height={image.height ?? undefined}
          hidden={i !== shown}
          key={image.src}
          loading={i === 0 ? undefined : 'lazy'}
          sizes={sizes}
          src={image.src}
          srcSet={image.srcSet}
          width={image.width ?? undefined}
        />
      ))}
      <div aria-live="polite">
        <VisuallyHidden>
          {fillUi(labels.position, { n: shown + 1, total: images.length })}
        </VisuallyHidden>
      </div>
      <div className={styles.controls}>
        <button
          aria-label={labels.previous}
          className={styles.control}
          onClick={() => go(-1)}
          type="button"
        >
          <ChevronLeft aria-hidden="true" className={styles.controlIcon} focusable="false" />
        </button>
        <button
          aria-label={labels.next}
          className={styles.control}
          onClick={() => go(1)}
          type="button"
        >
          <ChevronRight aria-hidden="true" className={styles.controlIcon} focusable="false" />
        </button>
      </div>
    </section>
  )
}
