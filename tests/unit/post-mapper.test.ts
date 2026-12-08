import { describe, expect, it } from 'vitest'

import { toPost } from '@/content/post-mapper'

/**
 * The posts mapper (`03` §2, `02` §11) — a Payload `posts` row to a DD2 `Post`.
 *
 * Handed `unknown`. A row it cannot use is `null`, and the caller drops it: a feed with one
 * announcement missing is a smaller failure than a feed that does not render.
 */

const paragraph = (text: string) => ({
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text, format: 0 }] }],
  },
})

describe('toPost', () => {
  it('maps a complete row', () => {
    expect(
      toPost({
        id: 12,
        tenant: { id: 3, name: 'District' },
        title: ' Picture day ',
        slug: 'picture-day',
        excerpt: ' Wear a smile. ',
        body: paragraph('Thursday.'),
        publishedDate: '2026-10-01T12:00:00.000Z',
        board: { id: 5, name: 'News' },
        tags: [1, { id: 2, name: 'High' }, null],
        syndication: { scope: 'district-wide' },
        reviewState: 'submitted',
      }),
    ).toEqual({
      id: '12',
      tenantId: '3',
      title: 'Picture day',
      slug: 'picture-day',
      excerpt: 'Wear a smile.',
      body: [{ kind: 'paragraph', children: [{ kind: 'text', text: 'Thursday.', marks: [] }] }],
      publishedDate: '2026-10-01T12:00:00.000Z',
      boardId: '5',
      tagIds: ['1', '2'],
      image: null,
      // Filled by `listPosts`, which knows the tenants; the mapper does not.
      homeHostname: null,
    })
  })

  it('reads an empty or whitespace summary as none', () => {
    expect(toPost({ id: 1, tenant: 3, title: 'T', slug: 't', excerpt: '  ' })?.excerpt).toBeNull()
  })

  it('a missing body is an empty one; a missing date or board is null; no tags is none', () => {
    expect(toPost({ id: 1, tenant: 3, title: 'T', slug: 't' })).toMatchObject({
      body: [],
      publishedDate: null,
      boardId: null,
      tagIds: [],
    })
  })

  /**
   * The announcement's image (Jason, 2026-11-13): a library file, by id. The content layer reads
   * the files and hands them over by id, so the mapper stays pure.
   */
  describe('its image', () => {
    const gym = { src: '/gym.webp', width: 1600, height: 1067, alt: 'The gym', srcSet: '' }
    const images = new Map([['12', gym]])

    it('is the library file it names, as a bare id or a populated row', () => {
      const row = { id: 1, tenant: 3, title: 'T', slug: 't' }
      expect(toPost({ ...row, heroImage: 12 }, undefined, images)?.image).toEqual(gym)
      expect(toPost({ ...row, heroImage: { id: 12 } }, undefined, images)?.image).toEqual(gym)
    })

    it('none chosen, or a file that is gone or is not an image: no image', () => {
      const row = { id: 1, tenant: 3, title: 'T', slug: 't' }
      expect(toPost(row, undefined, images)?.image).toBeNull()
      expect(toPost({ ...row, heroImage: null }, undefined, images)?.image).toBeNull()
      expect(toPost({ ...row, heroImage: 99 }, undefined, images)?.image).toBeNull()
    })
  })

  it.each([
    ['no id', { tenant: 3, title: 'T', slug: 't' }],
    ['no tenant', { id: 1, title: 'T', slug: 't' }],
    ['no title', { id: 1, tenant: 3, title: ' ', slug: 't' }],
    ['no slug', { id: 1, tenant: 3, title: 'T' }],
    ['not an object', 'post'],
  ])('drops a row with %s', (_label, row) => {
    expect(toPost(row)).toBeNull()
  })
})

/**
 * A post that SENDS READERS TO A PAGE (Jason, 2026-12-08): the mapper names the page's address on
 * the post's own site, from the same paths the body's page links use.
 */
describe('toPost — sending readers to a page', () => {
  const paths = new Map([['40', '/about/lunch-menu']])

  it('names the page’s address', () => {
    expect(
      toPost(
        { id: 1, tenant: 3, title: 'Menu', slug: 'menu', linkMode: 'redirect', linkTarget: 40 },
        paths,
      )?.sendsReadersTo,
    ).toEqual({ path: '/about/lunch-menu' })
  })

  it('reads a populated page as its id', () => {
    expect(
      toPost(
        {
          id: 1,
          tenant: 3,
          title: 'Menu',
          slug: 'menu',
          linkMode: 'redirect',
          linkTarget: { id: 40, title: 'Lunch menu' },
        },
        paths,
      )?.sendsReadersTo,
    ).toEqual({ path: '/about/lunch-menu' })
  })

  it('has no address when the page is not live here (or no paths were read): the post 404s', () => {
    expect(
      toPost(
        { id: 1, tenant: 3, title: 'Menu', slug: 'menu', linkMode: 'redirect', linkTarget: 41 },
        paths,
      )?.sendsReadersTo,
    ).toEqual({ path: null })
    expect(
      toPost({
        id: 1,
        tenant: 3,
        title: 'Menu',
        slug: 'menu',
        linkMode: 'redirect',
        linkTarget: 40,
      })?.sendsReadersTo,
    ).toEqual({ path: null })
  })

  it('is absent on a post showing its own words, whatever page was left chosen', () => {
    const post = toPost(
      { id: 1, tenant: 3, title: 'Menu', slug: 'menu', linkMode: 'none', linkTarget: 40 },
      paths,
    )
    expect(post).not.toHaveProperty('sendsReadersTo')
  })
})
