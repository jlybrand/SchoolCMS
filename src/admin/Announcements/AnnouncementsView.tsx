import { Button, Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { ListViewServerProps } from 'payload'

import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { pickedSite } from '@/admin/SitePicker/server'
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
  thumbnailSrc,
  wantsNewPost,
} from './announcements'
import { viewerBoardTree } from './announcements-data'
import { DeletePostButton } from './DeletePost'
import { MoveInList } from './MoveInList'
import styles from './Announcements.module.css'

/** The Posts screen's own address. */
const POSTS = '/admin/collections/posts'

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
 * Posts module (Jason, 2026-11-04). POSTS ONLY (Jason, 2026-12-07: "The Posts screen should be
 * limited to Posts functions"): folders and boards are chosen AND managed in the panel beside the
 * menu (Posts → All Posts / Boards, `BoardsPanel`), which stays docked beside this screen.
 * - No board chosen: ALL POSTS — every post the viewer can see, newest change first, with its site
 *   and board.
 * - A board chosen (`?board=`): that board's posts, with "New post" on it.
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
  const found = findBoard(tree, asked)
  const page = pageFromQuery(searchParams)

  type Row = {
    id: string | number
    title?: string | null
    _status?: string | null
    reviewState?: string | null
    publishedDate?: string | null
    updatedAt?: string | null
    board?: unknown
    heroImage?: unknown
  }
  const select = {
    title: true,
    // `_status` too: without it every post read as a draft, live ones included.
    _status: true,
    reviewState: true,
    publishedDate: true,
    updatedAt: true,
    board: true,
    heroImage: true,
  } as const

  /**
   * Each listed post's thumbnail (Jason, 2026-12-07), its library image read AS THE VIEWER in one
   * go: id → where its small size is.
   */
  const thumbnailsOf = async (posts: readonly Row[]): Promise<Map<string, string>> => {
    const ids = [...new Set(posts.flatMap((p) => relationshipIdOf(p.heroImage as never) ?? []))]
    if (ids.length === 0) return new Map()
    const { docs } = await payload.find({
      collection: 'resources',
      user,
      overrideAccess: false,
      depth: 0,
      pagination: false,
      where: { id: { in: ids } },
      // No `select`: a file's `url` and its sizes' are worked out on read, and a select drops them.
    })
    return new Map(
      docs.flatMap((doc) => {
        const src = thumbnailSrc(doc as Parameters<typeof thumbnailSrc>[0])
        return src ? [[String(doc.id), src] as const] : []
      }),
    )
  }

  const statusOf = (post: Row) => announcementStatus(post, audience)
  const deleteCell = (post: Row, after: string) => (
    // Delete, where the viewer may (Jason, 2026-12-02).
    <td>
      {canDeletePost({
        district,
        publishedDate: post.publishedDate,
        status: post._status,
        reviewState: post.reviewState,
      }) ? (
        <DeletePostButton
          after={after}
          id={String(post.id)}
          live={post._status === 'published'}
          title={post.title ?? ''}
        />
      ) : null}
    </td>
  )
  // The thumbnail, when there is one, before the title (Jason, 2026-12-07). `alt=""`: the title
  // beside it names the row, so the image would only be read twice.
  const titleCell = (post: Row, thumbnails: ReadonlyMap<string, string>) => {
    const src = thumbnails.get(relationshipIdOf(post.heroImage as never) ?? '')
    return (
      <td>
        <span className={styles.titleCell}>
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element -- a library file, any host
            <img alt="" className={styles.thumbnail} height={48} src={src} width={48} />
          ) : null}
          <Link href={`/admin/collections/posts/${post.id}`}>{post.title || 'Untitled post'}</Link>
        </span>
      </td>
    )
  }
  const when = (post: Row) => (post.updatedAt ? changed.format(new Date(post.updatedAt)) : '')
  const pager = (base: string, current: number, total: number) =>
    total > 1 ? (
      <p className={styles.pages}>
        {current > 1 ? <Link href={`${base}page=${current - 1}`}>Previous page</Link> : null}
        <span>
          Page {current} of {total}
        </span>
        {current < total ? <Link href={`${base}page=${current + 1}`}>Next page</Link> : null}
      </p>
    ) : null

  // A BOARD: its posts in the board's list order (ids only), this page's read AS THE VIEWER.
  if (asked && found) {
    const ordered = await boardPostsInListOrder(
      payload,
      asked,
      savedPostOrder(
        (
          (await payload.findByID({
            collection: 'post-boards',
            id: asked,
            depth: 0,
            user,
            overrideAccess: false,
            disableErrors: true,
            select: { postOrder: true },
          })) as { postOrder?: unknown } | null
        )?.postOrder,
      ),
    )
    const totalPages = Math.max(1, Math.ceil(ordered.length / PER_PAGE))
    const onPage = ordered.slice((page - 1) * PER_PAGE, page * PER_PAGE)
    const read: Row[] =
      onPage.length > 0
        ? (
            await payload.find({
              collection: 'posts',
              user,
              overrideAccess: false,
              draft: true,
              depth: 0,
              where: { id: { in: onPage } },
              pagination: false,
              select,
            })
          ).docs
        : []
    const place = new Map(onPage.map((id, index) => [id, index]))
    const docs = [...read].sort(
      (a, b) => (place.get(String(a.id)) ?? 0) - (place.get(String(b.id)) ?? 0),
    )
    const thumbnails = await thumbnailsOf(docs)
    const firstId = ordered[0]
    const lastId = ordered.at(-1)

    return (
      <Gutter>
        <div className={styles.view} id="announcements">
          <h1 className={styles.title}>Posts</h1>
          <section aria-labelledby="board-heading" className={styles.board}>
            <div className={styles.boardHeader}>
              <div>
                <p className={styles.where}>
                  <Link href={POSTS}>All Posts</Link> · {found.site}
                </p>
                <h2 className={styles.boardName} id="board-heading">
                  {found.folder} → {found.board}
                </h2>
              </div>
              <Button
                buttonStyle="primary"
                el="link"
                id="create-post"
                margin={false}
                to={newPostHref(asked)}
              >
                New post
              </Button>
            </div>

            {docs.length === 0 ? (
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
                    {docs.map((post) => (
                      <tr key={post.id}>
                        {titleCell(post, thumbnails)}
                        <td>{statusOf(post)}</td>
                        <td>{when(post)}</td>
                        {district ? (
                          <td>
                            <MoveInList
                              board={asked}
                              first={String(post.id) === firstId}
                              last={String(post.id) === lastId}
                              post={String(post.id)}
                              title={post.title ?? ''}
                            />
                          </td>
                        ) : null}
                        {deleteCell(post, boardHref(asked))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {pager(`${boardHref(asked)}&`, page, totalPages)}
              </>
            )}
          </section>
        </div>
      </Gutter>
    )
  }

  // A board in the address that the viewer cannot open: say so, and nothing else.
  if (asked) {
    return (
      <Gutter>
        <div className={styles.view} id="announcements">
          <h1 className={styles.title}>Posts</h1>
          <section aria-labelledby="board-heading" className={styles.board}>
            <h2 className={styles.boardName} id="board-heading">
              That board can’t be opened
            </h2>
            <p className={styles.muted}>
              It may have been removed, or it belongs to another school.{' '}
              <Link href={POSTS}>See All Posts</Link>.
            </p>
          </section>
        </div>
      </Gutter>
    )
  }

  // ALL POSTS: every post the viewer can see, newest change first; the picked site's, for the district
  // with one picked (Jason, 2026-12-16).
  const picked = district ? await pickedSite(tree) : null
  const all = await payload.find({
    collection: 'posts',
    user,
    overrideAccess: false,
    draft: true,
    depth: 0,
    sort: '-updatedAt',
    limit: PER_PAGE,
    page,
    ...(picked === null ? {} : { where: { tenant: { equals: picked } } }),
    select,
  })
  const docs = all.docs as Row[]
  const thumbnails = await thumbnailsOf(docs)
  const placeOf = (post: Row) => findBoard(tree, relationshipIdOf(post.board as never) ?? null)

  return (
    <Gutter>
      <div className={styles.view} id="announcements">
        <h1 className={styles.title}>Posts</h1>
        <section aria-labelledby="board-heading" className={styles.board}>
          <div className={styles.boardHeader}>
            <h2 className={styles.boardName} id="board-heading">
              All Posts{picked === null ? '' : ` — ${tree.find(({ id }) => id === picked)?.name}`}
            </h2>
            <Button
              buttonStyle="primary"
              el="link"
              id="create-post"
              margin={false}
              to={newPostHref()}
            >
              New post
            </Button>
          </div>

          {docs.length === 0 ? (
            <p className={styles.muted}>There are no posts yet.</p>
          ) : (
            <>
              <table className={styles.posts}>
                <thead>
                  <tr>
                    <th scope="col">Title</th>
                    {district ? <th scope="col">Site</th> : null}
                    <th scope="col">Board</th>
                    <th scope="col">Status</th>
                    <th scope="col">Last changed</th>
                    <th scope="col">
                      <span className={styles.visuallyHidden}>Delete</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {docs.map((post) => {
                    const at = placeOf(post)
                    const board = relationshipIdOf(post.board as never)
                    return (
                      <tr key={post.id}>
                        {titleCell(post, thumbnails)}
                        {district ? <td>{at?.site ?? ''}</td> : null}
                        <td>
                          {at && board ? <Link href={boardHref(board)}>{at.board}</Link> : ''}
                        </td>
                        <td>{statusOf(post)}</td>
                        <td>{when(post)}</td>
                        {deleteCell(post, page > 1 ? `${POSTS}?page=${page}` : POSTS)}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {pager(`${POSTS}?`, all.page ?? page, all.totalPages)}
            </>
          )}
        </section>
      </div>
    </Gutter>
  )
}
