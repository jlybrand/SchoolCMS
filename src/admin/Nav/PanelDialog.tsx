'use client'

import { useEffect, useRef, type ReactNode } from 'react'

import dialogs from '@/admin/Announcements/PostToolbar.module.css'

/**
 * What the panel's ⋯ dialogs share (the Boards panel's and the Files panel's, Jason 2026-12-07):
 * a native modal `<dialog>`, NOT portalled — inside the panel, so the panel's Escape and
 * click-outside see it as its own (`ActionMenuLinks`) — and the server's refusal in its words.
 */

/** An id as Payload stores it: a numeric relationship given a string is refused. */
export const asId = (id: string): number | string => (/^\d+$/.test(id) ? Number(id) : id)

/** The server's own sentence — a field's, else the error's — or a plain one. */
export const messageOf = (body: unknown, fallback: string): string => {
  const first = (
    body as { errors?: { message?: unknown; data?: { errors?: { message?: unknown }[] } }[] } | null
  )?.errors?.[0]
  const field = first?.data?.errors?.[0]?.message
  if (typeof field === 'string' && field.trim() !== '') return field
  return typeof first?.message === 'string' && first.message.trim() !== ''
    ? first.message
    : fallback
}

export const Dialog = ({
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
