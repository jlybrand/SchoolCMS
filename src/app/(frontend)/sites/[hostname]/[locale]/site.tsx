import { redirect } from 'next/navigation'
import { getStateRequired } from '@/content/state-required'
import type { StateRequired } from '@/content/state-required-list'
import type { ReactNode } from 'react'

import { homeTilesOf } from '@/blocks/HomeLead'
import { AlertBar } from '@/components/AlertBar'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { MAIN_CONTENT_ID } from '@/components/SkipLink'
import { getAlerts } from '@/content/alerts'
import { getNavigation } from '@/content/navigation'
import { getPageByPath } from '@/content/pages'
import { getReportCard } from '@/content/report-card'
import { getSettings } from '@/content/settings'
import { getTenantByHostname, listActiveTenants, listSchoolGroups } from '@/content/tenants'
import {
  getUiStrings,
  translateAlerts,
  translateNavigation,
  translateQuickTiles,
} from '@/content/translate'
import { setUi, ui } from '@/lib/request-ui'
import { siteOrigin } from '@/lib/seo'
import {
  isSchoolsLink,
  type AlertPageRef,
  type ContentContext,
  type Navigation,
  type QuickTilesBlock,
  type SchoolGroup,
  type SiteSettings,
  type Tenant,
} from '@/content/types'

/**
 * What every public page of a site shares: finding the site, and the frame around its content.
 * Used by the page route and the announcement routes, so they cannot disagree about either.
 *
 * NOT A ROUTE. A plain module beside them; Next treats only `page`, `layout` and `route` files
 * specially. It does not import Payload — it is on the public side of the boundary (`02` §11).
 */

export type SiteParams = { hostname: string; locale: string }

export type Site = {
  tenant: Tenant
  ctx: ContentContext
  settings: SiteSettings
  /** `settings.siteTitle`, else the tenant's name — decided once, for the tab and the chrome. */
  siteName: string
}

/**
 * The site for a request, or null to 404.
 *
 * An unknown host is NEVER served a default tenant's content (`02` §4.1). The proxy, at the edge
 * with no database, recognises every platform locale; whether one is served is answered here.
 *
 * A language the district has turned off (Phase 7 PR 6; Jason, 2026-12-09) SENDS THE VISITOR TO
 * THE ENGLISH PAGE — `englishPath`, the same page unprefixed — so a link someone shared keeps
 * working. A temporary redirect: the language can be turned on again. With no `englishPath` it is
 * a 404.
 */
export const resolveSite = async (
  params: SiteParams,
  englishPath?: string,
): Promise<Site | null> => {
  const tenant = await getTenantByHostname(decodeURIComponent(params.hostname))
  if (!tenant) return null

  const settings = await getSettings({ tenant })
  if (!settings.enabledLocales.includes(params.locale)) {
    if (englishPath !== undefined) redirect(englishPath)
    return null
  }

  // The site's own words in this language, for `ui()` in every component (Phase 7 PR 2b).
  setUi(await getUiStrings(params.locale))

  return {
    tenant,
    ctx: { tenant, locale: params.locale },
    settings,
    siteName: settings.siteTitle ?? tenant.name,
  }
}

/**
 * The home page's Quick tiles, for the phone menu on every page (Jason, 2026-12-14): its first
 * Quick tiles section, in the visitor's language; none when the home page has none. Publishing
 * the home page revalidates the whole site (`revalidate-on-publish.ts`), so every page's menu
 * follows.
 */
const getHomeTiles = async (ctx: ContentContext): Promise<QuickTilesBlock | null> => {
  const home = await getPageByPath(ctx, '/')
  const tiles = home ? homeTilesOf(home.layout) : null
  if (!home || !tiles) return null
  return translateQuickTiles(ctx, home, tiles)
}

/**
 * The header, `<main>` and footer.
 *
 * Rendered by each page rather than the layout, because the layout cannot see the path: the
 * menus need it for `aria-current`, the one thing a menu owes a screen-reader user. Header and
 * footer are siblings of `<main>` directly under `<body>`, which makes them the banner and
 * contentinfo landmarks; the skip link, in the layout, still comes first.
 *
 * `cacheTags` go on `<main>` (`09` §4.2). Navigation is fetched here, once the page is known to
 * exist, so a 404 costs no menu query. A tenant with no menus gets three empty ones.
 */
export const SiteFrame = async ({
  site,
  currentPath,
  cacheTags,
  alertPage = null,
  menuTiles,
  children,
}: {
  site: Site
  currentPath: string
  cacheTags: string
  /**
   * The page being shown, for alerts placed on home pages or chosen pages (Jason, 2026-11-12).
   * Null for a screen that is not a page — it shows only the alerts placed on every page.
   */
  alertPage?: AlertPageRef
  /**
   * The phone menu's tiles when the caller already has them — Live Preview of the home page shows
   * its DRAFT's. Not given: the published home page's (`getHomeTiles`).
   */
  menuTiles?: QuickTilesBlock | null
  children: ReactNode
}) => {
  const { secondLine, secondLineToDistrict } = site.settings.header
  const [navigation, alerts, district, homeTiles, reportCard, stateRequired]: [
    Navigation,
    Awaited<ReturnType<typeof getAlerts>>,
    string | null,
    QuickTilesBlock | null,
    string | null,
    StateRequired,
  ] = await Promise.all([
    // The menus in the visitor's language (Phase 7 PR 2b).
    getNavigation(site.ctx).then((nav) => translateNavigation(site.ctx, nav)),
    // The banners too, in the visitor's language (Phase 7 PR 5).
    getAlerts(site.ctx, alertPage).then((alerts) => translateAlerts(site.ctx, alerts)),
    // The district's site, for a header second line that links there (Jason, 2026-12-10).
    secondLineToDistrict
      ? listActiveTenants().then((tenants) => {
          const found = tenants.find((tenant) => tenant.type === 'district')
          return found ? siteOrigin(found.hostname) : null
        })
      : Promise.resolve(null),
    // The home page's Quick tiles, in the phone menu (Jason, 2026-12-14).
    menuTiles === undefined ? getHomeTiles(site.ctx) : Promise.resolve(menuTiles),
    // The school's State Report Card, in its footer (Jason, 2026-12-15).
    getReportCard(site.ctx),
    // The district's state-required information, in every footer (Jason, 2026-12-17).
    getStateRequired(site.ctx),
  ])
  // Every school, by level — read only when the quick links hold "Our schools" (Jason, 2026-12-10).
  const schools: SchoolGroup[] = navigation.utility.some(isSchoolsLink)
    ? await listSchoolGroups(site.ctx.locale)
    : []
  return (
    <>
      {/* Above the header: what a visitor must know first (`04` §3.4). */}
      <AlertBar alerts={alerts} />
      <SiteHeader
        siteName={site.siteName}
        logo={site.settings.logo}
        secondLine={secondLine ? { text: secondLine, href: district } : null}
        primary={navigation.primary}
        utility={navigation.utility}
        schools={schools}
        currentPath={currentPath}
        locale={site.ctx.locale}
        locales={site.settings.enabledLocales}
        menuTiles={homeTiles}
      />
      <main data-cache-tag={cacheTags} id={MAIN_CONTENT_ID}>
        {children}
      </main>
      <SiteFooter
        siteName={site.siteName}
        secondaryLogo={site.settings.secondaryLogo}
        // The school's own report card, then the district's Resources — one list to a visitor.
        links={[
          ...(reportCard === null
            ? []
            : [
                {
                  id: 'state-report-card',
                  label: ui().stateReportCard,
                  href: reportCard,
                  // The state's own site (Jason, 2026-12-15).
                  newTab: true,
                },
              ]),
          ...navigation.footer,
          // The district's state-required information, on every site (Jason, 2026-12-17).
          ...(stateRequired.pageHref === null
            ? []
            : [
                {
                  id: 'state-required',
                  label: ui().stateRequired,
                  href: stateRequired.pageHref,
                  newTab: false,
                },
              ]),
        ]}
        join={navigation.join}
        contact={site.settings.contact}
        social={site.settings.social}
        currentPath={currentPath}
        locale={site.ctx.locale}
      />
    </>
  )
}
