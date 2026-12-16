import { describe, expect, it } from 'vitest'

import { ADMIN_REDIRECTS } from '@/admin/admin-redirects'
import { SITE_RECORD_REDIRECTS } from '@/admin/SiteRecords/site-records'

/**
 * Admin addresses that go straight to a screen of DD2's (Jason, 2026-12-09), redirected in
 * `next.config.mjs` before anything renders — so no Payload view starts and is then thrown away,
 * which on the dev server looked like the page loading twice.
 */

describe('ADMIN_REDIRECTS', () => {
  it('Menus, Colors and Site settings ask "Which site?"', () => {
    expect(ADMIN_REDIRECTS).toEqual(expect.arrayContaining(SITE_RECORD_REDIRECTS))
  })

  it('the old page tree screen goes to the pages (Jason, 2026-12-16)', () => {
    expect(ADMIN_REDIRECTS).toContainEqual({
      source: '/admin/site-pages',
      destination: '/admin/collections/pages',
    })
  })

  it('"Translations" under Administration — its list and any record — opens the Translations screen', () => {
    expect(ADMIN_REDIRECTS).toEqual(
      expect.arrayContaining([
        { source: '/admin/collections/translation-overrides', destination: '/admin/translations' },
        {
          source: '/admin/collections/translation-overrides/:path*',
          destination: '/admin/translations',
        },
      ]),
    )
  })
})

describe('next.config.mjs', () => {
  it('redirects exactly ADMIN_REDIRECTS, temporarily', async () => {
    const config = (await import('../../../next.config.mjs')).default as {
      redirects: () => Promise<{ source: string; destination: string; permanent: boolean }[]>
    }
    expect(await config.redirects()).toEqual(
      ADMIN_REDIRECTS.map((r) => ({ ...r, permanent: false })),
    )
  })
})
