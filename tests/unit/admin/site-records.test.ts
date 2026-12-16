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
 * MENUS, SITE SETTINGS — "Which site?" (Jason, 2026-12-09; Colors joined Site settings 2026-12-10). Each is one record per site.
 * Opening one used to reload the page onto whichever site the tenant box last held — or the first
 * site, Alston Middle School. Now each asks which site first, in the admin's frame, and opens that
 * site's record in place. PURE: the kinds, the addresses, and each site's record.
 */

describe('the kinds — Colors joined Site settings (Jason, 2026-12-10); School leaders (2026-12-11)', () => {
  it('each names its collection and its words', () => {
    expect(SITE_RECORDS).toEqual({
      menus: { collection: 'navigation', label: 'Menus' },
      settings: { collection: 'settings', label: 'Site settings' },
      // A school's administrators, added by hand (Jason, 2026-12-11): it asks which site too.
      leaders: { collection: 'school-leaders', label: 'School leaders' },
      // Each school's State Report Card (Jason, 2026-12-15).
      reportCards: { collection: 'report-cards', label: 'State report cards' },
      contactInfo: { collection: 'contact-info', label: 'Contact information' },
    })
  })

  it('reads a kind from the address; anything else is none', () => {
    expect(recordKindFrom('settings')).toBe('settings')
    expect(recordKindFrom(['menus', 'settings'])).toBe('menus')
    expect(recordKindFrom('leaders')).toBe('leaders')
    // The old kind is gone: an old address asking for colors is none.
    expect(recordKindFrom('colors')).toBeNull()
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
    expect(recordHref('settings', null)).toBe('/admin/collections/settings/create')
  })

  it('each list address leads to the chooser instead — the side menu, the Dashboard, a breadcrumb', () => {
    expect(SITE_RECORD_REDIRECTS).toEqual([
      { source: '/admin/collections/navigation', destination: '/admin/choose-site?for=menus' },
      { source: '/admin/collections/settings', destination: '/admin/choose-site?for=settings' },
      {
        source: '/admin/collections/school-leaders',
        destination: '/admin/choose-site?for=leaders',
      },
      {
        source: '/admin/collections/report-cards',
        destination: '/admin/choose-site?for=reportCards',
      },
      {
        source: '/admin/collections/contact-info',
        destination: '/admin/choose-site?for=contactInfo',
      },
      // Colors joined Site settings (Jason, 2026-12-10): the old address asks for the site's settings.
      { source: '/admin/collections/theme', destination: '/admin/choose-site?for=settings' },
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
    expect(siteRecordRows('settings', sites, docs)).toEqual([
      { site: sites[0], href: '/admin/collections/settings/31', exists: true },
      { site: sites[1], href: '/admin/collections/settings/30', exists: true },
      { site: sites[2], href: '/admin/collections/settings/create', exists: false },
    ])
  })
})
