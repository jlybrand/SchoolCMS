'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'

import type { ReviewCheck } from '@/content/translation-screen'

import styles from './Translations.module.css'

/**
 * THE REVIEW HOLD ON THE TRANSLATIONS SCREEN (`08` §8.1, Phase 7 PR 4; Jason, 2026-12-09) — for a
 * page or post flagged "Requires Translation Review", in the language being shown: held, checked,
 * or checked before the English changed; and "Mark as checked" / "Take back the check". What a
 * check covers is decided on the server (the content key), never here.
 */
export const ReviewControls = ({
  docCollection,
  docId,
  locale,
  language,
  check,
}: {
  readonly docCollection: 'pages' | 'posts'
  readonly docId: string
  readonly locale: string
  readonly language: string
  readonly check: ReviewCheck | null
}) => {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const noun = docCollection === 'posts' ? 'post' : 'page'
  const when = check?.at
    ? new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(
        new Date(check.at),
      )
    : ''

  const send = async (method: 'POST' | 'PATCH' | 'DELETE') => {
    setBusy(true)
    setError(null)
    const res = await fetch(
      method === 'POST'
        ? '/api/translation-verifications'
        : `/api/translation-verifications/${check?.id}`,
      {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        ...(method === 'DELETE' ? {} : { body: JSON.stringify({ docCollection, docId, locale }) }),
      },
    )
    setBusy(false)
    if (!res.ok) {
      setError('That did not save. Please try again.')
      return
    }
    router.refresh()
  }

  return (
    <section aria-label="Translation review" className={styles.review} id="translation-review">
      {check === null ? (
        <p role="status">
          <strong>Held in English in {language}</strong> until someone checks it. Read the sentences
          below, correct any that need it, then mark it checked.
        </p>
      ) : check.current ? (
        <p role="status">
          <strong>
            Checked by {check.by} on {when}.
          </strong>{' '}
          Visitors get this translation.
        </p>
      ) : (
        <p role="status">
          <strong>The English changed after it was checked</strong> on {when}. The {noun} is held in
          English in {language} until it is checked again.
        </p>
      )}
      <div className={styles.actions}>
        {check === null || !check.current ? (
          <button
            className="btn btn--style-primary btn--size-small"
            disabled={busy}
            onClick={() => void send(check === null ? 'POST' : 'PATCH')}
            type="button"
          >
            Mark as checked
          </button>
        ) : (
          <button
            className="btn btn--style-secondary btn--size-small"
            disabled={busy}
            onClick={() => void send('DELETE')}
            type="button"
          >
            Take back the check
          </button>
        )}
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  )
}
