import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { getPostBySlug } from '@/content/posts'
import type { ContentContext } from '@/content/types'
import { slugify } from '@/lib/slug'

import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

const emptyBody = () => ({
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Body.' }] }],
  },
})

/**
 * A post's address over the real stack (Jason, 2026-12-02): `/news/<folder>/<board>/<headline>`,
 * made once when the post is created, kept when the headline or board changes, numbered on its
 * last part when taken; and the post found by it.
 */

let payload: Payload
let f: Fixtures
let folderAndBoard: string

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
  const board = (await payload.findByID({
    collection: 'post-boards',
    id: f.boardA,
    depth: 1,
    overrideAccess: true,
  })) as { name: string; folder: { name: string } }
  folderAndBoard = `${slugify(board.folder.name)}/${slugify(board.name)}`
}, 120_000)

const ctx = (): ContentContext => ({
  tenant: {
    id: String(f.tenantA),
    slug: 'a',
    name: 'School A',
    hostname: 'a.localhost',
    type: 'school',
  },
  locale: 'en',
})

const create = (title: string, extra: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'posts',
    data: {
      tenant: f.tenantA,
      board: f.boardA,
      title,
      visibility: 'public',
      body: emptyBody(),
      _status: 'draft',
      ...extra,
    } as never,
    draft: extra._status !== 'published',
    user: f.districtAdmin,
    overrideAccess: false,
  })

describe('a new post’s address', () => {
  it('is its folder, board and headline', async () => {
    const post = await create('Picture day!')
    try {
      expect(post.slug).toBe(`${folderAndBoard}/picture-day`)
    } finally {
      await payload.delete({ collection: 'posts', id: post.id, overrideAccess: true })
    }
  })

  it('is numbered on its last part when taken', async () => {
    const one = await create('Book fair')
    const two = await create('Book fair')
    try {
      expect(two.slug).toBe(`${folderAndBoard}/book-fair-2`)
    } finally {
      for (const p of [one, two])
        await payload.delete({ collection: 'posts', id: p.id, overrideAccess: true })
    }
  })

  it('stays put when the headline changes', async () => {
    const post = await create('Spring concert')
    try {
      const after = await payload.update({
        collection: 'posts',
        id: post.id,
        data: { title: 'Spring concert — moved to May' } as never,
        draft: true,
        overrideAccess: true,
      })
      expect(after.slug).toBe(`${folderAndBoard}/spring-concert`)
    } finally {
      await payload.delete({ collection: 'posts', id: post.id, overrideAccess: true })
    }
  })

  it('keeps an address typed by hand, made address-safe', async () => {
    const post = await create('Anything', { slug: ' Clubs / Chess Club ' })
    try {
      expect(post.slug).toBe('clubs/chess-club')
    } finally {
      await payload.delete({ collection: 'posts', id: post.id, overrideAccess: true })
    }
  })

  it('finds the published post by its whole address', async () => {
    const post = await create('Field day', { _status: 'published' })
    try {
      const found = await getPostBySlug(ctx(), `${folderAndBoard}/field-day`)
      expect(found?.id).toBe(String(post.id))
    } finally {
      await payload.delete({ collection: 'posts', id: post.id, overrideAccess: true })
    }
  })
})
