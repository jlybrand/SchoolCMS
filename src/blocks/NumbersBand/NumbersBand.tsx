import { Heading } from '@/components/Heading'
import type { HeadingLevel } from '@/components/Heading'
import { SiteIcon } from '@/components/SiteIcon'
import type { ResolvedNumbersBandBlock } from '@/content/types'
import { ui } from '@/lib/request-ui'

import styles from './NumbersBand.module.css'

/**
 * The numbers band (Jason, 2026-12-15; Bold Plus): the site's figures, from its Site settings, on an
 * edge-to-edge band in its color — each with an icon if it has one. Last on a page, it meets the
 * footer (`globals.css`).
 *
 * A PHOTO BEHIND IT, under the same veil as the Leader's message (`--brand-overlay`): the site's color
 * deepened only as far as WHITE words read 4.5:1 whatever the photo. It is decoration (`alt=""`).
 */
export type NumbersBandProps = {
  readonly block: ResolvedNumbersBandBlock
  readonly baseLevel: HeadingLevel
}

export const NumbersBand = ({ block, baseLevel }: NumbersBandProps) => {
  const headingId = `${block.id}-heading`
  const { background } = block
  return (
    <section
      aria-labelledby={headingId}
      className={styles.band}
      data-full-band={block.width === 'contained' ? undefined : ''}
      data-height={block.height}
      data-width={block.width}
    >
      {background ? (
        // eslint-disable-next-line @next/next/no-img-element -- library files, sized by srcSet
        <img
          alt=""
          className={styles.photo}
          decoding="async"
          loading="lazy"
          sizes="100vw"
          src={background.src}
          srcSet={background.srcSet}
        />
      ) : null}
      <Heading id={headingId} level={baseLevel}>
        {block.heading ?? ui().byTheNumbers}
      </Heading>
      <ul className={styles.figures}>
        {block.figures.map((figure) => (
          <li className={styles.figure} key={figure.id}>
            {figure.icon ? (
              <span className={styles.icon}>
                <SiteIcon name={figure.icon} />
              </span>
            ) : null}
            <span className={styles.value}>{figure.value}</span>{' '}
            <span className={styles.label}>{figure.label}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
