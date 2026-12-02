import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { boardFromQuery, boardHref, newPostStep } from '@/admin/Announcements/announcements'
import { viewerBoardTree } from '@/admin/Announcements/announcements-data'
import { newBoardHref } from '@/admin/Boards/new-board'

import { NewPostForm } from './NewPostForm'
import { boardById } from './school-data'
import styles from './SchoolPlane.module.css'

/**
 * New announcement (`/admin/new-post`) — THE BOARD COMES FIRST (Jason, 2026-12-02).
 *
 * Started on a board ("New announcement" in the side menu or on the announcements screen), it
 * shows only that board — site, folder and board named at the top — and asks for the headline.
 * Started anywhere else ("Post an announcement", the action menu), it asks "Which board is it
 * for?" first; one board skips the question. Nothing exists until the headline is entered.
 *
 * The board question is a plain GET form: a radio per board, grouped by site and folder, and
 * "Next" — it works with no script and lands on the address the board's own link would.
 */
export const NewPostView = async ({ initPageResult, searchParams }: AdminViewServerProps) => {
  const { req } = initPageResult
  const user = req.user as AuthUser | null
  if (!user) redirect('/admin/login')

  const district = isDistrictAdmin(user)
  const asked = boardFromQuery(searchParams)
  const picked = (searchParams as { picked?: unknown } | undefined)?.picked === '1'
  const tree = await viewerBoardTree(req.payload, user)
  const step = newPostStep(tree, asked)

  if (step.step === 'headline') {
    const board = await boardById(req.payload, user, step.board.id)
    return (
      <Gutter>
        <div className={styles.view} id="new-post">
          <p className={styles.back}>
            <Link href={boardHref(step.board.id)}>Back to {step.board.board}</Link>
          </p>
          <h1 className={styles.title}>New post</h1>
          <p className={styles.boardPath} id="new-post-board">
            {step.board.site} · {step.board.folder} → {step.board.board}
          </p>
          {board ? <NewPostForm boards={[board]} focusOnOpen /> : null}
        </div>
      </Gutter>
    )
  }

  return (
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
              <p>
                <Link href={newBoardHref()}>New board</Link>
              </p>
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
    </Gutter>
  )
}
