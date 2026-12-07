'use client'

import { toast, useConfig } from '@payloadcms/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'

import dialogs from '@/admin/Announcements/PostToolbar.module.css'
import {
  checkFileFolder,
  LIBRARY_PATH,
  parentChoices,
  type FlatFolder,
  type FolderNode,
} from '@/admin/Resources/file-library'
import type { SiteChoice } from '@/admin/SitePages/site-pages'

import styles from './BoardsPanel.module.css'
import nav from './Nav.module.css'
import { asId, Dialog, messageOf } from './PanelDialog'
import { folderFilesHref, type SiteFolders } from './site-flyout'

/**
 * The Folders level of the Files panel (Jason, 2026-12-07: Files works like Posts). Every folder,
 * nested, under its site's name — every site, one with no folders too; a folder is a LINK to its
 * files on the library screen, the panel docked beside them (`onStay`). Each site's own ⋯ offers
 * "Add a folder", at the top of that site (Jason, 2026-12-07: "an AMS folder for Alston Middle
 * School"; "each top level Add a folder should be within a ⋯ menu for that tenant").
 *
 * Each folder's ⋯ opens a dialog of what can be done to it (Jason, 2026-12-07):
 * Add a folder (inside it) · Settings (its name, and where it sits) · Delete.
 * No "Upload a file here" — upload is on the library screen. School managers manage their own
 * school's folders (`resourcesWriteAccess`), so they get the same ⋯.
 *
 * Delete is refused while a folder holds files or folders: the dialog says so and offers only
 * Close (its files are counted when Delete opens; its folders are in the list). The server
 * refuses it on every route anyway (`hooks/file-folder.ts`); a refusal from there is shown in its
 * own words. Dialogs, focus and Escape as the Boards panel's (`PanelDialog`).
 */

type Target = { site: SiteChoice; folder: FolderNode }
type Open =
  | { view: 'siteMenu'; site: SiteChoice }
  | { view: 'addTop'; site: SiteChoice }
  | { view: 'menu' | 'addInside' | 'settings' | 'delete'; target: Target }

const moreId = (folder: string) => `more-file-folder-${folder}`
const siteMoreId = (site: string) => `more-file-site-${site}`
const TITLE_ID = 'site-flyout-title'
const TOP = ''

export const FilesPanel = ({
  tree,
  flat,
  currentFolder,
  onStay,
  onChanged,
}: {
  /** What the panel lists: the sites that have folders, each site's folders nested. */
  tree: readonly SiteFolders[]
  /** Every folder, flat, with its site — what the dialogs check against. */
  flat: readonly FlatFolder[]
  /** The folder whose files are on the screen now, marked in the list. */
  currentFolder: string | null
  onStay: () => void
  /** Something was added, renamed, moved or deleted: read the list again. */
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
  /** A folder's files, counted when its Delete opens; null while counting. */
  const [fileCount, setFileCount] = useState<number | null>(null)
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
    setFileCount(null)
    setOpen(next)
  }
  const close = (focus?: string) => {
    returnTo.current =
      focus ??
      (open === null
        ? null
        : 'target' in open
          ? moreId(open.target.folder.id)
          : siteMoreId(open.site.id))
    setOpen(null)
    setError(null)
    setBusy(false)
  }

  // A folder's Delete: count its files first, so the dialog can say whether it can go.
  const countingId = open?.view === 'delete' ? open.target.folder.id : null
  useEffect(() => {
    if (countingId === null) return
    let live = true
    const query = new URLSearchParams([
      ['where[folder][equals]', countingId],
      ['limit', '1'],
      ['depth', '0'],
      ['select[title]', 'true'],
    ])
    fetch(`${api}/resources?${query.toString()}`, { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body: { totalDocs?: number }) => live && setFileCount(body.totalDocs ?? 0))
      // Not counted: offer Delete and let the server say no if it must.
      .catch(() => live && setFileCount(0))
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

  /** Do it; on success say so, shut the dialog, read the list again and the screen with it. */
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

  const nameField = (id: string, value: string) => (
    <>
      <label className={styles.label} htmlFor={id}>
        Folder name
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

  /** Make a folder, then say where it went. */
  const add = (site: string, name: string, parent: string | null, where: string) =>
    run(async () => {
      await send('resource-folders?depth=0', 'POST', {
        name,
        tenant: asId(site),
        ...(parent === null ? {} : { parent: asId(parent) }),
      })
      return `The folder “${name}” was added${where}.`
    })

  const dialog = (): ReactNode => {
    if (open === null) return null

    if (open.view === 'siteMenu') {
      const { site } = open
      return (
        <Dialog heading={`Site: ${site.name}`} id="file-site-menu-dialog" onClose={() => close()}>
          <ul className={styles.menu}>
            <li>
              <button
                className={dialogs.button}
                onClick={() => show({ view: 'addTop', site })}
                type="button"
              >
                Add a folder
              </button>
            </li>
          </ul>
          <div className={dialogs.actions}>
            <button className={dialogs.button} onClick={() => close()} type="button">
              Cancel
            </button>
          </div>
        </Dialog>
      )
    }

    if (open.view === 'addTop') {
      const { site } = open
      const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const check = checkFileFolder(
          { site: site.id, name: new FormData(event.currentTarget).get('name'), parent: null },
          flat,
        )
        if (!check.ok) return setError(check.error)
        void add(check.site, check.name, null, ` to ${site.name}`)
      }
      return (
        <Dialog
          heading={`Add a folder to ${site.name}`}
          id="file-folder-add-dialog"
          onClose={() => close()}
        >
          <p className={dialogs.hint}>It goes at the top of the site’s files.</p>
          <form noValidate onSubmit={submit}>
            {nameField('file-folder-add-name', '')}
            {actions('Add the folder')}
          </form>
        </Dialog>
      )
    }

    const { site, folder } = open.target

    if (open.view === 'menu') {
      const item = (label: string, next: 'addInside' | 'settings' | 'delete') => (
        <li>
          <button
            className={dialogs.button}
            onClick={() => show({ view: next, target: open.target })}
            type="button"
          >
            {label}
          </button>
        </li>
      )
      return (
        <Dialog
          heading={`Folder: ${folder.name}`}
          id="file-folder-menu-dialog"
          onClose={() => close()}
        >
          <p className={dialogs.hint}>{site.name}</p>
          <ul className={styles.menu}>
            {item('Add a folder', 'addInside')}
            {item('Settings', 'settings')}
            {item('Delete', 'delete')}
          </ul>
          <div className={dialogs.actions}>
            <button className={dialogs.button} onClick={() => close()} type="button">
              Cancel
            </button>
          </div>
        </Dialog>
      )
    }

    if (open.view === 'addInside') {
      const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const check = checkFileFolder(
          { site: site.id, name: new FormData(event.currentTarget).get('name'), parent: folder.id },
          flat,
        )
        if (!check.ok) return setError(check.error)
        void add(check.site, check.name, folder.id, ` inside “${folder.name}”`)
      }
      return (
        <Dialog
          heading={`Add a folder inside “${folder.name}”`}
          id="file-folder-inside-dialog"
          onClose={() => close()}
        >
          <form noValidate onSubmit={submit}>
            {nameField('file-folder-inside-name', '')}
            {actions('Add the folder')}
          </form>
        </Dialog>
      )
    }

    if (open.view === 'settings') {
      const now = flat.find((f) => f.id === folder.id)?.parent ?? null
      const choices = parentChoices(flat, site.id, folder.id)
      const submit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const check = checkFileFolder(
          { site: site.id, name: form.get('name'), parent: form.get('parent'), editing: folder.id },
          flat,
        )
        if (!check.ok) return setError(check.error)
        void run(async () => {
          await send(`resource-folders/${folder.id}?depth=0`, 'PATCH', {
            name: check.name,
            parent: check.parent === null ? null : asId(check.parent),
          })
          return `The folder “${check.name}” was saved.`
        })
      }
      return (
        <Dialog heading="Folder settings" id="file-folder-settings-dialog" onClose={() => close()}>
          <p className={dialogs.hint}>Its files and folders go with it.</p>
          <form noValidate onSubmit={submit}>
            {nameField('file-folder-settings-name', folder.name)}
            <label className={styles.label} htmlFor="file-folder-settings-parent">
              Where it sits
            </label>
            <select
              className={styles.input}
              defaultValue={now ?? TOP}
              id="file-folder-settings-parent"
              name="parent"
            >
              <option value={TOP}>At the top of {site.name}</option>
              {choices.map((c) => (
                <option key={c.id} value={c.id}>
                  Inside {c.label}
                </option>
              ))}
            </select>
            {actions('Save')}
          </form>
        </Dialog>
      )
    }

    // Delete.
    if (fileCount === null) {
      return (
        <Dialog
          heading="Delete this folder?"
          id="file-folder-delete-dialog"
          onClose={() => close()}
        >
          <p className={dialogs.hint} role="status">
            Checking what is in it…
          </p>
        </Dialog>
      )
    }
    const folders = folder.children.length
    const held = [
      fileCount > 0 ? `${fileCount} ${fileCount === 1 ? 'file' : 'files'}` : null,
      folders > 0 ? `${folders} ${folders === 1 ? 'folder' : 'folders'}` : null,
    ]
      .filter(Boolean)
      .join(' and ')
    return held !== '' ? (
      <Dialog
        heading="This folder can’t be deleted"
        id="file-folder-delete-dialog"
        onClose={() => close()}
      >
        <p className={dialogs.hint}>
          “{folder.name}” has {held} in it. Move or delete{' '}
          {fileCount + folders === 1 ? 'it' : 'them'} first, then the folder can be deleted.
        </p>
        <div className={dialogs.actions}>
          <button className={dialogs.primary} onClick={() => close()} type="button">
            Close
          </button>
        </div>
      </Dialog>
    ) : (
      <Dialog heading="Delete this folder?" id="file-folder-delete-dialog" onClose={() => close()}>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void run(
              async () => {
                await send(`resource-folders/${folder.id}`, 'DELETE')
                return `The folder “${folder.name}” was deleted.`
              },
              TITLE_ID,
              // Its files were on the screen: back to All Files.
              folder.id === currentFolder ? () => router.push(LIBRARY_PATH) : undefined,
            )
          }}
        >
          <p className={dialogs.hint}>“{folder.name}” is empty. It is removed for good.</p>
          {alert('file-folder-delete-error')}
          {actions('Delete the folder')}
        </form>
      </Dialog>
    )
  }

  const list = (site: SiteChoice, nodes: readonly FolderNode[]): ReactNode => (
    <ul className={nav.sites}>
      {nodes.map((folder) => (
        <li key={folder.id}>
          <div className={styles.row}>
            {/* Its files on the screen; the panel stays (`onStay`). */}
            <Link
              aria-current={folder.id === currentFolder ? 'page' : undefined}
              className={nav.site}
              href={folderFilesHref(folder.id)}
              onClick={onStay}
              prefetch={false}
            >
              {folder.name}
            </Link>
            <button
              aria-haspopup="dialog"
              aria-label={`Folder ${folder.name}: actions`}
              className={styles.more}
              id={moreId(folder.id)}
              onClick={() => show({ view: 'menu', target: { site, folder } })}
              type="button"
            >
              <span aria-hidden="true">⋯</span>
            </button>
          </div>
          {folder.children.length > 0 ? (
            <div className={nav.nested}>{list(site, folder.children)}</div>
          ) : null}
        </li>
      ))}
    </ul>
  )

  return (
    <>
      {tree.length === 0 ? (
        <p className={nav.flyoutFor}>There are no sites yet.</p>
      ) : (
        tree.map(({ site, folders }) => (
          <section aria-labelledby={`flyout-site-${site.id}`} className={nav.group} key={site.id}>
            {/* The site's own ⋯ (Jason, 2026-12-07): Add a folder, at the top of this site. */}
            <div className={`${styles.row} ${styles.siteRow}`}>
              <h3 className={nav.groupTitle} id={`flyout-site-${site.id}`}>
                {site.name}
              </h3>
              <button
                aria-haspopup="dialog"
                aria-label={`Site ${site.name}: actions`}
                className={styles.more}
                id={siteMoreId(site.id)}
                onClick={() => show({ view: 'siteMenu', site })}
                type="button"
              >
                <span aria-hidden="true">⋯</span>
              </button>
            </div>
            {folders.length === 0 ? (
              <p className={nav.flyoutFor}>No folders yet.</p>
            ) : (
              list(site, folders)
            )}
          </section>
        ))
      )}
      {dialog()}
    </>
  )
}
