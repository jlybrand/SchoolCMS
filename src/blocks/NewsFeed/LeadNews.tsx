import { ArrowRight } from 'lucide-react'

import { Heading } from '@/components/Heading'
import type { HeadingLevel } from '@/components/Heading'
import { Link } from '@/components/Link'
import type { NewsItem } from '@/lib/post-url'
import { ui } from '@/lib/request-ui'

import styles from './LeadNews.module.css'

/**
 * A news feed as a LEAD STORY (Bold Plus, Jason 2026-12-10/14): the first post large — its
 * picture, date, headline and summary — and the next two stacked beside it, in the centred 1200px
 * column, "More news" beside the heading. ON A PHONE the lead alone, then a full-width "More
 * news" button (Jason, 2026-12-10). By the room it has (a container query), so a Columns column
 * counts as a phone.
 *
 * Information, not tiles: flat cards on the page's slate (detail rule 1); the arrow only on More
 * news, which goes somewhere new (rule 5). Pictures keep EMPTY alt — the headline says what they
 * are (`NewsItem.thumbnail`). Headlines are one level below the section's heading, as `NewsList`'s.
 */
export type LeadNewsProps = {
  readonly items: readonly NewsItem[]
  readonly moreHref: string
  /** The section's heading, already a `Heading`, or null; its level is `level - 1`. */
  readonly heading: React.ReactNode
  /** The headlines' level. */
  readonly level: HeadingLevel
}

/** The lead's picture is up to two thirds of 1200px; the others a third. */
const LEAD_SIZES = '(min-width: 75rem) 50rem, 100vw'
const SIDE_SIZES = '(min-width: 75rem) 25rem, 50vw'

const Story = ({
  item,
  level,
  lead,
}: {
  readonly item: NewsItem
  readonly level: HeadingLevel
  readonly lead: boolean
}) => (
  <article className={styles.story} data-lead={lead || undefined}>
    {item.thumbnail ? (
      // eslint-disable-next-line @next/next/no-img-element -- library files, sized by srcSet
      <img
        alt={item.thumbnail.alt}
        className={styles.picture}
        decoding="async"
        height={item.thumbnail.height ?? undefined}
        loading="lazy"
        sizes={lead ? LEAD_SIZES : SIDE_SIZES}
        src={item.thumbnail.src}
        srcSet={item.thumbnail.srcSet}
        width={item.thumbnail.width ?? undefined}
      />
    ) : null}
    <div className={styles.words}>
      {item.date ? (
        <p className={styles.date}>
          <time dateTime={item.date.iso}>{item.date.label}</time>
        </p>
      ) : null}
      {item.title === null ? null : (
        <Heading level={level} size={lead ? 'xl' : 'lg'}>
          {item.href ? <Link href={item.href}>{item.title}</Link> : item.title}
        </Heading>
      )}
      {lead && item.summary ? <p className={styles.summary}>{item.summary}</p> : null}
    </div>
  </article>
)

export const LeadNews = ({ items, moreHref, heading, level }: LeadNewsProps) => {
  const [lead, ...rest] = items
  if (!lead) return null
  const side = rest.slice(0, 2)
  const more = ui().moreNews
  return (
    <div className={styles.feed}>
      <div className={styles.head}>
        {heading}
        <p className={styles.headMore}>
          <Link href={moreHref}>{more}</Link>
        </p>
      </div>
      <div className={styles.stories} data-side={side.length > 0 || undefined}>
        <Story item={lead} lead level={level} />
        {side.length > 0 ? (
          <div className={styles.side}>
            {side.map((item) => (
              <Story item={item} key={item.id} lead={false} level={level} />
            ))}
          </div>
        ) : null}
      </div>
      <p className={styles.phoneMore}>
        <Link href={moreHref} variant="button">
          {more}
          <ArrowRight aria-hidden="true" className={styles.arrow} focusable="false" />
        </Link>
      </p>
    </div>
  )
}
