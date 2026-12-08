import type { CollectionConfig } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import { districtOnly } from '@/access/tenant-scoped'
import type { AuthUser } from '@/access/types'

/**
 * WORDS TO KEEP IN ENGLISH (`08` §9, Phase 7 PR 2d; Jason, 2026-12-08) — the district's own
 * do-not-translate list: program names ("AVID"), mascots, acronyms. School and site names and
 * staff names are kept automatically (`getGlossary`, `src/content/translate.ts`); this is for
 * everything else.
 *
 * District-wide, not per site: a word kept on one site is kept on all of them, as translations are
 * shared (`08` §4). District-only to read and change. A word added here re-keys every stored
 * translation of a string that holds it (`translateAll`), so those strings are translated afresh
 * as their pages next render.
 */
export const GlossaryTerms: CollectionConfig = {
  slug: 'glossary-terms',
  labels: { singular: 'Word to keep in English', plural: 'Words to keep in English' },
  admin: {
    group: 'Administration',
    useAsTitle: 'term',
    defaultColumns: ['term', 'note', 'updatedAt'],
    description:
      'Names and words the translated sites leave in English — program names, mascots, acronyms. School names and staff names are kept automatically.',
    hidden: ({ user }) => !isDistrictAdmin(user as AuthUser | null),
  },
  access: {
    read: districtOnly,
    create: districtOnly,
    update: districtOnly,
    delete: districtOnly,
  },
  timestamps: true,
  fields: [
    {
      name: 'term',
      label: 'Word or name',
      type: 'text',
      required: true,
      unique: true,
      admin: {
        description:
          'Exactly as it is written, capitals included. "AVID" keeps "AVID", not "avid".',
      },
    },
    {
      name: 'note',
      label: 'Why it stays in English',
      type: 'textarea',
      admin: { description: 'For whoever reads this list next. Not shown on the sites.' },
    },
  ],
}
