import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { inPayloadFrame } from '@/admin/frame'
import { siteChoices, type SiteRow } from '@/admin/SitePages/site-pages'

import { pickedSite } from '@/admin/SitePicker/server'
import { SITE_SETTINGS_PATH } from '@/admin/SiteSettings/site-settings'

import { recordKindFrom, SITE_RECORDS, siteRecordRows, type SiteRecordKind } from './site-records'
import { SiteRecordLink } from './SiteRecordLink'
import styles from './SiteRecords.module.css'

/** The question each kind asks. */
const QUESTION: Record<SiteRecordKind, string> = {
  menus: 'Which site’s menus?',
  settings: 'Which site’s settings?',
  leaders: 'Which site’s administrators?',
  reportCards: 'Which school’s state report card?',
  contactInfo: 'Which site’s contact information?',
}

/**
 * "WHICH SITE?" for Menus and Site settings (Jason, 2026-12-09) — in the admin's frame, as
 * Languages is. Every site, the district first and then A–Z; each opens its own record in place
 * (`SiteRecordLink`), or the form for a new one if the site has none yet. District only, as the
 * three collections are. With a site picked it does not ask. The rules are `site-records.ts`.
 */
export const ChooseSiteView = async (props: AdminViewServerProps) => {
  const { initPageResult, searchParams } = props
  const { req } = initPageResult
  if (!isDistrictAdmin(req.user as AuthUser | null)) redirect('/admin')
  const kind = recordKindFrom(searchParams?.for)
  if (kind === null) redirect('/admin')
  // All of a site's settings have a screen, which asks for the site itself (Jason, 2026-12-16).
  if (kind === 'settings') redirect(SITE_SETTINGS_PATH)

  // Read as the district admin: access decides.
  const [tenants, docs] = await Promise.all([
    req.payload.find({
      collection: 'tenants',
      depth: 0,
      pagination: false,
      select: { name: true, type: true },
      overrideAccess: false,
      user: req.user,
    }),
    req.payload.find({
      collection: SITE_RECORDS[kind].collection,
      depth: 0,
      pagination: false,
      select: { tenant: true },
      overrideAccess: false,
      user: req.user,
    }),
  ])
  const rows = siteRecordRows(
    kind,
    siteChoices(
      (tenants.docs as unknown as SiteRow[]).filter(
        (site) => kind !== 'reportCards' || site.type === 'school',
      ),
    ),
    docs.docs as unknown as { id: unknown; tenant?: unknown }[],
  )

  // A site is picked already: straight to its record.
  const picked = await pickedSite(rows.map((row) => row.site))
  const own = rows.find((row) => row.site.id === picked)
  if (own) redirect(own.href)

  return inPayloadFrame(
    props,
    <Gutter>
      <div className={styles.view} id="choose-site">
        <h1 className={styles.title}>{QUESTION[kind]}</h1>
        {rows.length === 0 ? (
          <p>There are no sites yet.</p>
        ) : (
          <ul className={styles.sites} aria-label={SITE_RECORDS[kind].label}>
            {rows.map((row) => (
              <li key={row.site.id}>
                <SiteRecordLink href={row.href} siteId={row.site.id}>
                  {row.site.name}
                </SiteRecordLink>
                {row.exists ? null : <span className={styles.note}> — not set up yet</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Gutter>,
  )
}
