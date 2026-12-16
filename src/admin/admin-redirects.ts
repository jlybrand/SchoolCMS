import { SITE_RECORD_REDIRECTS } from '@/admin/SiteRecords/site-records'

/**
 * ADMIN ADDRESSES THAT GO STRAIGHT TO ONE OF DD2'S SCREENS (Jason, 2026-12-09), redirected in
 * `next.config.mjs` — before anything renders, so no Payload view starts and is thrown away (on the
 * dev server that looked like the page loading twice). Kept equal to the config by
 * tests/unit/admin/admin-redirects.test.ts.
 *
 * - Menus, Colors, Site settings → "Which site?" (`SITE_RECORD_REDIRECTS`).
 * - "Translations" under Administration is the corrections collection standing in for the
 *   Translations screen: its list and any record open the screen, where corrections are made.
 */
export const ADMIN_REDIRECTS: readonly { source: string; destination: string }[] = [
  ...SITE_RECORD_REDIRECTS,
  // The page tree screen, now the Pages panel (Jason, 2026-12-16).
  { source: '/admin/site-pages', destination: '/admin/collections/pages' },
  // Every site's meetings have a screen; one record's address is untouched (Jason, 2026-12-16).
  { source: '/admin/collections/meetings', destination: '/admin/all-meetings' },
  { source: '/admin/collections/meeting-papers', destination: '/admin/all-meetings' },
  { source: '/admin/collections/translation-overrides', destination: '/admin/translations' },
  {
    source: '/admin/collections/translation-overrides/:path*',
    destination: '/admin/translations',
  },
]
