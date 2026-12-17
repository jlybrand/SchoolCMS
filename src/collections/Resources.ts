import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  ValidationError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeValidateHook,
  type CollectionConfig,
} from 'payload'

import { isDistrictAdmin, tenantIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { withSvgSandbox } from '@/lib/svg-headers'
import {
  resourcesCreateAccess,
  resourcesReadAccess,
  resourcesWriteAccess,
} from '@/access/resources'
import { auditChange, auditDelete } from '@/collections/hooks/audit'
import { revalidateFile } from '@/collections/hooks/revalidate-on-publish'
import {
  ACCEPTED_MIME_TYPES,
  kindOf,
  parseTags,
  replacementProblems,
  folderProblems,
  resourceProblems,
  svgUploadProblems,
} from '@/lib/resources'

/**
 * A site's file library (Jason, 2026-11-13; Finalsite's Resources): ONE library of images and
 * documents, in folders, each file with a title, a description and tags.
 *
 * - IMAGES need alt text unless marked decorative — refused by the field's validation AND by
 *   `beforeValidate`, so no route skips it (CLAUDE.md rule 7). Payload makes the derivatives.
 * - DOCUMENTS need their accessibility attestation (`07` §5); `not-attested` ones are the
 *   district's work queue. The platform records it; it does not remediate.
 * - No video (YouTube only) and no SVG — Payload refuses the type before anything is stored.
 * - Schools upload to their own school with NO APPROVAL (Jason); the log records every change.
 *
 * Stored on local disk in development (`media/`), on Cloudflare R2 when it is configured
 * (`src/payload.config.ts`).
 */

const dirname = path.dirname(fileURLToPath(import.meta.url))

type Data = Record<string, unknown>

const merged = (data: Data | undefined, originalDoc: Data | undefined): Data => ({
  ...(originalDoc ?? {}),
  ...(data ?? {}),
})

/** A save that puts a NEW file in an existing entry's place. */
const replacing = (operation: string, req: { file?: unknown }) =>
  operation === 'update' && req.file !== undefined && req.file !== null

/**
 * Rule 7, the attestation, and a folder (Jason, 2026-12-07: every file is in one) — on every
 * route, before anything is stored. A replacement keeps its kind (Jason, 2026-11-16): an image
 * for an image, a document for a document.
 */
const checkFile: CollectionBeforeValidateHook = ({ data, operation, originalDoc, req }) => {
  const all = merged(data as Data, originalDoc as Data)
  const mimeType = req.file?.mimetype ?? (all.mimeType as string | undefined)
  const problems = [
    ...(replacing(operation, req)
      ? replacementProblems(originalDoc?.mimeType as string | undefined, req.file?.mimetype)
      : []),
    ...resourceProblems({ ...all, mimeType }),
    // Only on a new file: a school may still describe the district's SVG in its folder.
    ...svgUploadProblems({
      mimeType: req.file?.mimetype,
      mayUploadSvg: isDistrictAdmin(req.user as AuthUser | null),
    }),
    ...folderProblems(all),
  ]
  if (problems.length > 0) throw new ValidationError({ errors: problems })
  return data
}

/** Kind, tags, the folder's school, and who attested when. */
const settle: CollectionBeforeChangeHook = async ({ data, operation, originalDoc, req }) => {
  const all = merged(data as Data, originalDoc as Data)
  const next: Data = { ...data, kind: kindOf(all.mimeType as string) }
  if (data?.tagsText !== undefined) next.tags = parseTags(data.tagsText)

  const folder = all.folder
  if (folder !== null && folder !== undefined && folder !== '') {
    const found = (await req.payload.findByID({
      collection: 'resource-folders',
      id: (typeof folder === 'object' ? (folder as { id: string }).id : folder) as string,
      depth: 0,
      overrideAccess: true,
      disableErrors: true,
      req,
    })) as Data | null
    if (!found || tenantIdOf(found.tenant as never) !== tenantIdOf(all.tenant as never)) {
      throw new ValidationError({
        errors: [{ path: 'folder', message: 'Choose a folder from this school’s library.' }],
      })
    }
  }

  if (
    data?.remediationStatus !== undefined &&
    data.remediationStatus !== originalDoc?.remediationStatus
  ) {
    const attested = data.remediationStatus === 'attested'
    next.attestedBy = attested ? (req.user?.id ?? null) : null
    next.attestedAt = attested ? new Date().toISOString() : null
  }

  /**
   * A new file in an old one's place (Jason, 2026-11-16). A DOCUMENT is not checked, whoever
   * checked the old one — unconditionally, since the admin form re-sends the old answer — so it
   * joins the district's "Documents to check".
   */
  if (replacing(operation, req) && next.kind === 'document') {
    next.remediationStatus = 'not-attested'
    next.attestedBy = null
    next.attestedAt = null
  }
  return next
}

const isImage = (data: Data | undefined) => {
  const kind = kindOf(data?.mimeType as string | undefined)
  return kind === null || kind === 'image'
}
const isDocument = (data: Data | undefined) => {
  const kind = kindOf(data?.mimeType as string | undefined)
  return kind === null || kind === 'document'
}

export const Resources: CollectionConfig = {
  slug: 'resources',
  labels: { singular: 'File', plural: 'Files' },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'kind', 'folder', 'updatedAt'],
    group: 'Site',
    description: 'A site’s images and documents. Video goes on YouTube.',
    /** "Upload a file", not Payload's "Create New" (Jason, 2026-11-13). */
    components: {
      beforeListTable: ['/admin/Resources/UploadFileButton#UploadFileButton'],
      edit: {
        beforeDocumentControls: [
          '/admin/Resources/UploadingHeading#UploadingHeading',
          /** A school's way to its replace form (Jason, 2026-11-16). */
          '/admin/Resources/ReplaceFileLink#ReplaceFileLink',
        ],
      },
    },
  },
  access: {
    read: resourcesReadAccess,
    create: resourcesCreateAccess,
    update: resourcesWriteAccess,
    delete: resourcesWriteAccess,
  },
  upload: {
    staticDir: path.resolve(dirname, '../../media'),
    mimeTypes: [...ACCEPTED_MIME_TYPES],
    modifyResponseHeaders: ({ headers }) => withSvgSandbox(headers),
    focalPoint: true,
    adminThumbnail: 'thumbnail',
    imageSizes: [
      { name: 'thumbnail', width: 400, formatOptions: { format: 'webp' } },
      { name: 'card', width: 800, formatOptions: { format: 'webp' } },
      { name: 'hero', width: 1600, formatOptions: { format: 'webp' } },
    ],
  },
  hooks: {
    beforeValidate: [checkFile],
    beforeChange: [settle],
    /**
     * The log first, as everywhere; then the sites showing the file are refreshed (Jason,
     * 2026-11-16) — a replaced file's old one is deleted, so a cached page would break.
     */
    afterChange: [auditChange('resources'), revalidateFile],
    afterDelete: [
      auditDelete('resources'),
      ({ doc, req }) => revalidateFile({ doc, req } as Parameters<typeof revalidateFile>[0]),
    ],
  },
  fields: [
    { name: 'title', type: 'text', label: 'Title', required: true },
    {
      name: 'alt',
      type: 'text',
      label: 'Describe the image',
      admin: {
        description: 'What someone who can’t see it needs to know. Not needed if it’s decorative.',
        condition: (data) => isImage(data),
      },
      // Rule 7, at the field too — the hook above holds it on every route.
      validate: (value: unknown, { siblingData }: { siblingData: Data }) => {
        const problem = resourceProblems({ ...siblingData, alt: value }).find(
          (p) => p.path === 'alt',
        )
        return problem ? problem.message : true
      },
    },
    {
      name: 'isDecorative',
      type: 'checkbox',
      label: 'This image is decorative — it adds nothing a description would',
      admin: { condition: (data) => isImage(data) },
    },
    {
      name: 'remediationStatus',
      // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
      type: 'radio',
      label: 'Has this document been checked for accessibility?',
      options: [
        { label: 'Yes — checked and fixed', value: 'attested' },
        { label: 'No — not checked yet', value: 'not-attested' },
      ],
      admin: { condition: (data) => isDocument(data) },
      validate: (value: unknown, { siblingData }: { siblingData: Data }) => {
        const problem = resourceProblems({ ...siblingData, remediationStatus: value }).find(
          (p) => p.path === 'remediationStatus',
        )
        return problem ? problem.message : true
      },
    },
    { name: 'description', type: 'textarea', label: 'Description' },
    {
      name: 'tagsText',
      type: 'text',
      label: 'Tags',
      admin: { description: 'Separate tags with commas, for example “forms, enrollment”.' },
    },
    {
      /** `tagsText` split and tidied (`parseTags`) — what search and filters read. */
      name: 'tags',
      type: 'json',
      admin: { hidden: true },
    },
    {
      name: 'folder',
      type: 'relationship',
      relationTo: 'resource-folders',
      label: 'Folder',
      // Every file is in a folder (Jason, 2026-12-07); the words are `checkFile`'s.
      required: true,
      admin: { position: 'sidebar' },
    },
    {
      /**
       * "Where it's used" (Jason, 2026-11-17): the published pages and announcements showing this
       * file, on both planes. Display only; a `ui` field stores nothing. See `UsedOnField`.
       */
      name: 'usedOn',
      type: 'ui',
      admin: {
        position: 'sidebar',
        components: { Field: '/admin/Resources/UsedOnField#UsedOnField' },
      },
    },
    {
      /** `image` or `document`, from the file's type — worked out on every save. */
      name: 'kind',
      type: 'text',
      index: true,
      admin: { hidden: true },
    },
    {
      name: 'attestedBy',
      type: 'relationship',
      relationTo: 'users',
      label: 'Checked by',
      admin: {
        readOnly: true,
        position: 'sidebar',
        condition: (data) => data?.remediationStatus === 'attested',
      },
    },
    {
      name: 'attestedAt',
      type: 'date',
      label: 'Checked on',
      admin: {
        readOnly: true,
        position: 'sidebar',
        condition: (data) => data?.remediationStatus === 'attested',
      },
    },
  ],
}
