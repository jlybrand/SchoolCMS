import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { relationshipIdOf } from '@/access/predicates'

import { getTestPayload, isDenied, seed, type Fixtures } from '../helpers/payload'

/**
 * The post toolbar's Duplicate and Move over the real stack (Jason, 2026-12-02).
 *
 * DUPLICATE: a draft copy on the same board with the same words — and a fresh start: never
 * published, no dates, nothing waiting, a new numbered address. So a school manager may delete
 * their own copy, and the copy never claims a history it does not have.
 *
 * MOVE: another board of the post's OWN site only; another site's board is refused, by the hook
 * that refuses it on any save (`boardIsThisSchools`).
 */

let payload: Payload
let f: Fixtures

const body = () => ({
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Bring a coat.' }] }],
  },
})

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

const livePost = async () =>
  payload.create({
    collection: 'posts',
    data: {
      tenant: f.tenantA,
      board: f.boardA,
      title: 'Field trip',
      visibility: 'public',
      body: body(),
      excerpt: 'Wear boots.',
      _status: 'published',
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    } as never,
    user: f.districtAdmin,
    overrideAccess: false,
  })

describe('duplicating a post', () => {
  it('is a fresh draft with the same words, on the same board, at a new address', async () => {
    const original = await livePost()
    const copy = await payload.duplicate({
      collection: 'posts',
      id: original.id,
      draft: true,
      user: f.managerA,
      overrideAccess: false,
    })
    try {
      const stored = await payload.findByID({
        collection: 'posts',
        id: copy.id,
        draft: true,
        overrideAccess: true,
      })
      // Marked a clone, in its headline and its address (Jason, 2026-12-02).
      expect(stored.title).toBe('Field trip (clone)')
      expect(stored.excerpt).toBe('Wear boots.')
      expect(relationshipIdOf(stored.board as never)).toBe(String(f.boardA))
      expect(stored._status).toBe('draft')
      expect(stored.publishedDate ?? null).toBeNull()
      expect(stored.expiresAt ?? null).toBeNull()
      // Nothing waiting: a school's copy starts as their own draft, being edited.
      expect(['editing', null, undefined]).toContain(stored.reviewState)
      expect(stored.slug).toBe(`${original.slug}-clone`)
      // Never live, so the school manager who made it may delete it.
      await payload.delete({
        collection: 'posts',
        id: copy.id,
        user: f.managerA,
        overrideAccess: false,
      })
    } finally {
      await payload
        .delete({ collection: 'posts', id: copy.id, overrideAccess: true })
        .catch(() => undefined)
      await payload.delete({ collection: 'posts', id: original.id, overrideAccess: true })
    }
  })

  /** The district may write the dates, so the copy must be told to start without them. */
  it('the district’s copy starts fresh too — no publish date, no dates', async () => {
    const original = await livePost()
    const copy = await payload.duplicate({
      collection: 'posts',
      id: original.id,
      draft: true,
      user: f.districtAdmin,
      overrideAccess: false,
    })
    try {
      const stored = await payload.findByID({
        collection: 'posts',
        id: copy.id,
        draft: true,
        overrideAccess: true,
      })
      expect(stored._status).toBe('draft')
      expect(stored.publishedDate ?? null).toBeNull()
      expect(stored.expiresAt ?? null).toBeNull()
      expect(stored.publishAt ?? null).toBeNull()
      expect(stored.featuredUntil ?? null).toBeNull()
      expect(stored.slug).toMatch(/\/field-trip(-\d+)?-clone(-\d+)?$/)
    } finally {
      await payload.delete({ collection: 'posts', id: copy.id, overrideAccess: true })
      await payload.delete({ collection: 'posts', id: original.id, overrideAccess: true })
    }
  })

  it('a school manager cannot duplicate another school’s post', async () => {
    const b = await payload.create({
      collection: 'posts',
      data: {
        tenant: f.tenantB,
        board: f.boardB,
        title: 'Not yours',
        visibility: 'public',
        body: body(),
        _status: 'draft',
      } as never,
      draft: true,
      overrideAccess: true,
    })
    try {
      expect(
        await isDenied(() =>
          payload.duplicate({
            collection: 'posts',
            id: b.id,
            draft: true,
            user: f.managerA,
            overrideAccess: false,
          }),
        ),
      ).toBe(true)
    } finally {
      await payload.delete({ collection: 'posts', id: b.id, overrideAccess: true })
    }
  })
})

describe('moving a post', () => {
  it('is refused onto another site’s board', async () => {
    const post = await livePost()
    try {
      expect(
        await isDenied(() =>
          payload.update({
            collection: 'posts',
            id: post.id,
            data: { board: f.boardB } as never,
            draft: true,
            user: f.managerA,
            overrideAccess: false,
          }),
        ),
      ).toBe(true)
    } finally {
      await payload.delete({ collection: 'posts', id: post.id, overrideAccess: true })
    }
  })
})
