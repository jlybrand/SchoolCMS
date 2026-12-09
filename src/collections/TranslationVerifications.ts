import { ValidationError } from 'payload'
import type { CollectionBeforeChangeHook, CollectionConfig } from 'payload'

import { districtOnly } from '@/access/tenant-scoped'
import { auditChange, auditDelete } from '@/collections/hooks/audit'
import { revalidateAllSites } from '@/collections/hooks/revalidate-on-publish'

/**
 * A TRANSLATION CHECKED BY A PERSON (`08` §8.1, Phase 7 PR 4; Jason, 2026-12-09) — one page or post,
 * one Tier 1 language. A page flagged "Requires Translation Review" is held in English in a language
 * until one of these covers exactly what it shows (`isHeld`, `src/lib/translation/verification.ts`).
 *
 * Made with "Mark as checked" on the page's Translations screen. District-only. Everything but
 * which document and which language is the server's (`stampVerification`): who, when, the title,
 * the site, and the CONTENT KEY — the fingerprint of the sentences the published version shows now.
 * A check made on one wording does not carry over to another.
 *
 * In the activity log, under the page or post (`src/lib/audit.ts` `forVerification`). A check or
 * its removal refreshes every site.
 */

export const stampVerification: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const docCollection =
    (data.docCollection ?? originalDoc?.docCollection) === 'posts' ? 'posts' : 'pages'
  const docId = String(data.docId ?? originalDoc?.docId ?? '')
  const locale = String(data.locale ?? originalDoc?.locale ?? '')
  // Imported here, not at the top: the content layer loads the Payload config, which loads this.
  const { getDocumentSentences } = await import('@/content/translation-screen')
  const found = docId
    ? await getDocumentSentences({ collection: docCollection, id: docId }, locale)
    : null
  if (!found) {
    throw new ValidationError({
      errors: [{ path: 'docId', message: 'Only a page or post on the website can be checked.' }],
    })
  }
  return {
    ...data,
    docCollection,
    docId,
    locale,
    docTitle: found.title,
    // The relationship takes the id as stored — a number on Postgres.
    tenant: Number.isNaN(Number(found.tenantId)) ? found.tenantId : Number(found.tenantId),
    contentKey: found.contentKey,
    verifiedBy: req.user?.id ?? null,
    verifiedAt: new Date().toISOString(),
  }
}

export const TranslationVerifications: CollectionConfig = {
  slug: 'translation-verifications',
  labels: { singular: 'Translation check', plural: 'Translation checks' },
  admin: { hidden: true, useAsTitle: 'docTitle' },
  access: {
    read: districtOnly,
    create: districtOnly,
    update: districtOnly,
    delete: districtOnly,
  },
  timestamps: true,
  /** One check per document and language. */
  indexes: [{ fields: ['docCollection', 'docId', 'locale'], unique: true }],
  hooks: {
    beforeChange: [stampVerification],
    afterChange: [
      auditChange('translation-verifications'),
      async ({ req, doc }) => {
        await revalidateAllSites(req, `translation check ${String(doc.id)}`)
      },
    ],
    afterDelete: [
      auditDelete('translation-verifications'),
      async ({ req, doc }) => {
        await revalidateAllSites(req, `translation check ${String(doc.id)} removed`)
      },
    ],
  },
  fields: [
    { name: 'docCollection', type: 'text', required: true },
    { name: 'docId', type: 'text', required: true, index: true },
    { name: 'locale', type: 'text', required: true },
    { name: 'docTitle', type: 'text' },
    { name: 'tenant', type: 'relationship', relationTo: 'tenants' },
    { name: 'contentKey', type: 'text' },
    { name: 'verifiedBy', type: 'relationship', relationTo: 'users' },
    { name: 'verifiedAt', type: 'date' },
  ],
}
