'use client'

import { useRouter } from 'next/navigation'
import { useId, useState } from 'react'

import type { SentenceRow as Row } from '@/content/translation-screen'
import { readableParts } from '@/lib/translation/readable'
import { tagsMatch } from '@/lib/translation/tagged'

import { CorrectionEditor } from './CorrectionEditor'
import styles from './Translations.module.css'

/**
 * One sentence on the "Translations" screen (Phase 7 PR 3): the English, what visitors get, and —
 * for the district — Correct, which opens the sentence in the correction editor. A correction must
 * keep every highlighted part (`tagsMatch`, checked here and again on the server). Saving goes
 * through Payload's own API; the screen then refreshes. Remove correction returns the sentence to
 * the machine's translation.
 */
const Readable = ({ source }: { source: string }) => (
  <>
    {readableParts(source).map((part, index) =>
      part.marked ? (
        <mark className={styles.marked} key={index}>
          {part.text}
        </mark>
      ) : (
        <span key={index}>{part.text}</span>
      ),
    )}
  </>
)

const LOST_PART =
  'Keep each highlighted part of the sentence — its link or formatting — once. Type the words around and inside it.'

export const SentenceRow = ({
  row,
  locale,
  language,
}: {
  readonly row: Row
  readonly locale: string
  /** The language's name in its own script, "Español". */
  readonly language: string
}) => {
  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const errorId = useId()
  const shown = row.correction ?? row.machine

  const open = () => {
    setValue(shown ?? row.source)
    setError(null)
    setEditing(true)
  }

  const save = async () => {
    if (value.replace(/<[^>]+>/g, '').trim() === '') {
      setError('Type the correction.')
      return
    }
    if (!tagsMatch(row.source, value)) {
      setError(LOST_PART)
      return
    }
    setBusy(true)
    const res = row.correctionId
      ? await fetch(`/api/translation-overrides/${row.correctionId}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: value }),
        })
      : await fetch('/api/translation-overrides', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceHash: row.key, locale, source: row.source, text: value }),
        })
    setBusy(false)
    if (!res.ok) {
      setError('That correction could not be saved. Please try again.')
      return
    }
    setEditing(false)
    router.refresh()
  }

  const remove = async () => {
    if (!row.correctionId) return
    setBusy(true)
    const res = await fetch(`/api/translation-overrides/${row.correctionId}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    setBusy(false)
    if (res.ok) router.refresh()
    else setError('That correction could not be removed. Please try again.')
  }

  return (
    <tr>
      <td>
        <Readable source={row.source} />
      </td>
      <td lang={locale}>
        {editing ? (
          <div className={styles.editing}>
            <CorrectionEditor
              initial={value}
              label={`Correction in ${language}`}
              lang={locale}
              onChange={(next) => {
                setValue(next)
                setError(null)
              }}
            />
            <p className={styles.error} id={errorId} lang="en" role="alert">
              {error ?? ''}
            </p>
            <div className={styles.actions} lang="en">
              <button
                aria-describedby={error ? errorId : undefined}
                className="btn btn--style-primary btn--size-small"
                disabled={busy}
                onClick={() => void save()}
                type="button"
              >
                Save correction
              </button>
              <button
                className="btn btn--style-secondary btn--size-small"
                disabled={busy}
                onClick={() => setEditing(false)}
                type="button"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : shown ? (
          <Readable source={shown} />
        ) : (
          '—'
        )}
      </td>
      <td>
        {row.correction
          ? 'Corrected by the district'
          : row.machine
            ? 'Machine translation'
            : 'Not translated yet'}
      </td>
      <td>
        {editing ? null : (
          <div className={styles.actions}>
            <button
              className="btn btn--style-secondary btn--size-small"
              disabled={busy}
              onClick={open}
              type="button"
            >
              Correct
              <span className={styles.hidden}>
                {' '}
                “
                {readableParts(row.source)
                  .map((p) => p.text)
                  .join('')}
                ”
              </span>
            </button>
            {row.correctionId ? (
              <button
                className="btn btn--style-secondary btn--size-small"
                disabled={busy}
                onClick={() => void remove()}
                type="button"
              >
                Remove correction
                <span className={styles.hidden}>
                  {' '}
                  of “
                  {readableParts(row.source)
                    .map((p) => p.text)
                    .join('')}
                  ”
                </span>
              </button>
            ) : null}
            {error && !editing ? (
              <p className={styles.error} role="alert">
                {error}
              </p>
            ) : null}
          </div>
        )}
      </td>
    </tr>
  )
}
