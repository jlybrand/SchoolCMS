import type { Endpoint, Payload, PayloadRequest } from 'payload'

import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { inListOrder, moveInList, savedPostOrder, type MoveDirection } from '@/lib/list-order'

/**
 * `POST /api/post-boards/:id/move` — Move up / Move down on a board's posts (Jason, 2026-12-03).
 *
 * The order is the BOARD's (`postOrder`, post ids), so arranging never writes a post: posts are
 * versioned and go through review; a board is neither. Boards are the district's, so only the
 * district arranges — checked here, and again by the board's own update access on the write.
 *
 * The order saved is the board's WHOLE list as the Posts screen shows it (drafts included), with
 * the one post moved: what the district sees is what is kept, and a feed shows the published ones
 * in that order. A post the saved order does not name goes on top (`inListOrder`).
 */

export type MoveResult =
  { ok: true; order: string[] } | { ok: false; reason: 'forbidden' | 'not-found' }

/** Every post on `board`, drafts included, in its list order — the Posts screen's order. */
export const boardPostsInListOrder = async (
  payload: Payload,
  board: string,
  saved: readonly string[],
  req?: PayloadRequest,
): Promise<string[]> => {
  const { docs } = await payload.find({
    collection: 'posts',
    where: { board: { equals: board } },
    draft: true,
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { publishedDate: true },
    ...(req ? { req } : {}),
  })
  return inListOrder(
    docs.map((doc) => ({
      id: String(doc.id),
      boardId: board,
      publishedDate: typeof doc.publishedDate === 'string' ? doc.publishedDate : null,
    })),
    new Map([[board, saved]]),
  ).map((post) => post.id)
}

export const movePostInList = async (
  req: PayloadRequest,
  board: string,
  post: string,
  direction: MoveDirection,
): Promise<MoveResult> => {
  if (!isDistrictAdmin(req.user as AuthUser | null)) return { ok: false, reason: 'forbidden' }

  const found = await req.payload.findByID({
    collection: 'post-boards',
    id: board,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    req,
  })
  if (!found) return { ok: false, reason: 'not-found' }

  const current = await boardPostsInListOrder(
    req.payload,
    String(found.id),
    savedPostOrder((found as { postOrder?: unknown }).postOrder),
    req,
  )
  const order = moveInList(current, post, direction)
  if (!order) return { ok: false, reason: 'not-found' }

  await req.payload.update({
    collection: 'post-boards',
    id: found.id,
    data: { postOrder: order },
    depth: 0,
    overrideAccess: false,
    user: req.user,
    req,
  })
  return { ok: true, order }
}

const STATUS = { forbidden: 403, 'not-found': 404 } as const

export const moveInListEndpoint: Endpoint = {
  path: '/:id/move',
  method: 'post',
  handler: async (req) => {
    const body = (await req.json?.().catch(() => null)) as {
      post?: unknown
      direction?: unknown
    } | null
    const post = relationshipIdOf(body?.post as never)
    const direction = body?.direction
    if (post === null || (direction !== 'up' && direction !== 'down')) {
      return Response.json(
        { errors: [{ message: 'Say which post, and up or down.' }] },
        { status: 400 },
      )
    }
    const result = await movePostInList(req, String(req.routeParams?.id), post, direction)
    if (result.ok) return Response.json(result)
    return Response.json(
      {
        errors: [
          {
            message:
              result.reason === 'forbidden'
                ? 'Only the district arranges a board’s posts.'
                : 'That post is not on this board any more. Reload the page.',
          },
        ],
      },
      { status: STATUS[result.reason] },
    )
  },
}
