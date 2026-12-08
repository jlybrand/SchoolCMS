import type { CollectionConfig } from 'payload'

import { districtOnly } from '@/access/tenant-scoped'

/**
 * `translations` — the machine-translation store (`08` §4, Phase 7): one row per English string
 * (by its fingerprint, `src/lib/translation/source.ts`) and language. What reads and fills it is
 * `translateAll` (`src/lib/translation/translate.ts`) through `src/content/translation-store.ts`.
 *
 * NOT PER SITE, deliberately (`08` §4): "Upcoming events" on all 28 sites is one row per language,
 * translated once. So no `tenant` field, and not a multi-tenant plugin collection. Nothing in it is
 * private: every row is a translation of words already on a public page.
 *
 * WRITTEN ONLY BY THE SERVER, with access overridden, as the audit trail is: no one creates, edits
 * or deletes a row through any API, a district admin included. The district's own corrections are
 * a separate store that takes precedence (`translation_overrides`, a later Phase 7 PR), so a
 * correction survives a change of engine. District-only to read; hidden from the admin until that
 * PR gives it a screen.
 */
export const Translations: CollectionConfig = {
  slug: 'translations',
  labels: { singular: 'Translation', plural: 'Translations' },
  admin: {
    hidden: true,
    useAsTitle: 'source',
  },
  access: {
    read: districtOnly,
    create: () => false,
    update: () => false,
    delete: () => false,
  },
  timestamps: true,
  /** One translation per string and language. */
  indexes: [{ fields: ['sourceHash', 'locale'], unique: true }],
  fields: [
    { name: 'sourceHash', type: 'text', required: true, index: true },
    { name: 'locale', type: 'text', required: true },
    /** The normalized English — what was translated, for people and for backfill. */
    { name: 'source', type: 'textarea', required: true },
    { name: 'text', type: 'textarea', required: true },
    /** The engine that produced it (`TranslationEngine.id`). */
    { name: 'engine', type: 'text', required: true },
  ],
}
