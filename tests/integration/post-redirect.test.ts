import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { getPostBySlug, listPostPaths } from '@/content/posts'
import type { ContentContext } from '@/content/types'
import { postPath } from '@/lib/post-url'

import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

/**
 * A post that SENDS READERS TO A PAGE (Jason, 2026-12-08), over the real stack: a page on the
 * post's own site only — refused on save, not just in the picker — chosen by a school manager
 * too and sent for approval, needing no words; on the site it resolves to the page's address and
 * leaves the sitemap. The rules are unit-tested (`post-hooks.test.ts`); this proves the wiring.
 */

let payload: Payload
let f: Fixtures

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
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

const words = {
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text: 'On the page.' }] }],
  },
}

let seq = 0
const unique = (stem: string) => `${stem}-${Date.now()}-${(seq += 1)}`

/** A published, public page, as the district makes it. */
const page = async (tenant: number, data: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'pages',
    data: {
      tenant,
      title: 'Lunch menu',
      slug: unique('lunch-menu'),
      layout: [{ blockType: 'richText', content: words }],
      visibility: 'public',
      _status: 'published',
      ...data,
    } as never,
    user: f.districtAdmin as never,
    overrideAccess: true,
  })

/** A post on School A that sends readers to `linkTarget`, written by `user`. */
const sendingPost = (linkTarget: unknown, user: unknown, extra: Record<string, unknown> = {}) =>
  payload.create({
    collection: 'posts',
    data: {
      tenant: f.tenantA,
      board: f.boardA,
      title: 'This week’s menu',
      slug: unique('menu'),
      visibility: 'public',
      linkMode: 'redirect',
      linkTarget,
      ...extra,
    } as never,
    draft: user !== f.districtAdmin,
    user: user as never,
    overrideAccess: user === f.districtAdmin,
  })

describe('a page on the post’s own site only', () => {
  it('REFUSES another school’s page — on save, whoever writes it', async () => {
    const theirs = await page(f.tenantB)
    await expect(sendingPost(theirs.id, f.managerA)).rejects.toThrow()
    await expect(
      sendingPost(theirs.id, f.districtAdmin, { _status: 'published' }),
    ).rejects.toThrow()
  })

  it('a school manager sends one to their own page for approval, with no words', async () => {
    const mine = await page(f.tenantA)
    const created = (await sendingPost(mine.id, f.managerA)) as { id: number }
    const sent = await payload.update({
      collection: 'posts',
      id: created.id,
      data: { reviewState: 'submitted' } as never,
      draft: true,
      user: f.managerA as never,
      overrideAccess: false,
    })
    expect((sent as { reviewState?: unknown }).reviewState).toBe('submitted')
  })

  it('sent with no page chosen: refused, on the page field', async () => {
    const created = (await sendingPost(null, f.managerA)) as { id: number }
    const caught = await payload
      .update({
        collection: 'posts',
        id: created.id,
        data: { reviewState: 'submitted' } as never,
        draft: true,
        user: f.managerA as never,
        overrideAccess: false,
      })
      .then(
        () => null,
        (error: unknown) => error,
      )
    // The local API's message is Payload's "invalid field"; the field and its words are the data.
    const [first] = (caught as { data?: { errors?: { path: string; message: string }[] } })?.data
      ?.errors ?? [{ path: '', message: '' }]
    expect(first).toMatchObject({ path: 'linkTarget' })
    expect(first!.message).toMatch(/choose the page/i)
  })
})

describe('on the site', () => {
  it('a published post names its page’s address, and leaves the sitemap', async () => {
    const target = await page(f.tenantA)
    const post = (await sendingPost(target.id, f.districtAdmin, { _status: 'published' })) as {
      slug: string
    }

    const shown = await getPostBySlug(ctx(), post.slug)
    expect(shown?.sendsReadersTo).toEqual({ path: `/${(target as { slug: string }).slug}` })
    expect(await listPostPaths(ctx())).not.toContain(postPath(post.slug))
  })

  it('a page that is not live: the post has no address to send readers to', async () => {
    const draft = await page(f.tenantA, { _status: 'draft' })
    const post = (await sendingPost(draft.id, f.districtAdmin, { _status: 'published' })) as {
      slug: string
    }
    expect((await getPostBySlug(ctx(), post.slug))?.sendsReadersTo).toEqual({ path: null })
  })
})
