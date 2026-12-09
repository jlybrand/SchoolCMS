import { describe, expect, it } from 'vitest'

import {
  CHOOSE_SITE_PATH,
  chooseSiteHref,
  recordHref,
  recordKindFrom,
  SITE_RECORD_REDIRECTS,
  SITE_RECORDS,
  siteRecordRows,
} from '@/admin/SiteRecords/site-records'

/**
 * MENUS, COLORS, SITE SETTINGS — "Which site?" (Jason, 2026-12-09). Each is one record per site.
 * Opening one used to reload the page onto whichever site the tenant box last held — or the first
 * site, Alston Middle School. Now each asks which site first, in the admin's frame, and opens that
 * site's record in place. PURE: the kinds, the addresses, and each site's record.
 */

describe('the three kinds', () => {
  it('each names its collection and its words', () => {
    expect(SITE_RECORDS).toEqual({
      menus: { collection: 'navigation', label: 'Menus' },
      colors: { collection: 'theme', label: 'Colors' },
      settings: { collection: 'settings', label: 'Site settings' },
    })
  })

  it('reads a kind from the address; anything else is none', () => {
    expect(recordKindFrom('colors')).toBe('colors')
    expect(recordKindFrom(['menus', 'colors'])).toBe('menus')
    expect(recordKindFrom('pages')).toBeNull()
    expect(recordKindFrom(undefined)).toBeNull()
  })
})

describe('addresses', () => {
  it('the chooser, for a kind', () => {
    expect(CHOOSE_SITE_PATH).toBe('/admin/choose-site')
    expect(chooseSiteHref('settings')).toBe('/admin/choose-site?for=settings')
  })

  it("a site's record, or a new one for a site that has none yet", () => {
    expect(recordHref('menus', '12')).toBe('/admin/collections/navigation/12')
    expect(recordHref('colors', null)).toBe('/admin/collections/theme/create')
  })

  it('each list address leads to the chooser instead — the side menu, the Dashboard, a breadcrumb', () => {
    expect(SITE_RECORD_REDIRECTS).toEqual([
      { source: '/admin/collections/navigation', destination: '/admin/choose-site?for=menus' },
      { source: '/admin/collections/theme', destination: '/admin/choose-site?for=colors' },
      { source: '/admin/collections/settings', destination: '/admin/choose-site?for=settings' },
    ])
  })
})

describe('siteRecordRows — the chooser’s list', () => {
  const sites = [
    { id: '1', name: 'DD2 District' },
    { id: '4', name: 'Alston Middle School' },
    { id: '7', name: 'Bayside Elementary' },
  ]

  it("every site, in the sites' order, each with its record or a new one", () => {
    const docs = [
      { id: 30, tenant: 4 },
      { id: 31, tenant: { id: 1 } },
    ]
    expect(siteRecordRows('colors', sites, docs)).toEqual([
      { site: sites[0], href: '/admin/collections/theme/31', exists: true },
      { site: sites[1], href: '/admin/collections/theme/30', exists: true },
      { site: sites[2], href: '/admin/collections/theme/create', exists: false },
    ])
  })
})

describe('next.config.mjs', () => {
  it('redirects exactly those list addresses, temporarily', async () => {
    const config = (await import('../../../next.config.mjs')).default as {
      redirects: () => Promise<{ source: string; destination: string; permanent: boolean }[]>
    }
    const redirects = await config.redirects()
    expect(redirects).toEqual(SITE_RECORD_REDIRECTS.map((r) => ({ ...r, permanent: false })))
  })
})
