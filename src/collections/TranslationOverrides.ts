import { ValidationError } from 'payload'
import type { CollectionBeforeChangeHook, CollectionConfig } from 'payload'

import { districtOnly } from '@/access/tenant-scoped'
import { revalidateAllSites } from '@/collections/hooks/revalidate-on-publish'
import { tagsMatch } from '@/lib/translation/tagged'

/**
 * THE DISTRICT'S CORRECTIONS (`translation-overrides`, Phase 7 PR 3; `08` §3, §9) — a person's
 * wording for one English sentence in one language, which wins over anything machine-made
 * (`translateAll`'s `corrections`) and survives a change of engine. Filed under the sentence's key
 * (`translationKey`), the same one the machine translation is stored under.
 *
 * District-only (`08` §9: "editable … by a district admin"). Made from a page's or post's
 * "Translations" screen (Jason, 2026-12-08), not from Payload's list — hidden from the admin.
 *
 * WHO AND WHEN ARE THE SERVER'S (`stampCorrection`), never the request's, as the audit trail's
 * are. A saved correction refreshes every site: a sentence may appear on any of them.
 */

/** `correctedBy` is the signed-in user and `correctedAt` now — whatever the request sent. */
export const stampCorrection: CollectionBeforeChangeHook = ({ data, req }) => ({
  ...data,
  correctedBy: req.user?.id ?? null,
  correctedAt: new Date().toISOString(),
})

/**
 * A correction keeps every formatted or linked part of the English (`tagsMatch`) — checked here as
 * well as in the editor, so no route can save a sentence that has lost its link.
 */
export const correctionKeepsParts: CollectionBeforeChangeHook = ({ data, originalDoc }) => {
  const source = String(data.source ?? originalDoc?.source ?? '')
  const text = String(data.text ?? originalDoc?.text ?? '')
  if (tagsMatch(source, text)) return data
  throw new ValidationError({
    errors: [
      {
        path: 'text',
        message:
          'Keep each highlighted part of the sentence — its link or formatting — once. Type the words around and inside it.',
      },
    ],
  })
}

export const TranslationOverrides: CollectionConfig = {
  slug: 'translation-overrides',
  labels: { singular: 'Translation correction', plural: 'Translation corrections' },
  admin: { hidden: true, useAsTitle: 'source' },
  access: {
    read: districtOnly,
    create: districtOnly,
    update: districtOnly,
    delete: districtOnly,
  },
  timestamps: true,
  /** One correction per sentence and language. */
  indexes: [{ fields: ['sourceHash', 'locale'], unique: true }],
  hooks: {
    beforeChange: [correctionKeepsParts, stampCorrection],
    afterChange: [
      async ({ req, doc }) => {
        await revalidateAllSites(req, `translation correction ${String(doc.id)}`)
      },
    ],
    afterDelete: [
      async ({ req, doc }) => {
        await revalidateAllSites(req, `translation correction ${String(doc.id)} removed`)
      },
    ],
  },
  fields: [
    { name: 'sourceHash', type: 'text', required: true, index: true },
    { name: 'locale', type: 'text', required: true },
    /** The English, for the person reading the corrections. */
    { name: 'source', type: 'textarea', required: true },
    { name: 'text', label: 'Correction', type: 'textarea', required: true },
    { name: 'correctedBy', type: 'relationship', relationTo: 'users' },
    { name: 'correctedAt', type: 'date' },
  ],
}
