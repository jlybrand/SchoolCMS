'use client'

import { useConfig } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import styles from './SchoolPlane.module.css'

/**
 * Removes a meeting's date — one added by mistake, or cancelled — after asking once, in place. Only
 * offered for a meeting with no agenda or minutes; the server refuses any other (`keepMeetingWithPapers`).
 */
export const RemoveMeetingButton = ({
  id,
  day,
}: {
  readonly id: number | string
  readonly day: string
}) => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const remove = async () => {
    setBusy(true)
    const ok = await fetch(`${api}/sic-meetings/${id}`, {
      method: 'DELETE',
      credentials: 'include',
    })
      .then((res) => res.ok)
      .catch(() => false)
    setBusy(false)
    setFailed(!ok)
    if (ok) router.refresh()
  }

  if (!asking)
    return (
      <button className={styles.textButton} onClick={() => setAsking(true)} type="button">
        Remove<span className={styles.hidden}> {day}</span>
      </button>
    )
  return (
    <span>
      <button
        // Asked in the same place, so the answer is where the reader already is.
        autoFocus
        className={styles.textButton}
        disabled={busy}
        onClick={() => void remove()}
        type="button"
      >
        Yes, remove {day}
      </button>{' '}
      <button className={styles.textButton} onClick={() => setAsking(false)} type="button">
        Keep it
      </button>
      {failed ? (
        <span className={styles.error} role="alert">
          {' '}
          It could not be removed. Please try again in a moment.
        </span>
      ) : null}
    </span>
  )
}
