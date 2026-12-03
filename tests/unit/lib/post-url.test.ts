import { describe, expect, it } from 'vitest'

import { formatPostDate, postHref, postPath, toNewsItems } from '@/lib/post-url'

/**
 * Where an announcement lives (Jason, 2026-10-28): `/news/{slug}` on its HOME site. Shown on
 * another site's list because it is shared there, it links home — one address per announcement,
 * one cached page, one search result.
 */

describe('postPath', () => {
  it('is /news/{slug}', () => {
    expect(postPath('picture-day')).toBe('/news/picture-day')
  })
})

describe('postHref', () => {
  const post = { slug: 'picture-day', tenantId: '3', homeHostname: 'dd2.org' }

  it('on its own site: a site path, in the visitor’s language', () => {
    expect(postHref(post, { siteTenantId: '3', locale: 'en', serverUrl: '' })).toBe(
      '/news/picture-day',
    )
    expect(postHref(post, { siteTenantId: '3', locale: 'es', serverUrl: '' })).toBe(
      '/es/news/picture-day',
    )
  })

  it('shared to another site: its home site’s address, keeping the server’s scheme and port', () => {
    expect(
      postHref(
        { ...post, homeHostname: 'localhost' },
        { siteTenantId: '9', locale: 'en', serverUrl: 'http://localhost:3000' },
      ),
    ).toBe('http://localhost:3000/news/picture-day')
    expect(
      postHref(post, { siteTenantId: '9', locale: 'es', serverUrl: 'https://admin.dd2.org' }),
    ).toBe('https://dd2.org/news/picture-day')
  })

  it('shared, with no known home: no link rather than a guessed one', () => {
    expect(
      postHref({ ...post, homeHostname: null }, { siteTenantId: '9', locale: 'en', serverUrl: '' }),
    ).toBeNull()
  })
})

describe('formatPostDate', () => {
  it('reads as a date in the district’s time zone', () => {
    // 02:30 UTC on the 29th is still the 28th in South Carolina.
    expect(formatPostDate('2026-10-29T02:30:00.000Z', 'en')).toBe('October 28, 2026')
  })

  it('in the visitor’s language', () => {
    expect(formatPostDate('2026-10-28T15:00:00.000Z', 'es')).toBe('28 de octubre de 2026')
  })

  it('nothing for no date or a date that is not one', () => {
    expect(formatPostDate(null, 'en')).toBeNull()
    expect(formatPostDate('soon', 'en')).toBeNull()
  })

  /** A feed may show the time too, or the time alone (Jason, 2026-12-03). */
  it('with the time, in the district’s time zone', () => {
    // 18:30 UTC is 2:30 PM in South Carolina in October (EDT).
    const iso = '2026-10-28T18:30:00.000Z'
    expect(formatPostDate(iso, 'en', { date: true, time: true })).toBe(
      'October 28, 2026 at 2:30 PM',
    )
    expect(formatPostDate(iso, 'en', { date: false, time: true })).toBe('2:30 PM')
  })

  it('neither date nor time is nothing', () => {
    expect(
      formatPostDate('2026-10-28T18:30:00.000Z', 'en', { date: false, time: false }),
    ).toBeNull()
  })
})

describe('toNewsItems — a list of announcements, ready to render', () => {
  const para = (text: string) => ({
    kind: 'paragraph' as const,
    children: [{ kind: 'text' as const, text, marks: [] }],
  })
  const post = {
    id: '1',
    tenantId: '3',
    title: 'Picture day',
    slug: 'picture-day',
    excerpt: null,
    body: [para('Thursday, in the gym.')],
    publishedDate: '2026-10-28T15:00:00.000Z',
    boardId: '5',
    tagIds: [],
    image: null,
    homeHostname: 'a.localhost',
  }
  const where = { siteTenantId: '3', locale: 'en', serverUrl: 'http://localhost:3000' }

  it('a headline, its link, its date in words and as a machine date, and a summary', () => {
    expect(toNewsItems([post], where)).toEqual([
      {
        id: '1',
        title: 'Picture day',
        href: '/news/picture-day',
        date: { iso: '2026-10-28T15:00:00.000Z', label: 'October 28, 2026' },
        summary: 'Thursday, in the gym.',
        thumbnail: null,
      },
    ])
  })

  /**
   * A list's thumbnail (Jason, 2026-11-13) is decoration: the headline beside it already says
   * what the announcement is, so its alt text is empty, whatever the library says (WCAG 1.1.1).
   */
  it('an image is a thumbnail with empty alt text — the headline beside it says it', () => {
    const image = { src: '/gym.webp', width: 1600, height: 1067, alt: 'The gym', srcSet: 'x 400w' }
    expect(toNewsItems([{ ...post, image }], where)[0]!.thumbnail).toEqual({ ...image, alt: '' })
  })

  it('the editor’s summary wins over the first paragraph', () => {
    expect(toNewsItems([{ ...post, excerpt: 'Smile!' }], where)[0]!.summary).toBe('Smile!')
  })

  it('no date is no date line, not "Invalid Date"', () => {
    expect(toNewsItems([{ ...post, publishedDate: null }], where)[0]!.date).toBeNull()
  })

  /**
   * A feed's choices (Jason, 2026-12-03): each part of an announcement shown or not. What is not
   * shown is not in the item, so the renderer has nothing to decide.
   */
  describe('with a feed’s display choices', () => {
    const image = { src: '/gym.webp', width: 1600, height: 1067, alt: 'The gym', srcSet: 'x 400w' }
    const all = { title: true, date: true, time: false, summary: true, thumbnail: true, link: true }

    it('everything on but the time is what a list shows without choices', () => {
      expect(toNewsItems([{ ...post, image }], where, all)).toEqual(
        toNewsItems([{ ...post, image }], where),
      )
    })

    it('the time joins the date', () => {
      expect(toNewsItems([post], where, { ...all, time: true })[0]!.date).toEqual({
        iso: '2026-10-28T15:00:00.000Z',
        label: 'October 28, 2026 at 11:00 AM',
      })
    })

    it('no date and no time is no date line', () => {
      expect(toNewsItems([post], where, { ...all, date: false })[0]!.date).toBeNull()
    })

    it('no summary, no thumbnail', () => {
      const [item] = toNewsItems([{ ...post, image }], where, {
        ...all,
        summary: false,
        thumbnail: false,
      })
      expect(item!.summary).toBeNull()
      expect(item!.thumbnail).toBeNull()
    })

    it('a title not linked is plain text', () => {
      const [item] = toNewsItems([post], where, { ...all, link: false })
      expect(item!.title).toBe('Picture day')
      expect(item!.href).toBeNull()
    })

    /**
     * With no headline beside it, the image is no longer decoration: it keeps the library's alt
     * text, so a screen reader still hears what the announcement shows (WCAG 1.1.1).
     */
    it('no title: no headline and no link, and the thumbnail keeps its alt text', () => {
      const [item] = toNewsItems([{ ...post, image }], where, { ...all, title: false })
      expect(item!.title).toBeNull()
      expect(item!.href).toBeNull()
      expect(item!.thumbnail).toEqual(image)
    })
  })
})
