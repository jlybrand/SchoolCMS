'use client'

import { useConfig } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useId, useRef, useState, type FormEvent } from 'react'

import { checkNewMeeting, DISTRICT_TYPE, meetingDay, NEEDS_TYPE } from '@/lib/meetings'

import type { MeetingTypeChoice } from './school-data'

import styles from './SchoolPlane.module.css'

const FAILED = 'The date could not be added. Please try again in a moment.'

/**
 * Meeting DATES, added first (Jason, 2026-12-15): a type and a day, one after another, staying here with
 * the type still chosen, so a year's go in at once. A date needs NO APPROVAL: it is live when it is
 * added. A school's types are SIC and PTA; the district's are its own. The browser's own date box, as
 * "Add an event". The create is REST as the user, so access decides.
 */
export const NewMeetingForm = ({
  meetings,
  types,
  site,
  district,
}: {
  readonly meetings: readonly { readonly date: string; readonly kind: string }[]
  readonly types: readonly MeetingTypeChoice[]
  readonly site: string
  readonly district: boolean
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
  const [added, setAdded] = useState<readonly { date: string; kind: string }[]>([])
  const [kind, setKind] = useState(types.length === 1 ? types[0]!.value : '')
  const [typeError, setTypeError] = useState(false)
  const [busy, setBusy] = useState(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    setTypeError(kind === '')
    if (kind === '') {
      form.querySelector<HTMLInputElement>('input[type="radio"]')?.focus()
      return
    }
    const check = checkNewMeeting(
      new FormData(form).get('date'),
      [...meetings, ...added].filter((meeting) => meeting.kind === kind),
    )
    if (!check.ok) {
      setError(check.error)
      box.current?.focus()
      return
    }
    setError(null)
    setBusy(true)
    const ok = await fetch(`${api}/meetings?depth=0`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenant: Number(site),
        date: check.date,
        ...(district ? { type: DISTRICT_TYPE, districtType: Number(kind) } : { type: kind }),
      }),
    })
      .then((res) => res.ok)
      .catch(() => false)
    setBusy(false)
    if (ok) {
      setAdded((before) => [...before, { date: check.date, kind }])
      if (box.current) box.current.value = ''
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
      <fieldset
        aria-describedby={typeError ? `${id}-type-error` : undefined}
        className={styles.field}
      >
        <legend className={styles.label}>Type of meeting</legend>
        {types.map((type) => (
          <label className={styles.choice} key={type.value}>
            <input
              checked={kind === type.value}
              name="type"
              onChange={() => {
                setKind(type.value)
                setTypeError(false)
                setError(null)
              }}
              type="radio"
              value={type.value}
            />
            {type.label}
          </label>
        ))}
        {typeError ? (
          <p className={styles.error} id={`${id}-type-error`} role="alert">
            {NEEDS_TYPE}
          </p>
        ) : null}
      </fieldset>
      <div className={styles.field}>
        <label className={styles.label} htmlFor={`${id}-date`}>
          Meeting date
        </label>
        <p className={styles.hint} id={`${id}-hint`}>
          Add your dates first, one at a time. A date goes on your site right away.{' '}
          {district
            ? 'Agendas and minutes are added to each meeting, and go live when you publish them.'
            : 'Agendas and minutes are added to each meeting, and the district approves them.'}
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
          {last && !error && !typeError
            ? `${types.find((type) => type.value === last.kind)?.label}: ${meetingDay(last.date)} added.`
            : ''}
        </p>
      </div>
    </form>
  )
}
