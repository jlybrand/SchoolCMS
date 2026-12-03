'use client'

import { ConfirmationModal, toast, useConfig, useModal } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'

import styles from './DeletePost.module.css'
import { TrashIcon } from './icons'

/** The server's own words when it refuses (the delete hook names who can do it), else a sentence. */
const refusalOf = (body: unknown): string => {
  const message = (body as { errors?: { message?: unknown }[] } | null)?.errors?.[0]?.message
  return typeof message === 'string' && message.trim() !== ''
    ? message
    : 'That post could not be deleted. Please try again.'
}

/**
 * Delete a post (Jason, 2026-12-02), behind a confirmation. Used on each row of a board's posts
 * (`AnnouncementsView`) and in the post form's toolbar (`PostToolbar`). Offered only where
 * `canDeletePost` says so; the server decides — `postsDeleteAccess` and its hook — and its refusal
 * is shown in its own words.
 */
export const DeletePostButton = ({
  id,
  title,
  live,
  after,
  label = 'Delete',
  icon = false,
}: {
  id: string
  title: string
  /** On the website now: the confirmation says it leaves. */
  live: boolean
  /** Where to go once it is gone. */
  after: string
  label?: string
  /** With the bin icon, as in the post toolbar. */
  icon?: boolean
}) => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const { openModal } = useModal()
  const router = useRouter()
  const slug = `dd2-delete-post-${id}`
  const named = title.trim() || 'Untitled post'

  const remove = async () => {
    const res = await fetch(`${api}/posts/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    }).catch(() => null)
    if (res?.ok) {
      toast.success(`“${named}” was deleted.`)
      router.push(after)
      router.refresh()
      return
    }
    toast.error(refusalOf(await res?.json().catch(() => null)))
  }

  return (
    <>
      {/* Named with its post for a screen reader: a board lists many "Delete"s (WCAG 2.4.6). */}
      <button
        aria-label={`${label} “${named}”`}
        className={styles.button}
        id={`delete-post-${id}`}
        onClick={() => openModal(slug)}
        type="button"
      >
        {icon ? <TrashIcon /> : null}
        {label}
      </button>
      <ConfirmationModal
        body={
          live
            ? `“${named}” leaves the website now and is removed for good.`
            : `“${named}” is removed for good.`
        }
        confirmLabel="Delete the post"
        heading="Delete this post?"
        modalSlug={slug}
        onConfirm={remove}
      />
    </>
  )
}
