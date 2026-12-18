import type { Payload, PayloadRequest } from 'payload'

import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { contributorMenu } from '@/admin/Contributor/contributor'
import { contributorHas } from '@/admin/Contributor/contributor-data'
import { schoolsOf } from '@/admin/SchoolPlane/school-data'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'
import { siteChoices } from '@/admin/SitePages/site-pages'
import { pickedSite } from '@/admin/SitePicker/server'
import { SITE_RECORDS } from '@/admin/SiteRecords/site-records'

import { ActionMenuLinks } from './ActionMenuLinks'

/** The collections that are one record a site, which the tenant plugin treats as a site's "global". */
const ONE_PER_SITE = Object.values(SITE_RECORDS).map(({ collection }) => collection)

/** The site of the one-per-site record on the screen, if it is one (`ActionMenuLinks`, `recordSite`). */
const recordSite = async (
  payload: Payload,
  user: PayloadRequest['user'],
  params: { segments?: string[] } | undefined,
): Promise<string | null> => {
  const [kind, slug, id] = params?.segments ?? []
  const collection = ONE_PER_SITE.find((name) => name === slug)
  if (kind !== 'collections' || !collection || !id || !/^\d+$/.test(id)) return null
  const record = await payload.findByID({
    collection,
    id,
    user,
    overrideAccess: false,
    disableErrors: true,
    draft: true,
    depth: 0,
    select: { tenant: true },
  })
  return relationshipIdOf(record?.tenant as never)
}

/**
 * The short menu of actions at the top of the side navigation (Jason, 2026-11-13; scope settled
 * 2026-11-18), in place of Payload's collection list, which sits folded under "Everything else"
 * (`EverythingElse`). `admin.components.beforeNavLinks`. The district's menu, or a school
 * manager's — the same, less what is the district's (Jason, 2026-11-18).
 *
 * Here only the sites are read, for the panel beside the menu: every site for the district (as
 * the user, so access decides), a school manager's own school for them — one, so their Pages
 * opens straight on its pages.
 */
export const ActionMenu = async ({
  payload,
  user,
  params,
}: {
  payload: Payload
  user: PayloadRequest['user']
  params?: { segments?: string[] }
}) => {
  const me = user as AuthUser | null
  if (isDistrictAdmin(me)) {
    const tenants = await payload.find({
      collection: 'tenants',
      user,
      overrideAccess: false,
      depth: 0,
      pagination: false,
      select: { name: true, type: true },
    })
    const sites = siteChoices(tenants.docs)
    const picked = await pickedSite(sites)
    return (
      <ActionMenuLinks
        picked={picked}
        plane="district"
        recordSite={picked === null ? await recordSite(payload, user, params) : null}
        sites={sites}
      />
    )
  }
  if (sendsForApproval(me)) {
    const schools = await schoolsOf(payload, me)
    // A contributor's menu is only what they were given (Jason, 2026-12-18).
    const has = await contributorHas({ payload }, me)
    return (
      <ActionMenuLinks
        plane="school"
        sites={siteChoices(schools)}
        {...(has === null ? {} : { given: contributorMenu(has) })}
      />
    )
  }
  return null
}
