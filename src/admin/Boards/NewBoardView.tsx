import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import styles from '@/admin/SchoolPlane/SchoolPlane.module.css'

import { boardTree } from './board-tree'
import { siteFromQuery } from './new-board'
import { NewBoardForm } from './NewBoardForm'

/**
 * New board (`/admin/new-board`, Jason, 2026-12-02) — district only; a school manager is sent
 * home, as from the boards screen. Reached from "New board" in the side menu's board list and on
 * the announcements screen.
 *
 * The site first — named in the address, otherwise asked, as a plain GET form. Then `NewBoardForm`: one of the site's folders or a new one, and the name.
 */
export const NewBoardView = async ({ initPageResult, searchParams }: AdminViewServerProps) => {
  const { req } = initPageResult
  const user = req.user as AuthUser | null
  if (!isDistrictAdmin(user)) redirect('/admin')

  const asViewer = { user, overrideAccess: false, depth: 0, pagination: false } as const
  const [tenants, folders, boards] = await Promise.all([
    req.payload.find({ collection: 'tenants', ...asViewer, select: { name: true } }),
    req.payload.find({ collection: 'post-folders', ...asViewer }),
    req.payload.find({ collection: 'post-boards', ...asViewer }),
  ])
  const tree = boardTree(tenants.docs, folders.docs, boards.docs).filter((s) => s.id !== 'unfiled')
  const asked = siteFromQuery(searchParams)
  const query = searchParams as { picked?: unknown } | undefined
  const site = asked === null ? null : (tree.find((s) => s.id === asked) ?? null)
  const picked = query?.picked === '1'

  return (
    <Gutter>
      <div className={styles.view} id="new-board">
        <p className={styles.back}>
          <Link href="/admin/collections/posts">Back to posts</Link>
        </p>
        <h1 className={styles.title}>New board</h1>

        {site ? (
          <>
            <p className={styles.boardPath} id="new-board-site">
              {site.name} · <Link href="/admin/new-board">Choose another site</Link>
            </p>
            <NewBoardForm site={site} tree={tree} />
          </>
        ) : (
          <form action="/admin/new-board" className={styles.form} method="get">
            <input name="picked" type="hidden" value="1" />
            <fieldset
              aria-describedby={picked ? 'new-board-site-error' : undefined}
              className={styles.field}
            >
              <legend className={styles.label}>Which site is it for?</legend>
              {picked ? (
                <p className={styles.error} id="new-board-site-error">
                  Choose a site.
                </p>
              ) : null}
              {tree.map((s) => (
                <div className={styles.choice} key={s.id}>
                  <input id={`new-board-site-${s.id}`} name="site" type="radio" value={s.id} />
                  <label htmlFor={`new-board-site-${s.id}`}>
                    <span className={styles.choiceLabel}>{s.name}</span>
                  </label>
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
