'use client'

import { toast, useConfig } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

import type { MoveDirection } from '@/lib/list-order'

import styles from './MoveInList.module.css'

/**
 * Move up / Move down on a board's posts (Jason, 2026-12-03) — the board's list order, which a
 * feed set to "list order" shows. The district's only: boards are theirs, and the server says so
 * too (`POST /api/post-boards/:id/move`).
 *
 * FOCUS FOLLOWS THE POST. After a move the list is read again and the row is somewhere else; the
 * button that was pressed is focused again in its new place, so a keyboard user can press it
 * again to keep moving. Kept in a module variable — this page's own memory, not storage.
 */
let focusNext: string | null = null

const refusalOf = (body: unknown): string => {
  const message = (body as { errors?: { message?: unknown }[] } | null)?.errors?.[0]?.message
  return typeof message === 'string' && message.trim() !== ''
    ? message
    : 'That post could not be moved. Please try again.'
}

const MoveButton = ({
  board,
  post,
  title,
  direction,
  atEnd,
}: {
  board: string
  post: string
  title: string
  direction: MoveDirection
  /** The top for "up", the bottom for "down": nothing to do. */
  atEnd: boolean
}) => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const router = useRouter()
  const ref = useRef<HTMLButtonElement>(null)
  const [busy, setBusy] = useState(false)
  const id = `move-${direction}-${post}`

  useEffect(() => {
    if (focusNext === id) {
      focusNext = null
      ref.current?.focus()
    }
  })

  const move = async () => {
    if (atEnd || busy) return
    setBusy(true)
    const res = await fetch(`${api}/post-boards/${board}/move`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ post, direction }),
    }).catch(() => null)
    setBusy(false)
    if (res?.ok) {
      focusNext = id
      router.refresh()
      return
    }
    toast.error(refusalOf(await res?.json().catch(() => null)))
  }

  return (
    <button
      // Named with its post: a board lists many (WCAG 2.4.6).
      aria-disabled={atEnd || busy ? 'true' : undefined}
      aria-label={`Move “${title}” ${direction}`}
      className={styles.button}
      id={id}
      onClick={move}
      ref={ref}
      type="button"
    >
      {direction === 'up' ? 'Move up' : 'Move down'}
    </button>
  )
}

export const MoveInList = ({
  board,
  post,
  title,
  first,
  last,
}: {
  board: string
  post: string
  title: string
  /** Top of the whole board, not just this page. */
  first: boolean
  last: boolean
}) => {
  const named = title.trim() || 'Untitled post'
  return (
    <span className={styles.moves}>
      <MoveButton atEnd={first} board={board} direction="up" post={post} title={named} />
      <MoveButton atEnd={last} board={board} direction="down" post={post} title={named} />
    </span>
  )
}
