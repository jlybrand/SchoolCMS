'use client'

import { useDocumentInfo, useField, useForm } from '@payloadcms/ui'
import type { RelationshipFieldClientComponent } from 'payload'
import { useEffect, useState } from 'react'

import {
  fileOptions,
  pageOptions,
  parseTargetValue,
  targetValue,
  type FileRow,
  type PageRow,
  type TargetOption,
} from './link-targets'
import styles from './LinkTargetField.module.css'

type Target = { relationTo: string; value: number | string | { id: number | string } } | null

type Choices = { pages: TargetOption[]; files: TargetOption[] }

const get = async <T,>(url: string): Promise<T> => {
  const response = await fetch(url, { credentials: 'include' })
  if (!response.ok) throw new Error(String(response.status))
  return (await response.json()) as T
}

/** The site the document being edited belongs to — its pages and files are the choices. */
const tenantOf = async (collection: string, id: number | string): Promise<string | null> => {
  const doc = await get<{ tenant?: unknown }>(`/api/${collection}/${String(id)}?depth=0&draft=true`)
  const tenant =
    typeof doc.tenant === 'object' && doc.tenant !== null
      ? (doc.tenant as { id?: unknown }).id
      : doc.tenant
  return typeof tenant === 'number' || typeof tenant === 'string' ? String(tenant) : null
}

const loadChoices = async (tenant: string | null): Promise<Choices> => {
  const where = tenant ? `&where[tenant][equals]=${encodeURIComponent(tenant)}` : ''
  const [pages, files] = await Promise.all([
    get<{ docs: PageRow[] }>(`/api/pages?depth=0&pagination=false&draft=true${where}`),
    get<{ docs: FileRow[] }>(`/api/resources?depth=0&pagination=false${where}`),
  ])
  return { pages: pageOptions(pages.docs), files: fileOptions(files.docs) }
}

/**
 * The link dialog's "Page or file" (Jason, 2026-11-19: link to "any page on the website … a media
 * file") — one native `<select>`: this site's pages in site order, with their addresses, then its
 * files with their kind. Native, not Payload's react-select picker, which fails axe
 * (payload-select-fails-axe); a `<select>` is one tab stop, typing a letter jumps to it, and a
 * screen reader announces the groups.
 *
 * Stores what Payload's own picker would — `{ relationTo, value }` — so the link node, its
 * validation and the content mapper are unchanged (`dd2LinkFields`).
 *
 * The choices are the SITE's: the document being edited is read for its tenant, and the lists are
 * asked for that tenant only. A school manager's access returns only their own site anyway; this
 * keeps the district's 28 sites out of one list. Another site's file is also refused on save
 * (`textFilesAreThisSites`).
 */
export const LinkTargetField: RelationshipFieldClientComponent = ({ field, path, readOnly }) => {
  const { value, setValue, showError, errorMessage, disabled } = useField<Target>({
    potentiallyStalePath: path,
  })
  const { dispatchFields } = useForm()
  const { id, collectionSlug } = useDocumentInfo()
  const [choices, setChoices] = useState<Choices | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let live = true
    void (async () => {
      try {
        const tenant = id && collectionSlug ? await tenantOf(collectionSlug, id) : null
        const loaded = await loadChoices(tenant)
        if (live) setChoices(loaded)
      } catch {
        if (live) setFailed(true)
      }
    })()
    return () => {
      live = false
    }
  }, [id, collectionSlug])

  const ref = value?.value
  const chosenId = typeof ref === 'object' && ref !== null ? ref.id : ref
  const current = value && chosenId !== undefined ? targetValue(value.relationTo, chosenId) : ''
  const selectId = `field-${path.replace(/\./g, '__')}`
  const errorId = `${selectId}-error`
  const label = typeof field.label === 'string' ? field.label : 'Page or file'

  return (
    <div className={`field-type ${styles.field}`}>
      <label className="field-label" htmlFor={selectId}>
        {label}
        {field.required ? <span className="required">*</span> : null}
      </label>
      <select
        aria-describedby={showError && errorMessage ? errorId : undefined}
        aria-invalid={showError ? true : undefined}
        className={styles.select}
        disabled={Boolean(readOnly || disabled) || choices === null}
        id={selectId}
        onChange={(event) => {
          const chosen = parseTargetValue(event.target.value)
          setValue(chosen)
          /**
           * A choice is a valid value at once. Without this the field keeps the "required" flag
           * from before the choice until the server answers — and Payload's drawer shares one
           * abort signal between its change and save requests, so a Save pressed in that moment
           * failed on the stale flag (2026-11-19). The page's own save still checks everything.
           */
          if (chosen) dispatchFields({ type: 'UPDATE', path, valid: true, errorMessage: '' })
        }}
        value={current}
      >
        <option value="">
          {failed
            ? 'The pages and files could not be loaded — close and try again'
            : choices === null
              ? 'Loading this site’s pages and files…'
              : 'Choose a page or a file'}
        </option>
        {choices?.pages.length ? (
          <optgroup label="Pages">
            {choices.pages.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </optgroup>
        ) : null}
        {choices?.files.length ? (
          <optgroup label="Files">
            {choices.files.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </optgroup>
        ) : null}
      </select>
      {showError && errorMessage ? (
        <p className={styles.error} id={errorId} role="alert">
          {errorMessage}
        </p>
      ) : null}
    </div>
  )
}
