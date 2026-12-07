import { redirect } from 'next/navigation'
import type { DocumentViewServerProps, ListViewServerProps } from 'payload'

import { boardHref } from '@/admin/Announcements/announcements'

/**
 * The old boards and folders screens (Jason, 2026-12-03): everything about posts — choosing a
 * board, renaming or moving it, deleting it, renaming its folder — is on the Posts screen now, so
 * these addresses send the district there. A board's own address opens that board.
 *
 * In place of Payload's views rather than `admin.hidden`, which would answer an old link or
 * bookmark with "Not found". The collections, their REST API and their access are unchanged.
 */
const POSTS = '/admin/collections/posts'

/** `/admin/collections/post-boards` and `/admin/collections/post-folders`. */
export const ListToPostsScreen = (_props: ListViewServerProps) => redirect(POSTS)

/** A board's form opens the board on the Posts screen; a folder's, the Posts screen. */
export const DocumentToPostsScreen = ({ doc, routeSegments }: DocumentViewServerProps) => {
  const id = (doc as { id?: unknown } | undefined)?.id ?? routeSegments?.[2]
  const board = routeSegments?.[1] === 'post-boards' && id !== undefined && id !== 'create'
  redirect(board ? boardHref(String(id)) : POSTS)
}
