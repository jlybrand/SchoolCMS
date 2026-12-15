'use client'

import { useConfig, useFormFields } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useState } from 'react'

import { checkNewMeeting, meetingDay } from '@/lib/sic-meetings'

import styles from './SchoolPlane.module.css'

const FAILED =
  'The date could not be changed. Check that you do not already have a meeting that day.'

const idOf = (value: unknown): string | null =>
  typeof value === 'number' || typeof value === 'string' ? String(value) : null

/**
 * The meeting's DATE, at the top of its agenda and minutes (Jason, 2026-12-15: "the dates need to be on
 * the form"). It is the meeting's, not these papers': saved on its own, at once, with no approval —
 * which the button and the line under it say, since everything else here is sent.
 */
export const MeetingDateField = () => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const router = useRouter()
  const id = useId()
  const meeting = useFormFields(([fields]) => idOf(fields.meeting?.value))
  const [saved, setSaved] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [told, setTold] = useState<{ text: string; bad: boolean } | null>(null)

  useEffect(() => {
    if (meeting === null) return
    let live = true
    void fetch(`${api}/sic-meetings/${meeting}?depth=0`, { credentials: 'include' })
      .then((res) => (res.ok ? (res.json() as Promise<{ date?: unknown }>) : null))
      .then((doc) => {
        if (!live || typeof doc?.date !== 'string') return
        setSaved(doc.date)
        setTyped(doc.date.slice(0, 10))
      })
    return () => {
      live = false
    }
  }, [api, meeting])

  const save = async () => {
    const check = checkNewMeeting(typed, [])
    if (!check.ok) {
      setTold({ text: check.error, bad: true })
      return
    }
    setBusy(true)
    const ok = await fetch(`${api}/sic-meetings/${meeting}?depth=0`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: check.date }),
    })
      .then((res) => res.ok)
      .catch(() => false)
    setBusy(false)
    if (!ok) {
      setTold({ text: FAILED, bad: true })
      return
    }
    setSaved(check.date)
    setTold({ text: `Saved. The meeting is on ${meetingDay(check.date)}.`, bad: false })
    router.refresh()
  }

  const changed = saved !== null && typed !== saved.slice(0, 10)
  return (
    <div className={styles.dateField}>
      <label className={styles.label} htmlFor={`${id}-date`}>
        Meeting date
      </label>
      <div className={styles.dateRow}>
        <input
          aria-describedby={`${id}-hint ${id}-told`}
          aria-invalid={told?.bad ? true : undefined}
          className={styles.input}
          disabled={saved === null}
          id={`${id}-date`}
          onChange={(event) => {
            setTyped(event.target.value)
            setTold(null)
          }}
          type="date"
          value={typed}
        />
        {changed ? (
          <button
            className={styles.button}
            disabled={busy}
            onClick={() => void save()}
            type="button"
          >
            {busy ? 'Saving…' : 'Save the new date'}
          </button>
        ) : null}
      </div>
      <p className={styles.hint} id={`${id}-hint`}>
        A new date shows on your site right away. The agenda and minutes below go to the district
        for approval.
      </p>
      <p className={told?.bad ? styles.error : styles.hint} id={`${id}-told`} role="status">
        {told?.text ?? ''}
      </p>
    </div>
  )
}
