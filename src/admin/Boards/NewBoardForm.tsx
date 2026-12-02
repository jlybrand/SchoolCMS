'use client'

import { useConfig } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent } from 'react'

import { boardHref, checkNewBoard } from '@/admin/Announcements/announcements'
import styles from '@/admin/SchoolPlane/SchoolPlane.module.css'

import type { SiteNode } from './board-tree'

type Field = 'folder' | 'newFolder' | 'name'
type Errors = Partial<Record<Field | 'site', string>>

/** A created document's id, from Payload's REST answer. */
const createdId = (body: unknown): string | null => {
  const id = (body as { doc?: { id?: unknown } } | null)?.doc?.id
  return id === undefined || id === null ? null : String(id)
}

/**
 * An id as Payload stores it. The tree carries ids as strings; a numeric relationship given a
 * string is refused as an "invalid relationship".
 */
const asId = (id: string): number | string => (/^\d+$/.test(id) ? Number(id) : id)

/** Payload's first field message, or a plain sentence. */
const messageOf = (body: unknown): string => {
  const errors = (body as { errors?: { data?: { errors?: { message?: unknown }[] } }[] } | null)
    ?.errors
  const field = errors?.[0]?.data?.errors?.[0]?.message
  return typeof field === 'string' ? field : 'The board could not be made. Try again.'
}

/**
 * New board's form (Jason, 2026-12-02): one of the site's folders or "A new folder", and the
 * board's name. Plain HTML controls, every problem at once, focus on the first — as the other
 * create forms. Through REST as the user, so the collections' access and hooks decide: a new
 * folder is made first, then the board in it, then the board opens on the announcements screen.
 */
export const NewBoardForm = ({ site, tree }: { site: SiteNode; tree: readonly SiteNode[] }) => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const router = useRouter()
  const [folder, setFolder] = useState<string>(site.folders.length === 0 ? 'new' : '')
  const [errors, setErrors] = useState<Errors>({})
  const [failure, setFailure] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const failureRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (failure) failureRef.current?.focus()
  }, [failure])

  const post = async (collection: string, data: Record<string, unknown>) => {
    const res = await fetch(`${api}/${collection}?depth=0`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    const body: unknown = await res.json().catch(() => null)
    const id = res.ok ? createdId(body) : null
    if (id === null) throw new Error(messageOf(body))
    return id
  }

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const check = checkNewBoard(
      {
        site: site.id,
        folder: form.get('folder'),
        newFolder: form.get('newFolder'),
        name: form.get('name'),
      },
      tree,
    )
    setFailure(null)
    if (!check.ok) {
      setErrors(check.errors)
      const first = (['folder', 'newFolder', 'name'] as const).find((f) => check.errors[f])
      if (first) document.getElementById(`new-board-${first}`)?.focus()
      return
    }
    setErrors({})
    setBusy(true)
    try {
      const folderId =
        'id' in check.folder
          ? check.folder.id
          : await post('post-folders', { name: check.folder.name, tenant: asId(check.site) })
      const board = await post('post-boards', {
        name: check.name,
        folder: asId(folderId),
        tenant: asId(check.site),
      })
      router.push(boardHref(board))
      return
    } catch (error) {
      setFailure(error instanceof Error ? error.message : 'The board could not be made.')
    }
    setBusy(false)
  }

  const invalid = (field: Field) =>
    errors[field] ? { 'aria-invalid': true, 'aria-describedby': `new-board-${field}-error` } : {}
  const error = (field: Field) =>
    errors[field] ? (
      <p className={styles.error} id={`new-board-${field}-error`}>
        {errors[field]}
      </p>
    ) : null

  return (
    /*
     * `action` and the hidden site: a submit before the script has loaded is a plain GET back to
     * this site's form, never to the site question.
     */
    <form
      action="/admin/new-board"
      className={styles.form}
      method="get"
      noValidate
      onSubmit={(e) => void onSubmit(e)}
    >
      <input name="site" type="hidden" value={site.id} />
      {failure ? (
        <p className={styles.failure} ref={failureRef} role="alert" tabIndex={-1}>
          {failure}
        </p>
      ) : null}

      <fieldset className={styles.field} {...invalid('folder')}>
        <legend className={styles.label}>Which folder is it in?</legend>
        {error('folder')}
        {site.folders.map((f, index) => (
          <div className={styles.choice} key={f.id}>
            <input
              checked={folder === f.id}
              id={index === 0 ? 'new-board-folder' : `new-board-folder-${f.id}`}
              name="folder"
              onChange={() => setFolder(f.id)}
              type="radio"
              value={f.id}
            />
            <label htmlFor={index === 0 ? 'new-board-folder' : `new-board-folder-${f.id}`}>
              <span className={styles.choiceLabel}>{f.name}</span>
            </label>
          </div>
        ))}
        <div className={styles.choice}>
          <input
            checked={folder === 'new'}
            id={site.folders.length === 0 ? 'new-board-folder' : 'new-board-folder-new'}
            name="folder"
            onChange={() => setFolder('new')}
            type="radio"
            value="new"
          />
          <label htmlFor={site.folders.length === 0 ? 'new-board-folder' : 'new-board-folder-new'}>
            <span className={styles.choiceLabel}>A new folder</span>
          </label>
        </div>
      </fieldset>

      {folder === 'new' ? (
        <div className={styles.field}>
          <label className={styles.label} htmlFor="new-board-newFolder">
            What is the new folder called?
          </label>
          {error('newFolder')}
          <input
            autoComplete="off"
            className={styles.input}
            id="new-board-newFolder"
            name="newFolder"
            type="text"
            {...invalid('newFolder')}
          />
        </div>
      ) : null}

      <div className={styles.field}>
        <label className={styles.label} htmlFor="new-board-name">
          What is the board called?
        </label>
        <p className={styles.hint} id="new-board-name-hint">
          Like “News” or “Athletics”.
        </p>
        {error('name')}
        <input
          autoComplete="off"
          className={styles.input}
          id="new-board-name"
          name="name"
          type="text"
          {...invalid('name')}
          aria-describedby={
            errors.name ? 'new-board-name-error new-board-name-hint' : 'new-board-name-hint'
          }
        />
      </div>

      <button className={styles.button} disabled={busy} type="submit">
        {busy ? 'Making the board…' : 'Make the board'}
      </button>
    </form>
  )
}
