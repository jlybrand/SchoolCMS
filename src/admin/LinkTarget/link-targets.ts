import { fileTypeLabel } from '@/content/document-item'

/**
 * The link dialog's choices — this site's pages and files — as PURE functions of what the API
 * returned, so the order and the wording are tested without a browser (`tests/unit/link-targets.test.ts`).
 */

export type PageRow = { id: number | string; title?: unknown; slug?: unknown; parent?: unknown }
export type FileRow = { id: number | string; title?: unknown; mimeType?: unknown }
export type TargetOption = { value: string; label: string }

const idOf = (ref: unknown): string | null => {
  const id = typeof ref === 'object' && ref !== null ? (ref as { id?: unknown }).id : ref
  return typeof id === 'number' || typeof id === 'string' ? String(id) : null
}
const textOf = (value: unknown, fallback: string) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback

/** `relationTo:id` — one select, two collections. */
export const targetValue = (relationTo: string, id: number | string) =>
  `${relationTo}:${String(id)}`

export const parseTargetValue = (
  value: string,
): { relationTo: 'pages' | 'resources'; value: number } | null => {
  const match = /^(pages|resources):(\d+)$/.exec(value)
  return match ? { relationTo: match[1] as 'pages' | 'resources', value: Number(match[2]) } : null
}

/**
 * Pages in SITE ORDER — each under its parent, A–Z among siblings — labelled with the page's
 * address, so two pages with one title can be told apart. The front page ("home") is `/`.
 * Nesting shows as indentation a screen reader does not read out; the address says where it is.
 */
export const pageOptions = (rows: readonly PageRow[]): TargetOption[] => {
  const byParent = new Map<string | null, PageRow[]>()
  const ids = new Set(rows.map((row) => String(row.id)))
  for (const row of rows) {
    const parent = idOf(row.parent)
    const key = parent !== null && ids.has(parent) ? parent : null
    byParent.set(key, [...(byParent.get(key) ?? []), row])
  }
  const out: TargetOption[] = []
  const walk = (parent: string | null, depth: number, path: string) => {
    const children = [...(byParent.get(parent) ?? [])].sort((a, b) =>
      textOf(a.title, '').localeCompare(textOf(b.title, ''), 'en', { sensitivity: 'base' }),
    )
    for (const row of children) {
      const slug = textOf(row.slug, String(row.id))
      const here = depth === 0 && slug === 'home' ? '/' : `${path}/${slug}`
      out.push({
        value: targetValue('pages', row.id),
        label: `${'   '.repeat(depth)}${textOf(row.title, 'Untitled')} (${here})`,
      })
      walk(String(row.id), depth + 1, here === '/' ? '' : here)
    }
  }
  walk(null, 0, '')
  return out
}

/** Files A–Z, each with what kind it is: "Supply list (PDF)". */
export const fileOptions = (rows: readonly FileRow[]): TargetOption[] =>
  [...rows]
    .sort((a, b) =>
      textOf(a.title, '').localeCompare(textOf(b.title, ''), 'en', { sensitivity: 'base' }),
    )
    .map((row) => {
      const mime = typeof row.mimeType === 'string' ? row.mimeType : ''
      const kind = mime.startsWith('image/') ? 'Image' : fileTypeLabel(mime)
      return {
        value: targetValue('resources', row.id),
        label: `${textOf(row.title, 'Untitled')} (${kind})`,
      }
    })
