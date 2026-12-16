import { withPayload } from '@payloadcms/next/withPayload'

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  /**
   * Admin addresses that go straight to one of DD2's screens (Jason, 2026-12-09) — before anything
   * renders, so no Payload view starts and is thrown away. Kept equal to `ADMIN_REDIRECTS`
   * (`src/admin/admin-redirects.ts`) by tests/unit/admin/admin-redirects.test.ts. Temporary
   * redirects: they are routes, not moves.
   *   - Menus and Site settings (with its colors, 2026-12-10) ask "Which site?" first, never opening whichever site the
   *     tenant box last held.
   *   - "Translations" under Administration (the corrections collection) opens the Translations
   *     screen, its list and any record alike.
   */
  async redirects() {
    return [
      ...[
        ['navigation', 'menus'],
        ['settings', 'settings'],
        // A school's administrators, added by hand (Jason, 2026-12-11).
        ['school-leaders', 'leaders'],
        // Each school's State Report Card (Jason, 2026-12-15).
        ['report-cards', 'reportCards'],
        // Each site's phone, email, address and hours (Jason, 2026-12-15).
        ['contact-info', 'contactInfo'],
        // Colors joined Site settings (Jason, 2026-12-10): the old address asks for the settings.
        ['theme', 'settings'],
      ].map(([collection, kind]) => ({
        source: `/admin/collections/${collection}`,
        destination: `/admin/choose-site?for=${kind}`,
      })),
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
    ].map((redirect) => ({ ...redirect, permanent: false }))
  },

  // `02` §9 — security headers at the app layer as well as the edge, so a
  // misconfigured Cloudflare rule cannot silently drop them.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
        ],
      },
    ]
  },
}

export default withPayload(nextConfig, { devBundleServerPackages: false })
