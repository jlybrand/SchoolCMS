import type { FeedShow, ImageAsset, Locale, Post } from '@/content/types'
import { DEFAULT_LOCALE, localizedPath } from '@/lib/locales'
import { DISTRICT_TIME_ZONE } from '@/lib/queue-age'
import { publicUrlFor } from '@/lib/review-emails'
import { excerptOf } from '@/lib/seo'

/**
 * Where an announcement lives, and how its date reads (Jason, 2026-10-28).
 *
 * `/news/{slug}` on its HOME site, and only there. A site it is shared with lists it and links
 * home: one address per announcement means one cached page, one search result, and no clash
 * with a school's own post of the same slug.
 *
 * Pure.
 */

/** The site path of an announcement on its home site. */
export const postPath = (slug: string): string => `/news/${slug}`

/** The site path of the announcement list. */
export const NEWS_PATH = '/news'

/**
 * The link to an announcement from a page of `siteTenantId`.
 *
 * Its own site: a site path in the visitor's language. Another site's: its home site's address,
 * built as the approval email builds one (`publicUrlFor` keeps the server URL's scheme and
 * port, so it works on a developer's machine too), in the default language — whether the home
 * site offers the visitor's is not known here. No home hostname: no link, never a guess.
 */
export const postHref = (
  post: { slug: string; tenantId: string; homeHostname: string | null },
  { siteTenantId, locale, serverUrl }: { siteTenantId: string; locale: Locale; serverUrl: string },
): string | null => {
  if (post.tenantId === siteTenantId) return localizedPath(postPath(post.slug), locale)
  if (!post.homeHostname) return null
  return publicUrlFor(
    serverUrl,
    post.homeHostname,
    localizedPath(postPath(post.slug), DEFAULT_LOCALE),
  )
}

/**
 * The date as a reader says it, in the district's time zone. Null for none or not a date.
 *
 * A feed may add the time, or show the time alone (Jason, 2026-12-03); neither is null.
 */
export const formatPostDate = (
  iso: string | null,
  locale: Locale,
  { date = true, time = false }: { date?: boolean; time?: boolean } = {},
): string | null => {
  if (!iso || (!date && !time)) return null
  const when = new Date(iso)
  if (Number.isNaN(when.getTime())) return null
  return new Intl.DateTimeFormat(locale, {
    ...(date ? { dateStyle: 'long' as const } : {}),
    ...(time ? { timeStyle: 'short' as const } : {}),
    timeZone: DISTRICT_TIME_ZONE,
  }).format(when)
}

/** What a list shows of each announcement when nobody chose: everything but the time. */
const SHOW_ALL: FeedShow = {
  title: true,
  date: true,
  time: false,
  summary: true,
  thumbnail: true,
  link: true,
}

/** One announcement as a list shows it. Everything already decided; the component only renders. */
export type NewsItem = {
  id: string
  /** Null when a feed shows no titles (Jason, 2026-12-03): the item has no headline. */
  title: string | null
  /**
   * Null when there is no address to link to (a shared post whose home is not known), or when a
   * feed does not link its titles.
   */
  href: string | null
  date: { iso: string; label: string } | null
  /** The editor's summary, else the first paragraph, else none. */
  summary: string | null
  /**
   * The announcement's image as a thumbnail, with EMPTY alt text: the headline beside it already
   * says what it is (Jason, 2026-11-13; WCAG 1.1.1). With no headline it keeps its library alt
   * text (2026-12-03). Null when it has none, or the feed shows no thumbnails.
   */
  thumbnail: ImageAsset | null
}

export const toNewsItems = (
  posts: readonly Post[],
  where: { siteTenantId: string; locale: Locale; serverUrl: string },
  show: FeedShow = SHOW_ALL,
): NewsItem[] =>
  posts.map((post) => {
    const label = formatPostDate(post.publishedDate, where.locale, show)
    return {
      id: post.id,
      title: show.title ? post.title : null,
      href: show.title && show.link ? postHref(post, where) : null,
      date: label && post.publishedDate ? { iso: post.publishedDate, label } : null,
      summary: show.summary ? (post.excerpt ?? excerptOf(post.body)) : null,
      // With no headline beside it the image says what the post shows: it keeps its alt text.
      thumbnail:
        show.thumbnail && post.image
          ? { ...post.image, alt: show.title ? '' : post.image.alt }
          : null,
    }
  })
