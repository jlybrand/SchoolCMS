import { Heading } from '@/components/Heading'
import type { HeadingLevel } from '@/components/Heading'
import { VisuallyHidden } from '@/components/VisuallyHidden'
import type { ResolvedPrincipalMessageBlock } from '@/content/types'
import { ui } from '@/lib/request-ui'

import styles from './PrincipalMessage.module.css'

/**
 * The Leader's message (Jason, 2026-12-14; Bold Plus) — a school's principal, or on the district's
 * site the superintendent (Jason, 2026-12-15) — meant to STAND OUT, not to look like the
 * School leaders section: a band in the school's color with a photo showing through it.
 *
 * THE BAND'S COLOR (`--brand-overlay`, derived per site in `brandFillTokens`) is the school's
 * color 80% see-through, deepened only as far as WHITE words (Jason, 2026-12-14: "text should be
 * white") read 4.5:1 whatever the photo — navy and maroon as they are, a green or a gold a deeper
 * shade. With no photo, the same veil over white. The photo is decoration (`alt=""`); so is the
 * leader's portrait, whose name is written beside it.
 *
 * THE LEADER comes from the site's administrators list (`leadTitleOf`) — none, and
 * the message stands alone. The button is white with its words in the band's color over white —
 * the same blend, the same 4.5:1.
 */
export type PrincipalMessageProps = {
  readonly block: ResolvedPrincipalMessageBlock
  readonly baseLevel: HeadingLevel
}

export const PrincipalMessage = ({ block, baseLevel }: PrincipalMessageProps) => {
  const words = ui()
  const headingId = `${block.id}-heading`
  const { leader, background } = block
  return (
    <section
      aria-labelledby={headingId}
      className={styles.band}
      data-full-band={block.width === 'full' ? '' : undefined}
      data-photo={background ? '' : undefined}
      data-width={block.width}
    >
      {background ? (
        // eslint-disable-next-line @next/next/no-img-element -- library files, sized by srcSet
        <img
          alt=""
          className={styles.photo}
          decoding="async"
          loading="lazy"
          sizes="(min-width: 75rem) 30rem, 40vw"
          src={background.src}
          srcSet={background.srcSet}
        />
      ) : null}
      <div className={styles.content} data-portrait={leader?.photo ? '' : undefined}>
        {leader?.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- library files, sized by srcSet
          <img
            alt=""
            className={styles.portrait}
            decoding="async"
            loading="lazy"
            sizes="14rem"
            src={leader.photo.src}
            srcSet={leader.photo.srcSet}
          />
        ) : null}
        <div className={styles.words}>
          <Heading id={headingId} level={baseLevel}>
            {block.heading ??
              (block.leads === 'district' ? words.superintendentMessage : words.principalMessage)}
          </Heading>
          {block.message.map((paragraph, i) => (
            <p className={styles.paragraph} key={i}>
              {paragraph}
            </p>
          ))}
          {leader ? (
            <p className={styles.signature}>
              <span className={styles.name}>{leader.name}</span>
              {leader.title ? <span>{leader.title}</span> : null}
            </p>
          ) : null}
          {block.href && block.linkLabel ? (
            <p className={styles.action}>
              <a
                className={styles.button}
                href={block.href}
                {...(block.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                {block.linkLabel}
                {block.newTab ? <VisuallyHidden> ({words.opensInNewWindow})</VisuallyHidden> : null}
              </a>
            </p>
          ) : null}
        </div>
      </div>
    </section>
  )
}
