import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { inPayloadFrame } from '@/admin/frame'
import {
  boardFromQuery,
  createPostFormHref,
  newPostStep,
} from '@/admin/Announcements/announcements'
import { viewerBoardTree } from '@/admin/Announcements/announcements-data'

import { OpenPostForm } from './OpenPostForm'
import styles from './SchoolPlane.module.css'

/**
 * New announcement (`/admin/new-post`) — THE BOARD COMES FIRST (Jason, 2026-12-02).
 *
 * Started on a board ("New post" in the side menu or on the posts screen), it opens the post's
 * own form on that board — the headline and the words together, the post created on its first
 * save (Jason, 2026-12-02). Started anywhere else ("Add a post", the action menu), it asks "Which
 * board is it for?" first; one board skips the question.
 *
 * The board question is a plain GET form: a radio per board, grouped by site and folder, and
 * "Next" — it works with no script and lands on the address the board's own link would.
 */
export const NewPostView = async (props: AdminViewServerProps) => {
  const { initPageResult, searchParams } = props
  const { req } = initPageResult
  const user = req.user as AuthUser | null
  if (!user) redirect('/admin/login')

  const district = isDistrictAdmin(user)
  const asked = boardFromQuery(searchParams)
  const picked = (searchParams as { picked?: unknown } | undefined)?.picked === '1'
  const tree = await viewerBoardTree(req.payload, user)
  const step = newPostStep(tree, asked)

  // The board is known: the post's own form, headline and words together (Jason, 2026-12-02),
  // once the tenant box holds the board's site (`OpenPostForm` says why).
  if (step.step === 'write') {
    const { id } = step.board
    const site = tree.find((s) => s.folders.some((f) => f.boards.some((b) => b.id === id)))
    return (
      <Gutter>
        <div className={styles.view} id="new-post">
          <h1 className={styles.title}>New post</h1>
          <OpenPostForm href={createPostFormHref(id)} site={site?.id ?? ''} />
        </div>
      </Gutter>
    )
  }

  return inPayloadFrame(
    props,
    <Gutter>
      <div className={styles.view} id="new-post">
        <p className={styles.back}>
          <Link href="/admin/collections/posts">Back to posts</Link>
        </p>
        <h1 className={styles.title}>New post</h1>

        {step.step === 'none' ? (
          <>
            <p className={styles.empty}>There are no boards to post on yet.</p>
            {district ? (
              // Boards are added from a folder's ⋯ in the Posts panel (Jason, 2026-12-07).
              <p>Add one from Posts → Boards in the menu: a folder’s ⋯ has “Add a board”.</p>
            ) : (
              <p>Ask the district team to make a board for your school.</p>
            )}
          </>
        ) : (
          <form action="/admin/new-post" className={styles.form} method="get">
            <input name="picked" type="hidden" value="1" />
            <fieldset
              aria-describedby={step.refused || picked ? 'new-post-board-error' : undefined}
              className={styles.field}
            >
              <legend className={styles.label}>Which board is it for?</legend>
              {step.refused || picked ? (
                <p className={styles.error} id="new-post-board-error">
                  {step.refused
                    ? 'That board can’t be opened. It may have been removed. Choose one of these.'
                    : 'Choose a board.'}
                </p>
              ) : null}
              {step.tree.map((site) => (
                <div className={styles.boardSite} key={site.id}>
                  {/* Every site has a "News": the site and folder name each group. */}
                  {district ? <p className={styles.boardSiteName}>{site.name}</p> : null}
                  {site.folders.map((folder) => (
                    <div className={styles.boardFolder} key={folder.id}>
                      <p className={styles.boardFolderName}>{folder.name}</p>
                      {folder.boards.map((board) => (
                        <div className={styles.choice} key={board.id}>
                          <input
                            id={`new-post-board-${board.id}`}
                            name="board"
                            type="radio"
                            value={board.id}
                          />
                          <label htmlFor={`new-post-board-${board.id}`}>
                            <span className={styles.choiceLabel}>{board.name}</span>
                            <span className={styles.visuallyHidden}>
                              {' '}
                              — {district ? `${site.name} · ` : ''}
                              {folder.name}
                            </span>
                          </label>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              ))}
            </fieldset>
            <button className={styles.button} type="submit">
              Next
            </button>
          </form>
        )}
      </div>
    </Gutter>,
  )
}
