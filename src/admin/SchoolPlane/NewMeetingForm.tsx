'use client'

import { useConfig } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState, type FormEvent } from 'react'

import { checkNewMeeting, meetingDay } from '@/lib/sic-meetings'

import styles from './SchoolPlane.module.css'

const FAILED = 'The date could not be added. Please try again in a moment.'

/**
 * A school's SIC meeting DATES, added first (Jason, 2026-12-15): one after another, staying here, so a
 * year's go in at once. A date needs NO APPROVAL: it is live when it is added. The browser's own date
 * box, as "Add an event". The create is REST as the user, so access decides.
 */
export const NewMeetingForm = ({
  dates,
  school,
}: {
  readonly dates: readonly string[]
  readonly school: string
}) => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const router = useRouter()
  const id = useId()
  const box = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  /** Added this visit: told at once, and counted as taken before the list below has caught up. */
  const [added, setAdded] = useState<readonly string[]>([])
  const [busy, setBusy] = useState(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const check = checkNewMeeting(
      new FormData(form).get('date'),
      [...dates, ...added].map((date) => ({ date })),
    )
    if (!check.ok) {
      setError(check.error)
      box.current?.focus()
      return
    }
    setError(null)
    setBusy(true)
    const ok = await fetch(`${api}/sic-meetings?depth=0`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenant: Number(school), date: check.date }),
    })
      .then((res) => res.ok)
      .catch(() => false)
    setBusy(false)
    if (ok) {
      setAdded((before) => [...before, check.date])
      form.reset()
      router.refresh()
    } else {
      setError(FAILED)
    }
    // Ready for the next date.
    box.current?.focus()
  }

  const last = added[added.length - 1]
  return (
    <form className={styles.form} noValidate onSubmit={(e) => void onSubmit(e)}>
      <div className={styles.field}>
        <label className={styles.label} htmlFor={`${id}-date`}>
          Meeting date
        </label>
        <p className={styles.hint} id={`${id}-hint`}>
          Add your dates first, one at a time. A date goes on your site right away. Agendas and
          minutes are added to each meeting, and the district approves them.
        </p>
        <input
          aria-describedby={error ? `${id}-error ${id}-hint` : `${id}-hint`}
          aria-invalid={error ? true : undefined}
          className={styles.input}
          id={`${id}-date`}
          name="date"
          ref={box}
          type="date"
        />
        {error ? (
          <p className={styles.error} id={`${id}-error`} role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <div>
        <button className={styles.button} disabled={busy} type="submit">
          {busy ? 'Adding…' : 'Add this date'}
        </button>
        <p className={styles.hint} role="status">
          {last && !error ? `${meetingDay(last)} added.` : ''}
        </p>
      </div>
    </form>
  )
}
