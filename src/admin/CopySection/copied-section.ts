/**
 * A SECTION COPIED, TO PASTE ELSEWHERE (Jason, 2026-12-16: "copy a section I've already built out and insert it
 * elsewhere on the page, such as inside a column"). PURE: what was copied, whether it may go here, and the
 * fields of the new one.
 *
 * Payload's own "Copy" on a section leaves it in the browser under `CLIPBOARD_KEY`; only its PASTE falls
 * short: it overwrites a section, and refuses the page's into a column whatever was copied (it wants every
 * type one list allows to be allowed in the other). `PasteSection` reads the same copy and ADDS a section.
 */

import { FIRST_COLUMNS } from '@/lib/column-layouts'

/** Payload's (`ClipboardAction/clipboardUtilities`, 3.93). */
export const CLIPBOARD_KEY = '_payloadClipboard'

type FieldState = Record<string, unknown>

export type CopiedSection = {
  blockType: string
  /** Its name on screen: "Cards". */
  name: string
  /** The site of the page it was copied from; see `withSite`. */
  site: string
  /** Its fields, by path inside the section: `content`, `cards.0.title`. */
  fields: Record<string, FieldState>
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parsed = (raw: string | null): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(raw ?? 'null')
    // One section only: "Copy all" has no `rowIndex`, and a row of cards is an `array`.
    return isObject(value) && value.type === 'blocks' && typeof value.rowIndex === 'number'
      ? value
      : null
  } catch {
    return null
  }
}

/**
 * The same copy, saying which site it is from — Payload's does not, and a section can point at one site's own
 * files, calendars and boards. Null when there is nothing to add to.
 */
export const withSite = (raw: string | null, site: string): string | null => {
  const copy = parsed(raw)
  return copy === null ? null : JSON.stringify({ ...copy, site })
}

export const copiedSection = (raw: string | null): CopiedSection | null => {
  const copy = parsed(raw)
  if (copy === null || typeof copy.site !== 'string' || !isObject(copy.data)) return null
  const prefix = `${String(copy.path)}.${String(copy.rowIndex)}.`
  const fields = Object.fromEntries(
    Object.entries(copy.data).flatMap(([path, state]) =>
      path.startsWith(prefix) && isObject(state) ? [[path.slice(prefix.length), state]] : [],
    ),
  )
  const blockType = fields.blockType?.value
  if (typeof blockType !== 'string') return null
  // The copy lists every type its list allows, labels and all.
  const type = (Array.isArray(copy.blocks) ? copy.blocks : []).find(
    (block) => isObject(block) && block.slug === blockType,
  ) as { labels?: { singular?: unknown } } | undefined
  const label = type?.labels?.singular
  return {
    blockType,
    name: typeof label === 'string' ? label : 'This section',
    site: copy.site,
    fields,
  }
}

/** Why it cannot go here, in words for a person; null when it can. */
export const pasteRefusal = (
  { blockType, name, site }: CopiedSection,
  here: {
    site: string | null
    /** What this list may hold, and what this person may add to it (null: all of those). */
    allowed: readonly string[]
    mayAdd: readonly string[] | null
    inColumn: boolean
  },
): string | null => {
  if (!here.allowed.includes(blockType))
    return here.inColumn
      ? `“${name}” can’t go inside a column. Paste it on the page itself.`
      : `“${name}” can’t go here.`
  if (blockType === FIRST_COLUMNS && here.mayAdd !== null && !here.mayAdd.includes(blockType))
    return '“Columns” is now “Two columns”, “Three columns” and others. Add one of those, then copy what is in each column.'
  if (here.mayAdd !== null && !here.mayAdd.includes(blockType))
    return `Only the district can add “${name}”.`
  if (site !== here.site)
    return `“${name}” was copied from another site, and may use that site’s files or calendars. Copy one from this site, or add a new one.`
  return null
}

/**
 * The new section's fields. Every id in it is new — it and the original are two sections from now on — and only
 * what a person filled in is carried: whether a field is right, and how it is drawn, is worked out anew.
 */
export const pastedFields = (
  { fields }: CopiedSection,
  newId: () => string,
): Record<string, FieldState> => {
  const ids = new Map<string, string>()
  const idAt = (path: string): string => {
    const known = ids.get(path)
    if (known !== undefined) return known
    const id = newId()
    ids.set(path, id)
    return id
  }
  /** A section's own id, or a row's inside it: never a field that happens to be called "id". */
  const isRowId = (path: string) => path === 'id' || /(^|\.)\d+\.id$/.test(path)

  return Object.fromEntries(
    Object.entries(fields).map(([path, state]) => {
      const value = isRowId(path) ? idAt(path) : state.value
      return [
        path,
        {
          value,
          initialValue: value,
          valid: true,
          passesCondition: state.passesCondition !== false,
          ...(state.disableFormData === true ? { disableFormData: true } : {}),
          ...(Array.isArray(state.rows)
            ? {
                rows: state.rows.map((row: unknown, i) => ({
                  id: idAt(`${path}.${i}.id`),
                  ...(isObject(row) && typeof row.blockType === 'string'
                    ? { blockType: row.blockType }
                    : {}),
                })),
              }
            : {}),
        },
      ]
    }),
  )
}
