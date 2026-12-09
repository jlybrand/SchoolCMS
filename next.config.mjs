import { withPayload } from '@payloadcms/next/withPayload'

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  /**
   * Menus, Colors and Site settings ask "Which site?" first (Jason, 2026-12-09): each one's LIST
   * address — the side menu's link, the Dashboard's card, a record's breadcrumb — goes to the
   * chooser, never to whichever site the tenant box last held. Kept equal to
   * `SITE_RECORD_REDIRECTS` (`src/admin/SiteRecords/site-records.ts`) by
   * tests/unit/admin/site-records.test.ts. Temporary redirects: they are routes, not moves.
   */
  async redirects() {
    return [
      ['navigation', 'menus'],
      ['theme', 'colors'],
      ['settings', 'settings'],
    ].map(([collection, kind]) => ({
      source: `/admin/collections/${collection}`,
      destination: `/admin/choose-site?for=${kind}`,
      permanent: false,
    }))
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
