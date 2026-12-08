'use client'

import { toast, useAuth, useConfig, useDocumentInfo, useForm, useFormFields } from '@payloadcms/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { boardTree, type SiteNode } from '@/admin/Boards/board-tree'

import { boardHref, canDeletePost } from './announcements'
import { SaveBar, SaveControls } from '@/admin/SaveBar/SaveControls'

import { DeletePostButton } from './DeletePost'
import { CopyIcon, MoveIcon } from './icons'
import styles from './PostToolbar.module.css'

/**
 * The post form's toolbar, bottom right (Jason, 2026-12-02): Duplicate, Move and Delete, each an
 * icon and a word. On a saved post, both planes.
 *
 * DUPLICATE — Payload's duplicate, as a draft: same board and words, a fresh start (no dates,
 * nothing waiting, a new numbered address — the fields' `beforeDuplicate` hooks), then the copy
 * opens. Access decides as for any create.
 *
 * MOVE — another board of the post's OWN site, chosen in a dialog grouped by folder. It sets the
 * form's Board field, so the move is saved like any other change — autosaved, and sent or
 * published by the usual button; never a way round approval. The address stays (set once).
 *
 * DELETE — `DeletePostButton`, only where `canDeletePost` says (the server decides).
 */
export const PostToolbar = () => {
  const { id, docPermissions, hasPublishedDoc } = useDocumentInfo()
  const {
    config: {
      routes: { admin: adminRoute, api },
    },
  } = useConfig()
  const { user } = useAuth()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const values = useFormFields(([fields]) => ({
    title: fields.title?.value,
    site: fields.tenant?.value,
    publishedDate: fields.publishedDate?.value,
    status: fields._status?.value,
    reviewState: fields.reviewState?.value,
  }))
  const boardValue = useFormFields(([fields]) => fields.board?.value)
  const { dispatchFields, setModified } = useForm()
  const [moving, setMoving] = useState(false)

  // Before the first save there is nothing to copy, move or delete: only the save controls.
  if (id === undefined || id === null) return <SaveBar />
  const district = isDistrictAdmin(user as AuthUser | null)
  const mayDelete =
    docPermissions !== undefined &&
    'delete' in docPermissions &&
    docPermissions.delete &&
    canDeletePost({
      district,
      publishedDate: values.publishedDate,
      status: hasPublishedDoc ? 'published' : values.status,
      reviewState: values.reviewState,
    })
  const boardId = relationshipIdOf(boardValue as never)
  const title = typeof values.title === 'string' ? values.title : ''

  const duplicate = async () => {
    if (busy) return
    setBusy(true)
    const res = await fetch(`${api}/posts/${id}/duplicate?draft=true&depth=0`, {
      method: 'POST',
      credentials: 'include',
    }).catch(() => null)
    const body = (await res?.json().catch(() => null)) as { doc?: { id?: unknown } } | null
    if (res?.ok && body?.doc?.id !== undefined) {
      toast.success('A copy was made. You are now editing the copy.')
      router.push(`${adminRoute}/collections/posts/${String(body.doc.id)}`)
      return
    }
    toast.error('That post could not be copied. Please try again.')
    setBusy(false)
  }

  return (
    <div aria-label="Post actions" className={styles.toolbar} id="post-toolbar" role="group">
      <button
        className={styles.button}
        disabled={busy}
        id="post-duplicate"
        onClick={() => void duplicate()}
        type="button"
      >
        <CopyIcon />
        {busy ? 'Copying…' : 'Duplicate'}
      </button>
      <button
        aria-haspopup="dialog"
        className={styles.button}
        id="post-move"
        onClick={() => setMoving(true)}
        type="button"
      >
        <MoveIcon />
        Move
      </button>
      {mayDelete ? (
        <DeletePostButton
          after={boardId ? boardHref(boardId) : '/admin/collections/posts'}
          icon
          id={String(id)}
          live={hasPublishedDoc}
          title={title}
        />
      ) : null}
      {/* The post's sentences and their translations, to correct (Phase 7 PR 3) — the district's,
          once the post is on the website. */}
      {hasPublishedDoc && isDistrictAdmin(user as AuthUser | null) ? (
        <Link
          className={styles.button}
          href={`${adminRoute}/translations?collection=posts&id=${encodeURIComponent(String(id))}`}
          id="post-translations"
        >
          Translations
        </Link>
      ) : null}
      {/* Save, publish or send — here only, not in the header (Jason, 2026-12-02). */}
      <SaveControls />
      {moving ? (
        <MoveDialog
          api={api}
          current={boardId}
          onChoose={(choice) => {
            // The Board field's own state, marked changed — so it autosaves like a choice
            // made in the field itself.
            dispatchFields({
              type: 'UPDATE',
              path: 'board',
              value: Number.isNaN(Number(choice.id)) ? choice.id : Number(choice.id),
            })
            setModified(true)
            setMoving(false)
            toast.success(`Moved to ${choice.label}. It is saved with your other changes.`)
            document.getElementById('post-move')?.focus()
          }}
          onClose={() => {
            setMoving(false)
            document.getElementById('post-move')?.focus()
          }}
          site={relationshipIdOf(values.site as never)}
        />
      ) : null}
    </div>
  )
}

/**
 * The boards of the post's own site, by folder, as radios; "Move here" chooses one. A native
 * `<dialog>`, as the editor's dialogs are: focus moves in, Escape closes, the page behind is
 * inert. Read as the user, so access decides which boards are offered.
 */
const MoveDialog = ({
  api,
  site,
  current,
  onChoose,
  onClose,
}: {
  api: string
  site: string | null
  current: string | null
  onChoose: (choice: { id: string; label: string }) => void
  onClose: () => void
}) => {
  const ref = useRef<HTMLDialogElement>(null)
  const [tree, setTree] = useState<SiteNode | null>(null)
  const [failed, setFailed] = useState(false)
  const [chosen, setChosen] = useState<string | null>(current)

  useEffect(() => {
    ref.current?.showModal()
  }, [])

  useEffect(() => {
    if (site === null) return
    const q = `where[tenant][equals]=${encodeURIComponent(site)}&depth=0&pagination=false`
    Promise.all([
      fetch(`${api}/post-folders?${q}`, { credentials: 'include' }).then((r) => r.json()),
      fetch(`${api}/post-boards?${q}`, { credentials: 'include' }).then((r) => r.json()),
    ])
      .then(([folders, boards]) => {
        const [node] = boardTree(
          [{ id: site, name: '' }],
          (folders as { docs: never[] }).docs,
          (boards as { docs: never[] }).docs,
        )
        setTree(node ?? null)
      })
      .catch(() => setFailed(true))
  }, [api, site])

  const options = (tree?.folders ?? []).filter((f) => f.boards.length > 0)
  const label = (id: string | null) => {
    for (const folder of options) {
      const b = folder.boards.find((x) => x.id === id)
      if (b) return `${folder.name} → ${b.name}`
    }
    return ''
  }

  // Outside Payload's form: a dialog inside it would be a form within a form.
  return createPortal(
    <dialog
      aria-labelledby="post-move-heading"
      className={styles.dialog}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      ref={ref}
    >
      <div>
        <h2 className={styles.heading} id="post-move-heading">
          Move this post
        </h2>
        <p className={styles.hint}>Choose the board it goes on. Its address stays the same.</p>
        {failed ? (
          <p className={styles.hint} role="alert">
            The boards could not be loaded. Close this and try again.
          </p>
        ) : tree === null ? (
          <p className={styles.hint}>Loading the boards…</p>
        ) : (
          <fieldset className={styles.choices}>
            <legend className={styles.legend}>Which board?</legend>
            {options.map((folder) => (
              <div key={folder.id}>
                <p className={styles.folder}>{folder.name}</p>
                {folder.boards.map((b) => (
                  <label className={styles.choice} key={b.id}>
                    <input
                      checked={chosen === b.id}
                      name="post-move-board"
                      onChange={() => setChosen(b.id)}
                      type="radio"
                      value={b.id}
                    />
                    <span>
                      {b.name}
                      {b.id === current ? ' (where it is now)' : ''}
                    </span>
                  </label>
                ))}
              </div>
            ))}
          </fieldset>
        )}
        <div className={styles.actions}>
          <button
            className={styles.primary}
            disabled={!chosen || chosen === current}
            onClick={() => {
              if (chosen && chosen !== current) onChoose({ id: chosen, label: label(chosen) })
            }}
            type="button"
          >
            Move here
          </button>
          <button className={styles.button} onClick={onClose} type="button">
            Cancel
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
