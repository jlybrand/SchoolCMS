import { createLocalReq, type Payload, type TypedUser } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { movePostInList } from '@/collections/endpoints/board-order'
import { listPosts } from '@/content/posts'
import { getTenantByHostname } from '@/content/tenants'
import type { ContentContext } from '@/content/types'

import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

/**
 * A board's list order (Jason, 2026-12-03): the district moves a post up or down its board; the
 * order is kept on the board, never on the posts (they are versioned and reviewed). A feed set to
 * "list order" shows that order. Boards are the district's, so only the district arranges.
 */

let payload: Payload
let f: Fixtures

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

const asUser = async (user: TypedUser) => createLocalReq({ user }, payload)

const BODY = (text: string) => ({
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text }] }],
  },
})

let seq = 0
/** A fresh board on School A with three published posts, oldest first: [old, mid, new]. */
const boardWithPosts = async () => {
  seq += 1
  const stamp = `${Date.now()}-${seq}`
  const folder = await payload.create({
    collection: 'post-folders',
    data: { tenant: f.tenantA, name: `Order ${stamp}` } as never,
    overrideAccess: true,
  })
  const board = await payload.create({
    collection: 'post-boards',
    data: { tenant: f.tenantA, folder: folder.id, name: `Order ${stamp}` } as never,
    overrideAccess: true,
  })
  const day = 24 * 60 * 60 * 1000
  const post = async (title: string, daysAgo: number, status = 'published') =>
    String(
      (
        await payload.create({
          collection: 'posts',
          data: {
            tenant: f.tenantA,
            board: board.id,
            title: `${title} ${stamp}`,
            body: BODY(title),
            slug: `order-${title}-${stamp}`,
            visibility: 'public',
            publishedDate: new Date(Date.now() - daysAgo * day).toISOString(),
            _status: status,
          } as never,
          user: f.districtAdmin,
          overrideAccess: true,
        })
      ).id,
    )
  const old = await post('old', 30)
  const mid = await post('mid', 20)
  const fresh = await post('new', 10)
  return { board: String(board.id), old, mid, fresh, stamp, post }
}

const savedOrder = async (board: string) =>
  (
    (await payload.findByID({
      collection: 'post-boards',
      id: board,
      depth: 0,
      overrideAccess: true,
    })) as { postOrder?: unknown }
  ).postOrder

const ctxA = async (): Promise<ContentContext> => ({
  tenant: (await getTenantByHostname('a.localhost'))!,
  locale: 'en',
})

describe('movePostInList', () => {
  it('moves a post up: the whole board’s order is saved, newest first around it', async () => {
    const { board, old, mid, fresh } = await boardWithPosts()
    const result = await movePostInList(await asUser(f.districtAdmin), board, old, 'up')
    expect(result).toEqual({ ok: true, order: [fresh, old, mid] })
    expect(await savedOrder(board)).toEqual([fresh, old, mid])
  })

  it('moves a post down, from the saved order', async () => {
    const { board, old, mid, fresh } = await boardWithPosts()
    const req = await asUser(f.districtAdmin)
    await movePostInList(req, board, old, 'up')
    expect(await movePostInList(req, board, fresh, 'down')).toEqual({
      ok: true,
      order: [old, fresh, mid],
    })
  })

  it('a new post goes on top of an arranged board', async () => {
    const { board, old, mid, fresh, post } = await boardWithPosts()
    await movePostInList(await asUser(f.districtAdmin), board, old, 'up')
    const later = await post('later', 5)
    const result = await movePostInList(await asUser(f.districtAdmin), board, mid, 'up')
    expect(result).toEqual({ ok: true, order: [later, fresh, mid, old] })
  })

  it('a draft is in the board’s list too — the Posts screen lists it', async () => {
    const { board, old, mid, fresh, post } = await boardWithPosts()
    const draft = await post('draft', 1, 'draft')
    expect(await movePostInList(await asUser(f.districtAdmin), board, draft, 'down')).toEqual({
      ok: true,
      order: [fresh, draft, mid, old],
    })
  })

  it('a school manager cannot arrange — boards are the district’s', async () => {
    const { board, old } = await boardWithPosts()
    expect(await movePostInList(await asUser(f.managerA), board, old, 'up')).toEqual({
      ok: false,
      reason: 'forbidden',
    })
    expect(await savedOrder(board)).toBeFalsy()
  })

  it('a post not on the board, or a board that is not there: not found', async () => {
    const { board } = await boardWithPosts()
    const other = await boardWithPosts()
    const req = await asUser(f.districtAdmin)
    expect(await movePostInList(req, board, other.old, 'up')).toEqual({
      ok: false,
      reason: 'not-found',
    })
    expect(await movePostInList(req, '999999', other.old, 'up')).toEqual({
      ok: false,
      reason: 'not-found',
    })
  })
})

describe('listPosts in list order', () => {
  it('a feed by list order shows the board’s arranged order, featured or not', async () => {
    const { board, old, mid, fresh } = await boardWithPosts()
    const req = await asUser(f.districtAdmin)
    await movePostInList(req, board, old, 'up')
    await movePostInList(req, board, old, 'up')
    await payload.db.updateOne({
      collection: 'posts',
      where: { id: { equals: Number(fresh) } },
      data: { featuredUntil: new Date(Date.now() + 60 * 60 * 1000).toISOString() },
    })
    const ids = (await listPosts(await ctxA(), { boards: [board], order: 'list', limit: 10 })).map(
      (p) => p.id,
    )
    expect(ids).toEqual([old, fresh, mid])
  })

  it('takes the first of the order up to the count', async () => {
    const { board, old } = await boardWithPosts()
    await movePostInList(await asUser(f.districtAdmin), board, old, 'up')
    await movePostInList(await asUser(f.districtAdmin), board, old, 'up')
    const ids = (await listPosts(await ctxA(), { boards: [board], order: 'list', limit: 1 })).map(
      (p) => p.id,
    )
    expect(ids).toEqual([old])
  })

  it('a draft is never in a feed, wherever it sits in the order', async () => {
    const { board, post, stamp } = await boardWithPosts()
    await post('hidden', 1, 'draft')
    const titles = (
      await listPosts(await ctxA(), { boards: [board], order: 'list', limit: 10 })
    ).map((p) => p.title)
    expect(titles).not.toContain(`hidden ${stamp}`)
    expect(titles).toHaveLength(3)
  })
})
