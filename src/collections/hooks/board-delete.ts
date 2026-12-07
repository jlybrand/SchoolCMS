import { APIError, type CollectionBeforeDeleteHook } from 'payload'

/**
 * Deleting boards and folders (Jason, 2026-12-03). Every post sits on exactly one board, and every
 * board in one folder, so a board that has posts — published or not — cannot be deleted, and a
 * folder that has boards cannot either. Refused here, in the hook, so no route gets round it: the
 * Posts screen, REST, GraphQL, or a script with access overridden. The refusal says what to do.
 *
 * Deleting a SITE removes its boards and then its folders (`tenant-delete.ts`) only once it has no
 * posts left, so neither rule stands in its way.
 */

const refusal = (what: string, count: number, one: string, many: string): string =>
  `${what} has ${count} ${count === 1 ? one : many}. Move or delete ${count === 1 ? 'it' : 'them'} first.`

export const refuseDeletingBoardWithPosts: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'posts',
    where: { board: { equals: id } },
    overrideAccess: true,
    req,
  })
  if (totalDocs > 0) {
    // Public, so its own words reach the screen's toast (as `schoolDeletesOnlyNeverLive`).
    throw new APIError(refusal('This board', totalDocs, 'post', 'posts'), 409, null, true)
  }
}

export const refuseDeletingFolderWithBoards: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'post-boards',
    where: { folder: { equals: id } },
    overrideAccess: true,
    req,
  })
  if (totalDocs > 0) {
    throw new APIError(refusal('This folder', totalDocs, 'board', 'boards'), 409, null, true)
  }
}
