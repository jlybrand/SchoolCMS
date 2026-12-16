import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { AllSettings } from '@/admin/Administration/AllSettings'
import { SettingCards } from '@/admin/Administration/SettingCards'
import styles from '@/admin/Administration/Administration.module.css'
import { inPayloadFrame } from '@/admin/frame'
import { OpenPanelButton } from '@/admin/Nav/OpenPanelButton'
import { siteChoices } from '@/admin/SitePages/site-pages'
import { PickSiteList } from '@/admin/SitePicker/PickSiteList'
import { pickedSite } from '@/admin/SitePicker/server'
import { recordHref, SITE_RECORDS, type SiteRecordKind } from '@/admin/SiteRecords/site-records'

import { settingPartHref, SITE_SETTINGS } from './site-settings'

/**
 * SITE SETTINGS (`/admin/site-settings`; Jason, 2026-12-16): everything about the picked site on one screen, as
 * Administration is for the district (`site-settings.ts`). With no site picked it asks which. District
 * only; anyone else goes home. Read as the user.
 */
export const SiteSettingsView = async (props: AdminViewServerProps) => {
  const { req } = props.initPageResult
  if (!isDistrictAdmin(req.user as AuthUser | null)) redirect('/admin')
  const as = { req, user: req.user, overrideAccess: false, depth: 0, pagination: false } as const

  const tenants = await req.payload.find({
    collection: 'tenants',
    ...as,
    select: { name: true, type: true },
  })
  const sites = siteChoices(tenants.docs)
  const picked = await pickedSite(sites)
  const site = sites.find(({ id }) => id === picked)

  if (!site)
    return inPayloadFrame(
      props,
      <Gutter>
        <AllSettings />
        <div className={styles.view} id="site-settings">
          <h1 className={styles.title}>Site settings</h1>
          <h2 className={styles.group}>Which site?</h2>
          <PickSiteList sites={sites} />
        </div>
      </Gutter>,
    )

  const school = tenants.docs.find(({ id }) => String(id) === site.id)?.type === 'school'
  const kinds: SiteRecordKind[] = ['settings', 'menus', 'contactInfo', 'reportCards']
  const records = new Map(
    await Promise.all(
      kinds.map(async (kind) => {
        const { docs } = await req.payload.find({
          collection: SITE_RECORDS[kind].collection,
          where: { tenant: { equals: site.id } },
          // A site form's record may be a draft still, with nothing approved yet.
          draft: true,
          ...as,
          select: { tenant: true },
        })
        const own = docs.find((doc) => relationshipIdOf(doc.tenant as never) === site.id)
        return [kind, recordHref(kind, own ? String(own.id) : null)] as const
      }),
    ),
  )

  return inPayloadFrame(
    props,
    <Gutter>
      <AllSettings />
      <div className={styles.view} id="site-settings">
        <div className={styles.header}>
          <h1 className={styles.title}>Site settings — {site.name}</h1>
          <OpenPanelButton className={styles.change} id="site-settings-change" kind="sites">
            Change site
          </OpenPanelButton>
        </div>
        {SITE_SETTINGS.map((group) => (
          <SettingCards
            cards={group.cards
              .filter((card) => school || !card.schoolsOnly)
              .map((card) => ({
                id: 'part' in card ? card.part : card.record,
                label: card.label,
                note: card.note,
                icon: card.icon,
                href:
                  'part' in card
                    ? settingPartHref(records.get('settings')!, card.part)
                    : records.get(card.record)!,
              }))}
            id={group.id}
            key={group.id}
            label={group.label}
            tone={group.tone}
          />
        ))}
      </div>
    </Gutter>,
  )
}
