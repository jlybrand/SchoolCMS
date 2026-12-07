import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

/**
 * Deleting boards and folders (Jason, 2026-12-03). A board that has posts cannot be deleted — not
 * from the Posts screen, not over REST, not by any route — because every post sits on exactly one
 * board. The same rule one level up: a folder that still has boards cannot be deleted. Each
 * refusal says what to do first. An empty board or folder goes.
 */

let payload: Payload
let f: Fixtures

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

const BODY = {
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Words.' }] }],
  },
}

let seq = 0
const folderAndBoard = async () => {
  seq += 1
  const stamp = `${Date.now()}-${seq}`
  const folder = await payload.create({
    collection: 'post-folders',
    data: { tenant: f.tenantA, name: `Folder ${stamp}` } as never,
    overrideAccess: true,
  })
  const board = await payload.create({
    collection: 'post-boards',
    data: { tenant: f.tenantA, folder: folder.id, name: `Board ${stamp}` } as never,
    overrideAccess: true,
  })
  return { folder: folder.id, board: board.id, stamp }
}

const postOn = (board: number | string, stamp: string, status: 'draft' | 'published') =>
  payload.create({
    collection: 'posts',
    data: {
      tenant: f.tenantA,
      board,
      title: `On the board ${stamp}`,
      body: BODY,
      slug: `on-the-board-${status}-${stamp}`,
      visibility: 'public',
      _status: status,
    } as never,
    user: f.districtAdmin,
    overrideAccess: true,
  })

const deleteAsDistrict = (collection: 'post-boards' | 'post-folders', id: number | string) =>
  payload.delete({ collection, id, user: f.districtAdmin, overrideAccess: false })

const exists = async (collection: 'post-boards' | 'post-folders', id: number | string) =>
  (await payload.findByID({ collection, id, overrideAccess: true, disableErrors: true })) !== null

describe('deleting a board', () => {
  it('a board with a post cannot be deleted, and says to move or delete its posts first', async () => {
    const { board, stamp } = await folderAndBoard()
    await postOn(board, stamp, 'published')
    await expect(deleteAsDistrict('post-boards', board)).rejects.toThrow(
      /has 1 post\. Move or delete it first/,
    )
    expect(await exists('post-boards', board)).toBe(true)
  })

  it('a post never published counts too — and the count is named', async () => {
    const { board, stamp } = await folderAndBoard()
    await postOn(board, `${stamp}-a`, 'draft')
    await postOn(board, `${stamp}-b`, 'published')
    await expect(deleteAsDistrict('post-boards', board)).rejects.toThrow(
      /has 2 posts\. Move or delete them first/,
    )
  })

  it('the refusal holds even overriding access — no route around it', async () => {
    const { board, stamp } = await folderAndBoard()
    await postOn(board, stamp, 'draft')
    await expect(
      payload.delete({ collection: 'post-boards', id: board, overrideAccess: true }),
    ).rejects.toThrow(/Move or delete it first/)
  })

  it('an empty board is deleted', async () => {
    const { board } = await folderAndBoard()
    await deleteAsDistrict('post-boards', board)
    expect(await exists('post-boards', board)).toBe(false)
  })
})

describe('deleting a folder', () => {
  it('a folder with a board cannot be deleted, and says to move or delete its boards first', async () => {
    const { folder, board } = await folderAndBoard()
    await expect(deleteAsDistrict('post-folders', folder)).rejects.toThrow(
      /has 1 board\. Move or delete it first/,
    )
    expect(await exists('post-folders', folder)).toBe(true)
    expect(await exists('post-boards', board)).toBe(true)
  })

  it('an empty folder is deleted', async () => {
    const { folder, board } = await folderAndBoard()
    await deleteAsDistrict('post-boards', board)
    await deleteAsDistrict('post-folders', folder)
    expect(await exists('post-folders', folder)).toBe(false)
  })
})
