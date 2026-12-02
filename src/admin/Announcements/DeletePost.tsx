'use client'

import {
  ConfirmationModal,
  toast,
  useAuth,
  useConfig,
  useDocumentInfo,
  useFormFields,
  useModal,
} from '@payloadcms/ui'
import { useRouter } from 'next/navigation'

import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'

import { boardHref, canDeletePost } from './announcements'
import styles from './DeletePost.module.css'

/** The server's own words when it refuses (the delete hook names who can do it), else a sentence. */
const refusalOf = (body: unknown): string => {
  const message = (body as { errors?: { message?: unknown }[] } | null)?.errors?.[0]?.message
  return typeof message === 'string' && message.trim() !== ''
    ? message
    : 'That post could not be deleted. Please try again.'
}

/**
 * Delete a post (Jason, 2026-12-02), behind a confirmation. Used on each row of a board's posts
 * (`AnnouncementsView`) and at the foot of a post's form (`PostDeleteField`). Offered only where
 * `canDeletePost` says so; the server decides — `postsDeleteAccess` and its hook — and its refusal
 * is shown in its own words.
 */
export const DeletePostButton = ({
  id,
  title,
  live,
  after,
  label = 'Delete',
}: {
  id: string
  title: string
  /** On the website now: the confirmation says it leaves. */
  live: boolean
  /** Where to go once it is gone. */
  after: string
  label?: string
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

/**
 * "Delete this post" at the foot of a post's form, on both planes — a `ui` field, shown only on a
 * saved post the viewer may delete: the district always; a school manager while it has never been
 * live (`canDeletePost`, over the form's own values; `docPermissions` carries the access rule).
 */
export const PostDeleteField = () => {
  const { id, docPermissions, hasPublishedDoc } = useDocumentInfo()
  const { user } = useAuth()
  const values = useFormFields(([fields]) => ({
    title: fields.title?.value,
    board: fields.board?.value,
    publishedDate: fields.publishedDate?.value,
    status: fields._status?.value,
    reviewState: fields.reviewState?.value,
  }))

  // A collection's permissions carry `delete`; a global's do not (posts is a collection).
  const mayDelete =
    docPermissions !== undefined && 'delete' in docPermissions && docPermissions.delete
  if (id === undefined || id === null || !mayDelete) return null
  const offered = canDeletePost({
    district: isDistrictAdmin(user as AuthUser | null),
    publishedDate: values.publishedDate,
    status: hasPublishedDoc ? 'published' : values.status,
    reviewState: values.reviewState,
  })
  if (!offered) return null

  const board = relationshipIdOf(values.board as never)
  return (
    <div className={styles.field}>
      <DeletePostButton
        after={board ? boardHref(board) : '/admin/collections/posts'}
        id={String(id)}
        label="Delete this post"
        live={hasPublishedDoc}
        title={typeof values.title === 'string' ? values.title : ''}
      />
    </div>
  )
}
