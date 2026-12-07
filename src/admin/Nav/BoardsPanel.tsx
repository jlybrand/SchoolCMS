'use client'

import { toast, useConfig } from '@payloadcms/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'

import {
  boardHref,
  checkBoardInFolder,
  checkBoardMove,
  checkBoardRename,
  checkFolderRename,
  checkNewFolder,
  newPostHref,
} from '@/admin/Announcements/announcements'
import dialogs from '@/admin/Announcements/PostToolbar.module.css'
import type { BoardNode, FolderNode, SiteNode } from '@/admin/Boards/board-tree'

import styles from './BoardsPanel.module.css'
import nav from './Nav.module.css'

/**
 * The Boards level of the Posts panel (Jason, 2026-12-07: "The Posts screen should be limited to
 * Posts functions; same for Folders and Boards"). Every folder and its boards, by site, empty
 * folders too; a board is a LINK to its posts (the panel stays docked beside them — `onStay`).
 *
 * Folders and boards are managed HERE, each from its ⋯ button, which opens a dialog of what can be
 * done to it:
 * - a folder (the district's): Add a board · Settings (its name) · Delete
 * - a board: Move to a new folder · Add a post · Settings (its name) · Delete — a school manager's
 *   ⋯ offers only Add a post (boards are the district's).
 * "Add a folder" above the list is the district's.
 *
 * Delete is refused while a folder has boards or a board has posts: the dialog says so and offers
 * only Close (a board's posts are counted when its Delete opens). The server refuses it on every
 * route anyway (`board-delete.ts`); a refusal from there is shown in its own words.
 *
 * Native `<dialog>`s, NOT portalled: inside the panel, so the panel's Escape and click-outside
 * see them as its own (`ActionMenuLinks`). Focus moves in, Escape closes, the page behind is
 * inert, and focus goes back to the ⋯ that opened it — or to the panel's heading when what it
 * belonged to was deleted. The pure checks (`checkNewFolder` …) answer first, in the dialog's words.
 */

type Target =
  | { kind: 'folder'; site: SiteNode; folder: FolderNode }
  | { kind: 'board'; site: SiteNode; folder: FolderNode; board: BoardNode }

type Open =
  | { view: 'addFolder' }
  | { view: 'menu' | 'addBoard' | 'settings' | 'delete' | 'move'; target: Target }

/** An id as Payload stores it: a numeric relationship given a string is refused. */
const asId = (id: string): number | string => (/^\d+$/.test(id) ? Number(id) : id)

/** The server's own sentence — a field's, else the error's — or a plain one. */
const messageOf = (body: unknown, fallback: string): string => {
  const first = (
    body as { errors?: { message?: unknown; data?: { errors?: { message?: unknown }[] } }[] } | null
  )?.errors?.[0]
  const field = first?.data?.errors?.[0]?.message
  if (typeof field === 'string' && field.trim() !== '') return field
  return typeof first?.message === 'string' && first.message.trim() !== ''
    ? first.message
    : fallback
}

const moreId = (target: Target): string =>
  target.kind === 'folder' ? `more-folder-${target.folder.id}` : `more-board-${target.board.id}`

const ADD_FOLDER_ID = 'boards-add-folder'
const TITLE_ID = 'site-flyout-title'

const Dialog = ({
  id,
  heading,
  children,
  onClose,
}: {
  id: string
  heading: string
  children: ReactNode
  onClose: () => void
}) => {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      aria-labelledby={`${id}-heading`}
      className={dialogs.dialog}
      id={id}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      ref={ref}
    >
      <h2 className={dialogs.heading} id={`${id}-heading`}>
        {heading}
      </h2>
      {children}
    </dialog>
  )
}

export const BoardsPanel = ({
  tree,
  allSites,
  district,
  currentBoard,
  onStay,
  onLeave,
  onChanged,
}: {
  /** What the panel lists: the sites that have folders, each folder with its boards. */
  tree: readonly SiteNode[]
  /** Every site the viewer has, folders or not — Add a folder's choice. */
  allSites: readonly SiteNode[]
  district: boolean
  currentBoard: string | null
  onStay: () => void
  onLeave: () => void
  /** Something was added, renamed, moved or deleted: read the lists again. */
  onChanged: () => void
}) => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const router = useRouter()
  const [open, setOpen] = useState<Open | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [moveChoice, setMoveChoice] = useState('')
  /** A board's posts, counted when its Delete opens; null while counting. */
  const [postCount, setPostCount] = useState<number | null>(null)
  /** Where focus goes once the dialog has left the page. */
  const returnTo = useRef<string | null>(null)

  // After the dialog is gone: while a modal dialog is open nothing behind it can take focus.
  useEffect(() => {
    if (open !== null || returnTo.current === null) return
    ;(document.getElementById(returnTo.current) ?? document.getElementById(TITLE_ID))?.focus()
    returnTo.current = null
  }, [open])

  const show = (next: Open) => {
    setError(null)
    setBusy(false)
    setMoveChoice('')
    setPostCount(null)
    setOpen(next)
  }
  const close = (focus?: string) => {
    returnTo.current =
      focus ?? (open && 'target' in open ? moreId(open.target) : open ? ADD_FOLDER_ID : null)
    setOpen(null)
    setError(null)
    setBusy(false)
  }

  // A board's Delete: count its posts first, so the dialog can say whether it can go.
  const countingFor = open?.view === 'delete' && open.target.kind === 'board' ? open.target : null
  const countingId = countingFor?.kind === 'board' ? countingFor.board.id : null
  useEffect(() => {
    if (countingId === null) return
    let live = true
    const query = new URLSearchParams([
      ['where[board][equals]', countingId],
      ['limit', '1'],
      ['depth', '0'],
      ['select[title]', 'true'],
    ])
    fetch(`${api}/posts?${query.toString()}`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body: { totalDocs?: number }) => live && setPostCount(body.totalDocs ?? 0))
      // Not counted: offer Delete and let the server say no if it must.
      .catch(() => live && setPostCount(0))
    return () => {
      live = false
    }
  }, [api, countingId])

  /** One write; its body when it went through, else the refusal in the server's words. */
  const send = async (path: string, method: 'PATCH' | 'POST' | 'DELETE', data?: object) => {
    const res = await fetch(`${api}/${path}`, {
      method,
      credentials: 'include',
      ...(data
        ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
        : {}),
    }).catch(() => null)
    const body: unknown = await res?.json().catch(() => null)
    if (res?.ok) return body
    throw new Error(messageOf(body, 'That did not work. Please try again.'))
  }

  /** Do it; on success say so, shut the dialog and read everything again. */
  const run = async (work: () => Promise<string>, focus?: string, after?: () => void) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      toast.success(await work())
      close(focus)
      onChanged()
      if (after) after()
      else router.refresh()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const alert = (id: string) =>
    error ? (
      <p className={styles.error} id={id} role="alert">
        {error}
      </p>
    ) : null

  const actions = (submit: string) => (
    <div className={dialogs.actions}>
      <button className={dialogs.primary} disabled={busy} type="submit">
        {submit}
      </button>
      <button className={dialogs.button} onClick={() => close()} type="button">
        Cancel
      </button>
    </div>
  )

  const nameField = (id: string, label: string, value: string) => (
    <>
      <label className={styles.label} htmlFor={id}>
        {label}
      </label>
      <input
        aria-describedby={error ? `${id}-error` : undefined}
        aria-invalid={error ? true : undefined}
        autoComplete="off"
        className={styles.input}
        defaultValue={value}
        id={id}
        name="name"
      />
      {alert(`${id}-error`)}
    </>
  )

  const more = (target: Target, label: string) => (
    <button
      aria-haspopup="dialog"
      aria-label={label}
      className={styles.more}
      id={moreId(target)}
      onClick={() => show({ view: 'menu', target })}
      type="button"
    >
      <span aria-hidden="true">⋯</span>
    </button>
  )

  const dialog = (): ReactNode => {
    if (open === null) return null

    if (open.view === 'addFolder') {
      const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const check = checkNewFolder(
          {
            site: allSites.length === 1 ? allSites[0]!.id : form.get('site'),
            name: form.get('name'),
          },
          allSites,
        )
        if (!check.ok) return setError(check.error)
        void run(async () => {
          await send('post-folders?depth=0', 'POST', { name: check.name, tenant: asId(check.site) })
          return `The folder “${check.name}” was added.`
        })
      }
      return (
        <Dialog heading="Add a folder" id="folder-add-dialog" onClose={() => close()}>
          <form noValidate onSubmit={submit}>
            {allSites.length > 1 ? (
              <>
                <label className={styles.label} htmlFor="folder-add-site">
                  Which site?
                </label>
                <select className={styles.input} defaultValue="" id="folder-add-site" name="site">
                  <option disabled value="">
                    Choose a site
                  </option>
                  {allSites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.name}
                    </option>
                  ))}
                </select>
              </>
            ) : null}
            {nameField('folder-add-name', 'Folder name', '')}
            {actions('Add the folder')}
          </form>
        </Dialog>
      )
    }

    const { target } = open
    const { site, folder } = target

    if (open.view === 'menu') {
      const item = (label: string, next: Open['view']) => (
        <li>
          <button
            className={dialogs.button}
            onClick={() => show({ view: next, target } as Open)}
            type="button"
          >
            {label}
          </button>
        </li>
      )
      return target.kind === 'folder' ? (
        <Dialog heading={`Folder: ${folder.name}`} id="folder-menu-dialog" onClose={() => close()}>
          <p className={dialogs.hint}>{site.name}</p>
          <ul className={styles.menu}>
            {item('Add a board', 'addBoard')}
            {item('Settings', 'settings')}
            {item('Delete', 'delete')}
          </ul>
          <div className={dialogs.actions}>
            <button className={dialogs.button} onClick={() => close()} type="button">
              Cancel
            </button>
          </div>
        </Dialog>
      ) : (
        <Dialog
          heading={`Board: ${target.board.name}`}
          id="board-menu-dialog"
          onClose={() => close()}
        >
          <p className={dialogs.hint}>
            {site.name} · {folder.name}
          </p>
          <ul className={styles.menu}>
            {district ? item('Move to a new folder', 'move') : null}
            <li>
              <Link
                className={dialogs.button}
                href={newPostHref(target.board.id)}
                onClick={onLeave}
                prefetch={false}
              >
                Add a post
              </Link>
            </li>
            {district ? item('Settings', 'settings') : null}
            {district ? item('Delete', 'delete') : null}
          </ul>
          <div className={dialogs.actions}>
            <button className={dialogs.button} onClick={() => close()} type="button">
              Cancel
            </button>
          </div>
        </Dialog>
      )
    }

    if (target.kind === 'folder') {
      if (open.view === 'addBoard') {
        const submit = (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault()
          const check = checkBoardInFolder(
            new FormData(event.currentTarget).get('name'),
            folder.id,
            site,
          )
          if (!check.ok) return setError(check.error)
          void run(async () => {
            await send('post-boards?depth=0', 'POST', {
              name: check.name,
              folder: asId(folder.id),
              tenant: asId(site.id),
            })
            return `The board “${check.name}” was added to “${folder.name}”.`
          })
        }
        return (
          <Dialog
            heading={`Add a board to “${folder.name}”`}
            id="board-add-dialog"
            onClose={() => close()}
          >
            <form noValidate onSubmit={submit}>
              {nameField('board-add-name', 'Board name', '')}
              {actions('Add the board')}
            </form>
          </Dialog>
        )
      }

      if (open.view === 'settings') {
        const submit = (event: FormEvent<HTMLFormElement>) => {
          event.preventDefault()
          const check = checkFolderRename(
            new FormData(event.currentTarget).get('name'),
            folder.id,
            site,
          )
          if (!check.ok) return setError(check.error)
          void run(async () => {
            await send(`post-folders/${folder.id}?depth=0`, 'PATCH', { name: check.name })
            return `The folder is now called “${check.name}”.`
          })
        }
        return (
          <Dialog heading="Folder settings" id="folder-settings-dialog" onClose={() => close()}>
            <p className={dialogs.hint}>Its boards keep their posts; only the name changes.</p>
            <form noValidate onSubmit={submit}>
              {nameField('folder-settings-name', 'Folder name', folder.name)}
              {actions('Save')}
            </form>
          </Dialog>
        )
      }

      // Delete.
      const boards = folder.boards.length
      return boards > 0 ? (
        <Dialog
          heading="This folder can’t be deleted"
          id="folder-delete-dialog"
          onClose={() => close()}
        >
          <p className={dialogs.hint}>
            “{folder.name}” has {boards} {boards === 1 ? 'board' : 'boards'}. Move or delete{' '}
            {boards === 1 ? 'it' : 'them'} first, then the folder can be deleted.
          </p>
          <div className={dialogs.actions}>
            <button className={dialogs.primary} onClick={() => close()} type="button">
              Close
            </button>
          </div>
        </Dialog>
      ) : (
        <Dialog heading="Delete this folder?" id="folder-delete-dialog" onClose={() => close()}>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              void run(async () => {
                await send(`post-folders/${folder.id}`, 'DELETE')
                return `The folder “${folder.name}” was deleted.`
              }, TITLE_ID)
            }}
          >
            <p className={dialogs.hint}>“{folder.name}” has no boards. It is removed for good.</p>
            {alert('folder-delete-error')}
            {actions('Delete the folder')}
          </form>
        </Dialog>
      )
    }

    const { board } = target

    if (open.view === 'settings') {
      const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const check = checkBoardRename(
          new FormData(event.currentTarget).get('name'),
          board.id,
          site,
        )
        if (!check.ok) return setError(check.error)
        void run(async () => {
          await send(`post-boards/${board.id}?depth=0`, 'PATCH', { name: check.name })
          return `The board is now called “${check.name}”.`
        })
      }
      return (
        <Dialog heading="Board settings" id="board-settings-dialog" onClose={() => close()}>
          <form noValidate onSubmit={submit}>
            {nameField('board-settings-name', 'Board name', board.name)}
            {actions('Save')}
          </form>
        </Dialog>
      )
    }

    if (open.view === 'move') {
      const otherFolders = site.folders.filter((f) => f.id !== folder.id)
      const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const check = checkBoardMove(
          { folder: form.get('folder'), newFolder: form.get('newFolder') },
          board.id,
          site,
        )
        if (!check.ok) return setError(check.error)
        void run(async () => {
          let to: string
          let named: string
          if ('id' in check.folder) {
            to = check.folder.id
            named = site.folders.find((f) => f.id === to)?.name ?? ''
          } else {
            named = check.folder.name
            const made = (await send('post-folders?depth=0', 'POST', {
              name: named,
              tenant: asId(site.id),
            })) as { doc?: { id?: unknown } } | null
            to = String(made?.doc?.id ?? '')
          }
          await send(`post-boards/${board.id}?depth=0`, 'PATCH', { folder: asId(to) })
          return `“${board.name}” is now in the folder “${named}”.`
        })
      }
      return (
        <Dialog heading="Move this board" id="board-move-dialog" onClose={() => close()}>
          <p className={dialogs.hint}>Its posts go with it. Choose a folder of {site.name}.</p>
          <form noValidate onSubmit={submit}>
            <fieldset className={dialogs.choices}>
              <legend className={dialogs.legend}>Which folder?</legend>
              {otherFolders.map((f) => (
                <label className={dialogs.choice} key={f.id}>
                  <input
                    checked={moveChoice === f.id}
                    name="folder"
                    onChange={() => setMoveChoice(f.id)}
                    type="radio"
                    value={f.id}
                  />
                  <span>{f.name}</span>
                </label>
              ))}
              <label className={dialogs.choice}>
                <input
                  checked={moveChoice === 'new'}
                  name="folder"
                  onChange={() => setMoveChoice('new')}
                  type="radio"
                  value="new"
                />
                <span>A new folder</span>
              </label>
            </fieldset>
            {moveChoice === 'new' ? (
              <>
                <label className={styles.label} htmlFor="board-move-new">
                  New folder’s name
                </label>
                <input
                  autoComplete="off"
                  className={styles.input}
                  id="board-move-new"
                  name="newFolder"
                />
              </>
            ) : null}
            {alert('board-move-error')}
            {actions('Move here')}
          </form>
        </Dialog>
      )
    }

    // A board's Delete.
    if (postCount === null) {
      return (
        <Dialog heading="Delete this board?" id="board-delete-dialog" onClose={() => close()}>
          <p className={dialogs.hint} role="status">
            Checking its posts…
          </p>
        </Dialog>
      )
    }
    return postCount > 0 ? (
      <Dialog
        heading="This board can’t be deleted"
        id="board-delete-dialog"
        onClose={() => close()}
      >
        <p className={dialogs.hint}>
          “{board.name}” has {postCount} {postCount === 1 ? 'post' : 'posts'}. Move or delete{' '}
          {postCount === 1 ? 'it' : 'them'} first, then the board can be deleted.
        </p>
        <div className={dialogs.actions}>
          <button className={dialogs.primary} onClick={() => close()} type="button">
            Close
          </button>
        </div>
      </Dialog>
    ) : (
      <Dialog heading="Delete this board?" id="board-delete-dialog" onClose={() => close()}>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void run(
              async () => {
                await send(`post-boards/${board.id}`, 'DELETE')
                return `The board “${board.name}” was deleted.`
              },
              TITLE_ID,
              // Its posts were on the screen: back to All Posts.
              board.id === currentBoard ? () => router.push('/admin/collections/posts') : undefined,
            )
          }}
        >
          <p className={dialogs.hint}>
            “{board.name}” has no posts. It is removed for good, and any news feed showing it stops
            listing it.
          </p>
          {alert('board-delete-error')}
          {actions('Delete the board')}
        </form>
      </Dialog>
    )
  }

  return (
    <>
      {district ? (
        <button
          className={`${nav.flyoutAction} ${nav.siteButton}`}
          id={ADD_FOLDER_ID}
          onClick={() => show({ view: 'addFolder' })}
          type="button"
        >
          Add a folder
        </button>
      ) : null}
      {tree.length === 0 ? (
        <p className={nav.flyoutFor}>There are no folders yet.</p>
      ) : (
        tree.map((site) => (
          <section aria-labelledby={`flyout-site-${site.id}`} className={nav.group} key={site.id}>
            <h3 className={nav.groupTitle} id={`flyout-site-${site.id}`}>
              {site.name}
            </h3>
            {site.folders.map((folder) => (
              <div key={folder.id}>
                <div className={styles.row}>
                  <p className={styles.folderName}>{folder.name}</p>
                  {district
                    ? more({ kind: 'folder', site, folder }, `Folder ${folder.name}: actions`)
                    : null}
                </div>
                {folder.boards.length === 0 ? (
                  <p className={`${nav.flyoutFor} ${nav.nested}`}>No boards yet.</p>
                ) : (
                  <ul className={`${nav.sites} ${nav.nested}`}>
                    {folder.boards.map((board) => (
                      <li className={styles.row} key={board.id}>
                        {/* Its posts on the screen; the panel stays (`onStay`). */}
                        <Link
                          aria-current={board.id === currentBoard ? 'page' : undefined}
                          className={nav.site}
                          href={boardHref(board.id)}
                          onClick={onStay}
                          prefetch={false}
                        >
                          {board.name}
                        </Link>
                        {more(
                          { kind: 'board', site, folder, board },
                          `Board ${board.name}: actions`,
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
        ))
      )}
      {dialog()}
    </>
  )
}
