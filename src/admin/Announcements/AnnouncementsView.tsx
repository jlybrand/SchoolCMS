import { Button, Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { ListViewServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'
import { boardPostsInListOrder } from '@/collections/endpoints/board-order'
import { savedPostOrder } from '@/lib/list-order'
import { DISTRICT_TIME_ZONE } from '@/lib/queue-age'

import {
  announcementStatus,
  boardFromQuery,
  boardHref,
  canDeletePost,
  findBoard,
  newPostHref,
  soleBoard,
  wantsNewPost,
} from './announcements'
import { viewerBoardTree } from './announcements-data'
import { DeletePostButton } from './DeletePost'
import { MoveInList } from './MoveInList'
import { OpenPanelButton } from '@/admin/Nav/OpenPanelButton'
import styles from './Announcements.module.css'

/** In list order, a page at a time — a board collects posts for years. */
const PER_PAGE = 25

const pageFromQuery = (query: unknown): number => {
  const page = (query as { page?: unknown } | undefined)?.page
  return typeof page === 'string' && /^[1-9]\d{0,4}$/.test(page) ? Number(page) : 1
}

const changed = new Intl.DateTimeFormat('en-US', {
  timeZone: DISTRICT_TIME_ZONE,
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})

/**
 * News and announcements (`/admin/collections/posts`), in place of Payload's flat list — Finalsite's
 * Posts module (Jason, 2026-11-04): a board's posts, with "New post" at the top right. The boards
 * themselves are chosen in the panel beside the menu (Posts → site → folder → board), which stays
 * open beside this screen (Jason, 2026-12-03: one list of boards, not a second copy here);
 * "Choose a board" opens it again.
 *
 * IN THE BOARD'S LIST ORDER (Jason, 2026-12-03): newest first until the district arranges it with
 * Move up / Move down (theirs only — boards are the district's); a post the order does not name
 * — new, or moved in — goes on top. A feed set to "list order" shows the same order.
 *
 * Everything is read AS THE VIEWER, so access decides what is listed: the district sees every
 * site; a school manager sees their own school's folders, boards and posts, and opens straight
 * onto their board if they have only one. "New announcement" opens its own screen on that board
 * (`NewPostView`, Jason 2026-12-02); "New board" is the district's.
 *
 */
export const AnnouncementsView = async ({ payload, user, searchParams }: ListViewServerProps) => {
  const viewer = user as AuthUser | null
  const district = isDistrictAdmin(viewer)
  const audience = sendsForApproval(viewer) ? 'school' : 'district'
  const asked = boardFromQuery(searchParams)
  // An old "Create post" address: New announcement has its own screen now (Jason, 2026-12-02).
  if (wantsNewPost(searchParams)) redirect(newPostHref(asked))

  const tree = await viewerBoardTree(payload, user)

  const selected = asked ?? soleBoard(tree)
  const found = findBoard(tree, selected)
  const page = pageFromQuery(searchParams)

  // The board's whole list in order (ids only), then this page's posts read AS THE VIEWER.
  const ordered =
    found && selected
      ? await boardPostsInListOrder(
          payload,
          selected,
          savedPostOrder(
            (
              (await payload.findByID({
                collection: 'post-boards',
                id: selected,
                depth: 0,
                user,
                overrideAccess: false,
                disableErrors: true,
                select: { postOrder: true },
              })) as { postOrder?: unknown } | null
            )?.postOrder,
          ),
        )
      : null
  const totalPages = ordered ? Math.max(1, Math.ceil(ordered.length / PER_PAGE)) : 1
  const onPage = ordered ? ordered.slice((page - 1) * PER_PAGE, page * PER_PAGE) : []
  const read =
    ordered && onPage.length > 0
      ? (
          await payload.find({
            collection: 'posts',
            user,
            overrideAccess: false,
            draft: true,
            depth: 0,
            where: { id: { in: onPage } },
            pagination: false,
            // `_status` too: without it every post read as a draft, live ones included.
            select: {
              title: true,
              _status: true,
              reviewState: true,
              publishedDate: true,
              updatedAt: true,
            },
          })
        ).docs
      : []
  const place = new Map(onPage.map((id, index) => [id, index]))
  const posts = ordered
    ? {
        docs: [...read].sort(
          (a, b) => (place.get(String(a.id)) ?? 0) - (place.get(String(b.id)) ?? 0),
        ),
        page,
        totalPages,
        hasPrevPage: page > 1,
        hasNextPage: page < totalPages,
      }
    : null
  const lastId = ordered?.at(-1)
  const firstId = ordered?.[0]

  return (
    <Gutter>
      <div className={styles.view} id="announcements">
        <h1 className={styles.title}>Posts</h1>

        <div className={styles.single}>
          <section aria-labelledby="board-heading" className={styles.board}>
            {found && selected && posts ? (
              <>
                <div className={styles.boardHeader}>
                  <div>
                    <p className={styles.where}>{found.site}</p>
                    <h2 className={styles.boardName} id="board-heading">
                      {found.folder} → {found.board}
                    </h2>
                  </div>
                  {/* Another board: the panel beside the menu, one list for every board. */}
                  <OpenPanelButton className={styles.choose} id="choose-board" kind="boards">
                    Choose a board
                  </OpenPanelButton>
                  <Button
                    buttonStyle="primary"
                    el="link"
                    id="create-post"
                    margin={false}
                    to={newPostHref(selected)}
                  >
                    New post
                  </Button>
                </div>

                {posts.docs.length === 0 ? (
                  <p className={styles.muted}>No posts on this board yet.</p>
                ) : (
                  <>
                    <table className={styles.posts}>
                      <thead>
                        <tr>
                          <th scope="col">Title</th>
                          <th scope="col">Status</th>
                          <th scope="col">Last changed</th>
                          {district ? <th scope="col">Order</th> : null}
                          <th scope="col">
                            <span className={styles.visuallyHidden}>Delete</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {posts.docs.map((post) => (
                          <tr key={post.id}>
                            <td>
                              <Link href={`/admin/collections/posts/${post.id}`}>
                                {post.title || 'Untitled post'}
                              </Link>
                            </td>
                            <td>{announcementStatus(post, audience)}</td>
                            <td>
                              {post.updatedAt ? changed.format(new Date(post.updatedAt)) : ''}
                            </td>
                            {district ? (
                              <td>
                                <MoveInList
                                  board={selected}
                                  first={String(post.id) === firstId}
                                  last={String(post.id) === lastId}
                                  post={String(post.id)}
                                  title={post.title ?? ''}
                                />
                              </td>
                            ) : null}
                            {/* Delete, where the viewer may (Jason, 2026-12-02). */}
                            <td>
                              {canDeletePost({
                                district,
                                publishedDate: post.publishedDate,
                                status: post._status,
                                reviewState: post.reviewState,
                              }) ? (
                                <DeletePostButton
                                  after={boardHref(selected)}
                                  id={String(post.id)}
                                  live={post._status === 'published'}
                                  title={post.title ?? ''}
                                />
                              ) : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {posts.totalPages > 1 ? (
                      <p className={styles.pages}>
                        {posts.hasPrevPage ? (
                          <Link href={`${boardHref(selected)}&page=${page - 1}`}>
                            Previous page
                          </Link>
                        ) : null}
                        <span>
                          Page {posts.page} of {posts.totalPages}
                        </span>
                        {posts.hasNextPage ? (
                          <Link href={`${boardHref(selected)}&page=${page + 1}`}>Next page</Link>
                        ) : null}
                      </p>
                    ) : null}
                  </>
                )}
              </>
            ) : (
              <>
                <h2 className={styles.boardName} id="board-heading">
                  {asked ? 'That board can’t be opened' : 'Choose a board'}
                </h2>
                <p className={styles.muted}>
                  {asked
                    ? 'It may have been removed, or it belongs to another school. Choose another board.'
                    : 'Choose a board to see its posts.'}
                </p>
                <p className={styles.startActions}>
                  <OpenPanelButton className={styles.choose} id="choose-board" kind="boards">
                    Choose a board
                  </OpenPanelButton>
                  <Button buttonStyle="primary" el="link" margin={false} to={newPostHref()}>
                    New post
                  </Button>
                </p>
                {tree.length === 0 ? (
                  <p className={styles.muted}>There are no boards yet.</p>
                ) : null}
              </>
            )}
          </section>
          {/* New board is in the panel; renaming and moving boards and folders is here. */}
          {district ? (
            <p className={styles.manage}>
              <Link href="/admin/collections/post-boards">Manage folders and boards</Link>
            </p>
          ) : null}
        </div>
      </div>
    </Gutter>
  )
}
