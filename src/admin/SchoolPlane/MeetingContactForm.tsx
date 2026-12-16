'use client'

import { useConfig } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useId, useState, type FormEvent } from 'react'

import { contactProblem } from '@/lib/meeting-reminders'

import type { MeetingContact } from './school-data'

import styles from './SchoolPlane.module.css'

const FAILED = 'This could not be saved. Please try again in a moment.'
const EVERYONE = 'everyone'
const OTHER = 'other'

/**
 * Who is emailed when an SIC agenda or minutes are missing (Jason, 2026-12-16): every manager, one of
 * them, or someone else by name and email. One answer a school, saved at once with no approval, and
 * never on the website. REST as the user, so access decides.
 */
export const MeetingContactForm = ({
  site,
  contact,
  managers,
  when,
}: {
  readonly site: string
  readonly contact: MeetingContact
  readonly managers: readonly { readonly id: string; readonly name: string }[]
  /** "7 and 2 days before…", from the district's setting. */
  readonly when: string
}) => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const router = useRouter()
  const id = useId()
  const [who, setWho] = useState(contact.manager ?? (contact.email === '' ? EVERYONE : OTHER))
  const [error, setError] = useState<{ path: string; message: string } | null>(null)
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = event.currentTarget
    const values = new FormData(form)
    const typed = (key: string) => String(values.get(key) ?? '').trim()
    const other = { name: typed('name'), email: typed('email') }
    setSaid('')
    const problem =
      who !== OTHER
        ? null
        : other.name === '' && other.email === ''
          ? { path: 'name', message: 'Enter the person’s name.' }
          : contactProblem(other)
    setError(problem)
    if (problem) {
      form.querySelector<HTMLInputElement>(`input[name="${problem.path}"]`)?.focus()
      return
    }
    setBusy(true)
    const ok = await fetch(
      `${api}/meeting-contacts${contact.id === null ? '' : `/${contact.id}`}?depth=0`,
      {
        method: contact.id === null ? 'POST' : 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(contact.id === null ? { tenant: Number(site) } : {}),
          manager: who === EVERYONE || who === OTHER ? null : Number(who),
          name: who === OTHER ? other.name : null,
          email: who === OTHER ? other.email : null,
        }),
      },
    )
      .then((res) => res.ok)
      .catch(() => false)
    setBusy(false)
    if (ok) {
      setSaid('Saved.')
      router.refresh()
    } else setError({ path: 'form', message: FAILED })
  }

  const choice = (value: string, label: string) => (
    <label className={styles.choice} key={value}>
      <input
        checked={who === value}
        name="who"
        onChange={() => {
          setWho(value)
          setError(null)
          setSaid('')
        }}
        type="radio"
        value={value}
      />
      {label}
    </label>
  )
  const box = (name: 'name' | 'email', label: string, value: string) => (
    <div className={styles.field}>
      <label className={styles.label} htmlFor={`${id}-${name}`}>
        {label}
      </label>
      <input
        aria-describedby={error?.path === name ? `${id}-${name}-error` : undefined}
        aria-invalid={error?.path === name ? true : undefined}
        autoComplete="off"
        className={styles.input}
        defaultValue={value}
        id={`${id}-${name}`}
        name={name}
        type={name === 'email' ? 'email' : 'text'}
      />
      {error?.path === name ? (
        <p className={styles.error} id={`${id}-${name}-error`} role="alert">
          {error.message}
        </p>
      ) : null}
    </div>
  )

  return (
    <form className={styles.form} noValidate onSubmit={(e) => void onSubmit(e)}>
      <fieldset aria-describedby={`${id}-when`} className={styles.field}>
        <legend className={styles.label}>Who should we email?</legend>
        <p className={styles.hint} id={`${id}-when`}>
          {when} This is never shown on your website.
        </p>
        {choice(EVERYONE, 'Everyone who manages this website')}
        {managers.map((manager) => choice(manager.id, manager.name))}
        {choice(OTHER, 'Someone else')}
      </fieldset>
      {who === OTHER ? (
        <>
          {box('name', 'Name', contact.name)}
          {box('email', 'Email', contact.email)}
        </>
      ) : null}
      <div>
        {error?.path === 'form' ? (
          <p className={styles.error} role="alert">
            {error.message}
          </p>
        ) : null}
        <button className={styles.button} disabled={busy} type="submit">
          {busy ? 'Saving…' : 'Save'}
        </button>
        <p className={styles.hint} role="status">
          {said}
        </p>
      </div>
    </form>
  )
}
