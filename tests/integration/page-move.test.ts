import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { moveRequest, pageTree } from '@/admin/SitePages/site-pages'

import { getTestPayload, isDenied, seed, type Fixtures } from '../helpers/payload'

/**
 * MOVING A PAGE from the Pages panel (Jason, 2026-12-16), through real Payload with the write the panel
 * sends (`moveRequest`): a move changes where a page sits and nothing else about it.
 */
let payload: Payload
let f: Fixtures
let n = 0

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

const make = async (title: string, parent: number | null = null, live = true) => {
  n += 1
  const { id } = await payload.create({
    collection: 'pages',
    data: {
      tenant: f.tenantA,
      title,
      slug: `move-${n}`,
      visibility: 'public',
      parent,
      _status: live ? 'published' : 'draft',
    } as never,
    draft: !live,
    user: f.districtAdmin,
    overrideAccess: false,
  })
  return id
}
const read = (id: number, draft: boolean) =>
  payload.findByID({ collection: 'pages', id, draft, depth: 0, overrideAccess: true })

/** As the panel does it: from the newest versions and what is on the site. */
const move = async (id: number, to: number | null) => {
  const [newest, live] = await Promise.all([read(id, true), read(id, false)])
  const [node] = pageTree(
    [{ ...newest, parent: null } as never],
    new Set(live._status === 'published' ? [String(id)] : []),
  )
  const { query, data } = moveRequest(node!, to === null ? '' : String(to))
  return payload.update({
    collection: 'pages',
    id,
    data: data as never,
    draft: query.includes('draft=true'),
    user: f.districtAdmin,
    overrideAccess: false,
  })
}

describe('moving a page', () => {
  it('a live page moves on the site at once, and stays live', async () => {
    const [to, id] = [await make('Families'), await make('Lunch')]
    await move(id, to)
    expect(await read(id, false)).toMatchObject({
      parent: to,
      _status: 'published',
      title: 'Lunch',
    })
    await move(id, null)
    expect(await read(id, false)).toMatchObject({ parent: null, _status: 'published' })
  })

  it('one with changes not published: the site keeps what it has until they are', async () => {
    const [to, id] = [await make('About'), await make('Staff')]
    await payload.update({
      collection: 'pages',
      id,
      data: { title: 'Staff, rewritten' },
      draft: true,
      user: f.districtAdmin,
      overrideAccess: false,
    })
    await move(id, to)
    expect(await read(id, false)).toMatchObject({
      parent: null,
      _status: 'published',
      title: 'Staff',
    })
    expect(await read(id, true)).toMatchObject({ parent: to, title: 'Staff, rewritten' })
  })

  it('a page not live yet is not published by moving it', async () => {
    const [to, id] = [await make('Clubs'), await make('Chess', null, false)]
    await move(id, to)
    expect(await read(id, true)).toMatchObject({ parent: to, _status: 'draft' })
  })

  it('never under itself or its own child pages', async () => {
    const top = await make('Academics')
    const child = await make('Math', top)
    const under = await make('Algebra', child)
    for (const to of [top, child, under]) expect(await isDenied(() => move(top, to))).toBe(true)
    expect((await read(top, false)).parent).toBeNull()
  })

  it('never onto another page’s address, the top level included', async () => {
    const [first, parent] = [await make('Bus'), await make('Getting here')]
    const same = await make('Bus routes', parent)
    await payload.update({
      collection: 'pages',
      id: same,
      data: { slug: (await read(first, false)).slug, _status: 'published' } as never,
      user: f.districtAdmin,
      overrideAccess: false,
    })
    expect(await isDenied(() => move(same, null))).toBe(true)
    expect((await read(same, false)).parent).toBe(parent)
  })
})

describe('a school manager adds a child page (Jason, 2026-12-16)', () => {
  const add = (parent: number, tenant = f.tenantA) =>
    payload.create({
      collection: 'pages',
      data: { tenant, title: `Child ${(n += 1)}`, parent, _status: 'draft' } as never,
      draft: true,
      user: f.managerA,
      overrideAccess: false,
    })

  it('under a page of their own school, not published', async () => {
    const parent = await make('Families')
    expect(await read((await add(parent)).id, true)).toMatchObject({ parent, _status: 'draft' })
  })

  it('never under another school’s page: not added there, nor moved there, by anyone', async () => {
    expect(await isDenied(() => add(f.publishedPageB))).toBe(true)
    const own = await make('Ours', null, false)
    for (const user of [f.managerA, f.districtAdmin])
      expect(
        await isDenied(() =>
          payload.update({
            collection: 'pages',
            id: own,
            data: { parent: f.publishedPageB } as never,
            draft: true,
            user,
            overrideAccess: false,
          }),
        ),
      ).toBe(true)
  })
})
