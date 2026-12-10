import type { CollectionConfig } from 'payload'

import { districtOnly } from '@/access/tenant-scoped'
import { normalizeSiteColors, siteColorFields } from '@/collections/fields/site-colors'

/**
 * `theme` — a tenant's design-token overrides (`03` §5, `02` §4.4). RETIRING: see `admin` below.
 *
 * One row per tenant and district-only for every operation, for the reasons
 * `src/collections/Navigation.ts` gives: registered `isGlobal` with the multi-tenant plugin,
 * which makes `tenant` unique, and `03` §6.1 puts theme out of a school-manager's reach.
 *
 * A SCHOOL'S TWO COLORS. `02` §4.4 lists logo, palette, type scale, hero style and favicon. Logo and
 * favicon are uploads and wait for `media` (Phase 6) — an interim image URL would bypass
 * alt-required-at-upload (CLAUDE.md rule 7). Hero style waits for the hero block. What a
 * theme can change is named in `THEME_FIELDS` (`src/lib/theme.ts`). Any color is accepted for
 * either (Jason, 2026-11-18): what sits on a brand fill is derived so it reads, and the main
 * color as link text is the school's choice, warned about under 4.5:1.
 *
 * Per CLAUDE.md's TDD exception table the declaration is not test-first. The behaviour is
 * `checkThemeColors`, and it is.
 */
export const Theme: CollectionConfig = {
  slug: 'theme',
  labels: { singular: 'Colors', plural: 'Colors' },
  /**
   * RETIRING (Jason, 2026-12-10): a site's colors live in Site settings now. Hidden, read only as
   * the fallback until `pnpm colors:into-settings` has copied every site's colors across; removed
   * in the next PR (expand/contract).
   */
  admin: { group: 'Site', hidden: true },

  access: {
    read: districtOnly,
    create: districtOnly,
    update: districtOnly,
    delete: districtOnly,
  },

  hooks: { beforeValidate: [normalizeSiteColors] },

  fields: siteColorFields,
}
