import { getPayload } from 'payload'
import { cache } from 'react'

import config from '@payload-config'

import { servedLocales, turnedOnFrom } from '@/lib/languages'
import type { Locale } from './types'
import { engineFromEnv } from '@/lib/translation/engine'

import { isSitePath } from '@/lib/href'
import { localizedPath } from '@/lib/locales'

import { getContactInfo } from './contact-info'
import { toFigures } from './figures'
import { listPagePathIndex } from './pages'
import { getReportCard } from './report-card'
import { cardLinksToPages, toSchoolCard } from './school-card'
import { toSiteSettings } from './site-settings'
import type { ContentContext, Figure, SchoolCard, SiteSettings } from './types'

/**
 * Settings lookup (`03` §5).
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * It may import the SDK. It returns DD2 domain types and nothing else.
 * ============================================================================
 *
 * Runs at build or revalidate time, never per visitor (`02` §5).
 */

/**
 * A tenant's settings. The defaults — never null — when the tenant has no row.
 *
 * `overrideAccess: true` for the reason `getNavigation` gives, which makes the `tenant`
 * clause the ONLY scoping on this path.
 */
export const getSettings = async (ctx: Pick<ContentContext, 'tenant'>): Promise<SiteSettings> => {
  const payload = await getPayload({ config })

  const [{ docs }, info, enabledLocales] = await Promise.all([
    payload.find({
      collection: 'settings',
      where: { tenant: { equals: ctx.tenant.id } },
      limit: 1,
      /**
       * One level, for the logos and thumbnails (Jason, 2026-11-18): each is a library file, and
       * its address, size and alt text are on that file. `toImageAsset` reads only those.
       */
      depth: 1,
      overrideAccess: true,
    }),
    getContactInfo(ctx),
    getServedLocales(),
  ])

  return {
    ...toSiteSettings(docs[0]),
    ...(info ? { contact: info.contact } : {}),
    enabledLocales,
  }
}

/** The site's figures for its numbers band (Jason, 2026-12-15); empty when none are filled in. */
export const getFigures = async (ctx: ContentContext): Promise<Figure[]> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'settings',
    where: { tenant: { equals: ctx.tenant.id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return toFigures(docs[0])
}

/**
 * What the site's School card says (Jason, 2026-12-15), or null when nothing is filled in. Like a
 * menu: a page link resolves through THIS site's published, public pages, so another site's page
 * cannot become a link here, and a path on the site is given in the visitor's language.
 */
export const getSchoolCard = async (ctx: ContentContext): Promise<SchoolCard | null> => {
  const payload = await getPayload({ config })
  const [{ docs }, reportCard, info] = await Promise.all([
    payload.find({
      collection: 'settings',
      where: { tenant: { equals: ctx.tenant.id } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    }),
    getReportCard(ctx),
    getContactInfo(ctx),
  ])
  const paths = cardLinksToPages(docs[0]) ? await listPagePathIndex(ctx) : undefined
  const card = toSchoolCard(docs[0], paths) ?? { officeHours: [], links: [] }
  // The hours are the site's contact information's (Jason, 2026-12-15), once it has any.
  const officeHours = info ? info.officeHours : card.officeHours
  const links = [
    ...card.links.map((link) =>
      isSitePath(link.href) ? { ...link, href: localizedPath(link.href, ctx.locale) } : link,
    ),
    // From the school's own form (Jason, 2026-12-15), last on the card.
    ...(reportCard === null ? [] : [{ kind: 'stateReportCard' as const, href: reportCard }]),
  ]
  return officeHours.length === 0 && links.length === 0 ? null : { officeHours, links }
}

/**
 * The languages every site is served in (Phase 7 PR 6): English, and those the district turned on
 * on its Languages screen — only while a translation engine is connected (`servedLocales`). Read
 * once per request, as the platform.
 */
export const getServedLocales = cache(async (): Promise<Locale[]> => {
  const payload = await getPayload({ config })
  const languages = await payload.findGlobal({ slug: 'languages', depth: 0, overrideAccess: true })
  return servedLocales({
    turnedOn: turnedOnFrom(languages as unknown as Record<string, unknown>),
    engineReady: engineFromEnv(process.env) !== null,
  })
})
