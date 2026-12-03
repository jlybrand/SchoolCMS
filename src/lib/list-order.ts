/**
 * A board's list order (Jason, 2026-12-03). Pure.
 *
 * The district arranges a board's posts with Move up / Move down on the Posts screen; a feed set
 * to "list order" shows them that way. The order is kept ON THE BOARD (`post-boards.postOrder`) as
 * post ids, so arranging never writes a post — posts are versioned and reviewed; a board is not.
 *
 * A post the order does not name — new, or moved in from another board — goes on TOP, newest
 * first: a new post is never buried under an arranged board.
 */

export type Orderable = { id: string; boardId: string; publishedDate: string | null }

export type MoveDirection = 'up' | 'down'

/** A board's saved order, as stored (`post-boards.postOrder`): post ids, anything else dropped. */
export const savedPostOrder = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []

/** Newest first; no date as oldest; then the higher id, so equal dates never swap between reads. */
const newestFirst = (a: Orderable, b: Orderable): number => {
  const byDate = (b.publishedDate ?? '').localeCompare(a.publishedDate ?? '')
  if (byDate !== 0) return byDate
  return Number(b.id) - Number(a.id) || b.id.localeCompare(a.id)
}

/**
 * `posts` in list order: those their board's order does not name first (newest first), then the
 * named ones by their place in it. Posts from several boards interleave by place — each board's
 * first, then each board's second — keeping every board's own order; a tie is newest first.
 */
export const inListOrder = <T extends Orderable>(
  posts: readonly T[],
  orders: ReadonlyMap<string, readonly string[]>,
): T[] => {
  // Its place in its OWN board's order: a post moved away may still be named in the old one's.
  const placeOf = (post: T): number | undefined => {
    const index = orders.get(post.boardId)?.indexOf(post.id) ?? -1
    return index === -1 ? undefined : index
  }

  return [...posts].sort((a, b) => {
    const pa = placeOf(a)
    const pb = placeOf(b)
    if (pa === undefined && pb !== undefined) return -1
    if (pb === undefined && pa !== undefined) return 1
    if (pa !== undefined && pb !== undefined && pa !== pb) return pa - pb
    return newestFirst(a, b)
  })
}

/** `ids` with `id` swapped one place up or down; unchanged at either end; null if absent. */
export const moveInList = (
  ids: readonly string[],
  id: string,
  direction: MoveDirection,
): string[] | null => {
  const from = ids.indexOf(id)
  if (from === -1) return null
  const to = direction === 'up' ? from - 1 : from + 1
  const next = [...ids]
  if (to < 0 || to >= next.length) return next
  ;[next[from], next[to]] = [next[to]!, next[from]!]
  return next
}
