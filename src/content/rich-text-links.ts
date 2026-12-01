import { getPayload } from 'payload'

import config from '@payload-config'

import { fileSizeLabel, fileTypeLabel } from './document-item'
import type { RichTextLink } from './types'

/**
 * Links to library FILES in the words (Jason, 2026-11-19: link to "a media file"), filled in. The
 * mapper leaves each one waiting — `href: ''`, `file: { id }` (`toRichText`) — and this gives it
 * the file's address and its note, "PDF, 240 KB", so nobody opens a 12 MB spreadsheet expecting a
 * page (WCAG 2.4.4; the Document list says the same). One read for everything it is handed.
 *
 * A file that is gone stays waiting and renders as words. Another site's file cannot be stored
 * (`textFilesAreThisSites`); the read is the platform's, as the image fill's is — files are public.
 *
 * Returns a copy; the input is not changed.
 */

export type LinkedFile = { href: string; note: string }

const isWaiting = (value: unknown): value is RichTextLink & { file: { id: string } } =>
  typeof value === 'object' &&
  value !== null &&
  (value as { kind?: unknown }).kind === 'link' &&
  (value as { href?: unknown }).href === '' &&
  typeof (value as { file?: { id?: unknown } }).file?.id === 'string'

const collect = (value: unknown, ids: string[]): void => {
  if (Array.isArray(value)) {
    for (const item of value) collect(item, ids)
    return
  }
  if (typeof value !== 'object' || value === null) return
  if (isWaiting(value)) ids.push(value.file.id)
  for (const child of Object.values(value)) collect(child, ids)
}

/** PURE: every waiting file link in `value` that `files` knows, filled. */
export const fillLinks = <T>(value: T, files: ReadonlyMap<string, LinkedFile>): T => {
  const fill = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(fill)
    if (typeof node !== 'object' || node === null) return node
    if (isWaiting(node)) {
      const found = files.get(node.file.id)
      return found
        ? { ...node, href: found.href, file: { id: node.file.id, note: found.note } }
        : node
    }
    return Object.fromEntries(Object.entries(node).map(([k, v]) => [k, fill(v)]))
  }
  return fill(value) as T
}

/** "PDF, 240 KB"; an image says "Image". */
const noteOf = (doc: Record<string, unknown>): string => {
  const mime = typeof doc.mimeType === 'string' ? doc.mimeType : ''
  const type = mime.startsWith('image/') ? 'Image' : fileTypeLabel(mime)
  const size = fileSizeLabel(doc.filesize)
  return size ? `${type}, ${size}` : type
}

export const fillRichTextLinks = async <T>(value: T): Promise<T> => {
  const ids: string[] = []
  collect(value, ids)
  const unique = [...new Set(ids)]
  if (unique.length === 0) return value

  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'resources',
    where: { id: { in: unique } },
    limit: unique.length,
    depth: 0,
    // No `select`: Payload works a file's `url` out from its `filename` as it reads.
    overrideAccess: true,
  })
  const files = new Map<string, LinkedFile>(
    docs.flatMap((doc) => {
      const row = doc as unknown as Record<string, unknown>
      return typeof row.url === 'string' && row.url !== ''
        ? [[String(doc.id), { href: row.url, note: noteOf(row) }] as const]
        : []
    }),
  )
  return fillLinks(value, files)
}
