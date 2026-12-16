'use client'

import { toast, useField, useForm, useFormFields } from '@payloadcms/ui'
import type { BlocksFieldClientComponent } from 'payload'
import { useEffect, useMemo, useSyncExternalStore } from 'react'

import { relationshipIdOf } from '@/access/predicates'

import {
  CLIPBOARD_KEY,
  copiedSection,
  pastedFields,
  pasteRefusal,
  withSite,
} from './copied-section'
import styles from './PasteSection.module.css'

/**
 * "Paste section", after "Add Section" on a page and in each of its columns (Jason, 2026-12-16), once a section has
 * been copied with "Copy" in its … menu. Adds a NEW section at the end; nothing is replaced and the
 * original stays. The rules are `copied-section.ts`; `schoolLayoutGate` still judges the save.
 *
 * The copy is Payload's own, in the browser (its "Copy" keeps it in `localStorage`); this only reads it, and
 * notes the site it is from.
 */
const CHANGED = 'dd2:section-copied'

const read = (): string | null => {
  try {
    return window.localStorage.getItem(CLIPBOARD_KEY)
  } catch {
    return null
  }
}

const subscribe = (changed: () => void) => {
  window.addEventListener('storage', changed)
  window.addEventListener(CHANGED, changed)
  return () => {
    window.removeEventListener('storage', changed)
    window.removeEventListener(CHANGED, changed)
  }
}

/** Payload's ids for rows: 24 hex characters. */
const newId = (): string =>
  [...crypto.getRandomValues(new Uint8Array(12))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')

const useSite = (): string | null =>
  relationshipIdOf(useFormFields(([fields]) => fields.tenant?.value) as never) ?? null

/** Payload says nothing when a section is copied: after its button is pressed, note the site and tell the rest. */
const useNoteCopies = (site: string | null, on: boolean) => {
  useEffect(() => {
    if (!on || site === null) return
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.array-actions__copy'))
        return
      // After Payload's own handler, which writes the copy.
      setTimeout(() => {
        const noted = withSite(read(), site)
        try {
          if (noted !== null) window.localStorage.setItem(CLIPBOARD_KEY, noted)
        } catch {
          // No room, or storage refused: Payload has said so already.
        }
        window.dispatchEvent(new Event(CHANGED))
      })
    }
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [site, on])
}

export const PasteSection: BlocksFieldClientComponent = ({ field, path, readOnly }) => {
  const raw = useSyncExternalStore(subscribe, read, () => null)
  const copied = useMemo(() => copiedSection(raw), [raw])
  const site = useSite()
  const { addFieldRow } = useForm()
  const { blocksFilterOptions, disabled, rows } = useField({ hasRows: true, path })
  const inColumn = path.includes('.')
  useNoteCopies(site, !inColumn)

  if (copied === null || readOnly || disabled) return null

  const { name } = copied

  const paste = () => {
    const refusal = pasteRefusal(copied, {
      site,
      allowed: [
        ...field.blocks.map(({ slug }) => slug),
        ...(field.blockReferences ?? []).map((block) =>
          typeof block === 'string' ? block : block.slug,
        ),
      ],
      mayAdd: Array.isArray(blocksFilterOptions) ? blocksFilterOptions : null,
      inColumn,
    })
    if (refusal !== null) {
      toast.error(refusal)
      return
    }
    const rowIndex = rows?.length ?? 0
    addFieldRow({
      blockType: copied.blockType,
      path,
      rowIndex,
      schemaPath: path,
      subFieldState: pastedFields(copied, newId) as never,
    })
    toast.success(`“${name}” pasted at the end. Drag it to where you want it.`)
    // Payload's own id for a section's row, once it is drawn.
    setTimeout(
      () =>
        document
          .getElementById(`${path.replaceAll('.', '-')}-row-${rowIndex}`)
          ?.scrollIntoView({ block: 'center' }),
      100,
    )
  }

  return (
    <button className={styles.button} data-paste-section onClick={paste} type="button">
      Paste section: {name}
    </button>
  )
}
