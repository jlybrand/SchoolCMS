/**
 * The Resources library's rules (Jason, 2026-11-13). PURE. One library, two kinds of file:
 *
 * - IMAGE: alt text, unless marked decorative (CLAUDE.md rule 7 — this is the rule the field
 *   validation and the `beforeValidate` hook both ask).
 * - DOCUMENT: its accessibility attestation (`07` §5). The platform records it; it does not
 *   remediate. `not-attested` documents are the district's work queue.
 *
 * Nothing else: no video (YouTube only — Jason). An SVG is an image, but only the district's (Jason,
 * 2026-12-11): it is code, and could carry script. Payload refuses one that does, and every one is served
 * sandboxed (`svg-headers.ts`).
 */

export type ResourceKind = 'image' | 'document'

const RASTER = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'] as const

export const SVG = 'image/svg+xml'

const IMAGES = [...RASTER, SVG] as const

const DOCUMENTS = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
] as const

/** What an upload may be — Payload refuses anything else before it is stored. */
export const ACCEPTED_MIME_TYPES: readonly string[] = [...IMAGES, ...DOCUMENTS]

export type Problem = { path: string; message: string }

/** The types a file of this kind may be replaced with (Jason, 2026-11-16); an SVG, for the district. */
export const mimeTypesFor = (kind: ResourceKind, { svg }: { svg: boolean }): readonly string[] =>
  kind === 'image' ? (svg ? IMAGES : RASTER) : DOCUMENTS

/** A NEW file that is an SVG, from someone who is not the district (Jason, 2026-12-11). */
export const svgUploadProblems = ({
  mimeType,
  mayUploadSvg,
}: {
  mimeType: string | null | undefined
  mayUploadSvg: boolean
}): Problem[] =>
  mimeType === SVG && !mayUploadSvg
    ? [
        {
          path: 'file',
          message: 'Only the district can upload an SVG. Upload a PNG or JPEG of it instead.',
        },
      ]
    : []

export const kindOf = (mimeType: string | null | undefined): ResourceKind | null => {
  if (!mimeType) return null
  if ((IMAGES as readonly string[]).includes(mimeType)) return 'image'
  if ((DOCUMENTS as readonly string[]).includes(mimeType)) return 'document'
  return null
}

/**
 * Two answers (Jason, 2026-11-16): checked, or not checked yet. There is no "not needed" — a form
 * to print is a document like any other, and is listed for checking until someone checks it.
 */
export const REMEDIATION_STATUSES = ['attested', 'not-attested'] as const

/**
 * Replacing a file (Jason, 2026-11-16): an image for an image, a document for a document, so
 * every page using it still makes sense — an Image section never gets a PDF. A type the library
 * doesn't take at all is left to `resourceProblems`' own refusal.
 */
export const replacementProblems = (
  originalMimeType: string | null | undefined,
  newMimeType: string | null | undefined,
): Problem[] => {
  const was = kindOf(originalMimeType)
  const now = kindOf(newMimeType)
  if (was === null || now === null || was === now) return []
  return [
    { path: 'file', message: 'Replace an image with an image, or a document with a document.' },
  ]
}

const filled = (value: unknown) => typeof value === 'string' && value.trim() !== ''

export const resourceProblems = (file: {
  mimeType?: string | null | undefined
  alt?: unknown
  isDecorative?: unknown
  remediationStatus?: unknown
}): Problem[] => {
  const kind = kindOf(file.mimeType)
  if (kind === null) {
    return [
      {
        path: 'file',
        message:
          'That kind of file can’t go in the library. Upload an image or a document; put video on YouTube.',
      },
    ]
  }
  if (kind === 'image' && file.isDecorative !== true && !filled(file.alt)) {
    return [
      {
        path: 'alt',
        message: 'Describe the image for people who can’t see it, or mark it decorative.',
      },
    ]
  }
  if (
    kind === 'document' &&
    !(REMEDIATION_STATUSES as readonly unknown[]).includes(file.remediationStatus)
  ) {
    return [
      {
        path: 'remediationStatus',
        message: 'Say whether this document has been checked for accessibility.',
      },
    ]
  }
  return []
}

/** "Forms, lunch ,forms" → ["Forms", "lunch"]: trimmed, no empties, no repeats in any case. */
export const parseTags = (value: unknown): string[] => {
  if (typeof value !== 'string') return []
  const seen = new Set<string>()
  const tags: string[] = []
  for (const raw of value.split(',')) {
    const tag = raw.trim()
    if (tag === '' || seen.has(tag.toLowerCase())) continue
    seen.add(tag.toLowerCase())
    tags.push(tag)
  }
  return tags
}

/**
 * Whether folder `id` may sit under `newParent`: never under itself or anything inside it. A
 * walk up from the new parent, bounded so a broken tree cannot loop.
 */
export const folderMovesUnder = (
  id: string,
  newParent: string | null,
  parentOf: (folder: string) => string | null,
): boolean => {
  let at = newParent
  for (let steps = 0; at !== null && steps < 100; steps += 1) {
    if (at === id) return false
    at = parentOf(at)
  }
  return true
}

/** A folder named with its path: "Forms › Enrollment › 2026". */
export const folderLabel = (path: readonly string[]): string => path.join(' › ')

/** An id from a relationship as stored (an id) or populated (`{ id }`); null when empty. */
const refId = (ref: unknown): string | null => {
  if (ref === null || ref === undefined || ref === '') return null
  if (typeof ref === 'object') return refId((ref as { id?: unknown }).id)
  return String(ref)
}

/**
 * Every file is in a folder (Jason, 2026-12-07: "a folder must be selected before adding a
 * file"). Checked with rule 7 in the collection's `beforeValidate`, so no route skips it.
 */
export const folderProblems = (file: { folder?: unknown }): Problem[] =>
  refId(file.folder) === null ? [{ path: 'folder', message: 'Choose a folder for this file.' }] : []

/** Where the files that had no folder go (Jason, 2026-12-07): one per site, at the top. */
export const GENERAL_FOLDER = 'General'

export type LoosePlan = { site: string; folder: string | null; files: string[] }[]

/**
 * The files with no folder, per site, and where they go: the site's top-level "General" folder
 * (any case) when it has one, else a new one (`folder: null`). Sites in id order. PURE — the
 * filing itself is `scripts/file-loose-files.ts`.
 */
export const planLooseFiles = (
  files: readonly { id: unknown; tenant?: unknown; folder?: unknown }[],
  folders: readonly { id: unknown; tenant?: unknown; name?: unknown; parent?: unknown }[],
): LoosePlan => {
  const loose = new Map<string, string[]>()
  for (const file of files) {
    const site = refId(file.tenant)
    if (site === null || refId(file.folder) !== null) continue
    loose.set(site, [...(loose.get(site) ?? []), String(file.id)])
  }
  return [...loose.entries()]
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([site, ids]) => {
      const general = folders.find(
        (f) =>
          refId(f.tenant) === site &&
          refId(f.parent) === null &&
          typeof f.name === 'string' &&
          f.name.trim().toLowerCase() === GENERAL_FOLDER.toLowerCase(),
      )
      return { site, folder: general ? String(general.id) : null, files: ids }
    })
}
