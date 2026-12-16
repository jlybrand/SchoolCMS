import type { SiteChoice } from '@/admin/SitePages/site-pages'

/**
 * MENUS, SITE SETTINGS — "Which site?" (Jason, 2026-12-09; Colors joined Site settings 2026-12-10). Each is ONE record per site
 * (plugin `isGlobal`). Opened from the side menu or the Dashboard, the plugin used to reload the page
 * onto whichever site the tenant box last held — or the first site. Now each asks which site, in
 * the admin's frame (`ChooseSiteView`), and opens that site's record in place.
 *
 * PURE: the three kinds, the addresses, and which record each site opens.
 */

export const SITE_RECORDS = {
  menus: { collection: 'navigation', label: 'Menus' },
  settings: { collection: 'settings', label: 'Site settings' },
  /**
   * A school's administrators, added by hand (Jason, 2026-12-11) — one list per site like the
   * others, so it asks which site rather than opening whichever the tenant box last held.
   */
  leaders: { collection: 'school-leaders', label: 'School leaders' },
  /** Each school's State Report Card (Jason, 2026-12-15) — schools only: the district has none. */
  reportCards: { collection: 'report-cards', label: 'State report cards' },
  /** Each site's phone, email, address and hours (Jason, 2026-12-15) — the district's own too. */
  contactInfo: { collection: 'contact-info', label: 'Contact information' },
} as const

export type SiteRecordKind = keyof typeof SITE_RECORDS

export const CHOOSE_SITE_PATH = '/admin/choose-site'

const KINDS = Object.keys(SITE_RECORDS) as SiteRecordKind[]

/** The kind an address asks for (`?for=`), or null. */
export const recordKindFrom = (value: unknown): SiteRecordKind | null => {
  const first = Array.isArray(value) ? value[0] : value
  return KINDS.find((kind) => kind === first) ?? null
}

export const chooseSiteHref = (kind: SiteRecordKind): string => `${CHOOSE_SITE_PATH}?for=${kind}`

/** A site's record, or the form for a new one when the site has none yet. */
export const recordHref = (kind: SiteRecordKind, docId: string | null): string =>
  `/admin/collections/${SITE_RECORDS[kind].collection}/${docId ?? 'create'}`

/**
 * Each collection's LIST address goes to the chooser instead (`next.config.mjs` `redirects`) — so
 * the side menu, the Dashboard's cards and a record's breadcrumb all ask "Which site?". A record's
 * own address is untouched. Listed with the admin's other redirects in `admin-redirects.ts`.
 */
export const SITE_RECORD_REDIRECTS = [
  ...KINDS.map((kind) => ({
    source: `/admin/collections/${SITE_RECORDS[kind].collection}`,
    destination: chooseSiteHref(kind),
  })),
  // Colors joined Site settings (Jason, 2026-12-10): the old Colors address asks for the settings.
  { source: '/admin/collections/theme', destination: chooseSiteHref('settings') },
]

const idOf = (value: unknown): string | null => {
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  if (typeof value === 'object' && value !== null && 'id' in value)
    return String((value as { id: unknown }).id)
  return null
}

export type SiteRecordRow = { site: SiteChoice; href: string; exists: boolean }

/** Every site, in the sites' order, with the record it opens. */
export const siteRecordRows = (
  kind: SiteRecordKind,
  sites: readonly SiteChoice[],
  docs: readonly { id: unknown; tenant?: unknown }[],
): SiteRecordRow[] => {
  const bySite = new Map<string, string>()
  for (const doc of docs) {
    const site = idOf(doc.tenant)
    const id = idOf(doc.id)
    if (site !== null && id !== null && !bySite.has(site)) bySite.set(site, id)
  }
  return sites.map((site) => {
    const id = bySite.get(site.id) ?? null
    return { site, href: recordHref(kind, id), exists: id !== null }
  })
}
