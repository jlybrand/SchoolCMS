import type { CollectionConfig } from 'payload'

import { districtOnly } from '@/access/tenant-scoped'
import { contributorSite } from '@/access/contributor'
import { isDistrictAdmin, tenantIdsFor } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { makeMainCalendar } from '@/collections/hooks/event-hooks'
import { revalidateAllSites } from '@/collections/hooks/revalidate-on-publish'
import { refuseDeletingSiteWithContent } from '@/collections/hooks/tenant-delete'

/**
 * `tenants` — the spine (`03` §2). One document per site: 1 district + 27 schools.
 *
 * **Adding a tenant is data, not DevOps.** DNS is already wildcarded and TLS is a wildcard
 * cert, so creating a row is the whole procedure (`09` §7). Nothing in this collection may
 * hardcode the count of 28 (`01` §8).
 */
export const Tenants: CollectionConfig = {
  slug: 'tenants',
  // "Sites" to the people who use it (2026-12-16); the API keeps its names.
  labels: { singular: 'Site', plural: 'Sites' },
  graphQL: { singularName: 'Tenant', pluralName: 'Tenants' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'hostname', 'type', 'status'],
    group: 'Administration',
    /**
     * Out of a school manager's navigation (Jason, 2026-11-04) — a list of their one school,
     * which they cannot change. The menu names their school instead (`SchoolNameNav`). Read
     * access is untouched: the admin still resolves their tenant through it.
     */
    hidden: ({ user }) => !isDistrictAdmin(user as AuthUser | null),
  },
  access: {
    /**
     * Scoped read rather than `districtOnly`: a school-manager must be able to resolve
     * their own tenant for the admin UI, but must not enumerate the other 27.
     *
     * The public site does NOT read through this path — hostname resolution happens in the
     * content-access layer via the Local API with access overridden (Phase 2), so no
     * anonymous read is granted here.
     */
    read: ({ req }) => {
      const user = (req?.user as AuthUser) ?? null
      if (!user) return false
      if (isDistrictAdmin(user)) return true

      // A contributor sees which site they are on, and no more of it here.
      const site = contributorSite(user)
      const ids = site === null ? tenantIdsFor(user) : [site]
      if (ids.length === 0) return false
      return { id: { in: ids } }
    },
    create: districtOnly,
    update: districtOnly,
    delete: districtOnly,
  },
  /** Each site's own calendar, made with it (Jason, 2026-10-28). */
  hooks: {
    afterChange: [
      makeMainCalendar,
      /**
       * Every site lists every school under "Our schools" (Jason, 2026-12-10), by name and level, so
       * a school's change reaches all of them. Sites change rarely; 28 revalidations is cheap.
       */
      async ({ req }) => revalidateAllSites(req, 'a site changed: the Our schools list'),
    ],
    /** Never with its content; its own setup goes with it (src/collections/hooks/tenant-delete.ts). */
    beforeDelete: [refuseDeletingSiteWithContent],
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      admin: { description: 'Display name, e.g. "Summerville Middle School".' },
    },
    {
      name: 'slug',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { description: 'Stable identifier, e.g. "summerville-ms". Do not change once live.' },
    },
    {
      name: 'hostname',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'Drives routing — every request Host maps to exactly one tenant (`02` §4.1). Must sit within the wildcard zone.',
      },
    },
    {
      name: 'type',
      type: 'select',
      required: true,
      defaultValue: 'school',
      options: [
        { label: 'School', value: 'school' },
        { label: 'District', value: 'district' },
      ],
      admin: {
        description:
          'District is the syndication source and the only tenant permitted composed pages (`03` §2).',
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      options: [
        { label: 'Active', value: 'active' },
        { label: 'Hidden', value: 'hidden' },
      ],
    },
    {
      /**
       * Which levels a school serves (Jason, 2026-11-12) — for alerts placed "by level". Ticks, not
       * one choice: a K–8 serves elementary and middle. The district site serves none.
       */
      name: 'gradesServed',
      type: 'group',
      label: 'Grades served',
      admin: { condition: (data) => data?.type !== 'district' },
      fields: [
        { name: 'elementary', type: 'checkbox', label: 'Elementary' },
        { name: 'middle', type: 'checkbox', label: 'Middle' },
        { name: 'high', type: 'checkbox', label: 'High' },
      ],
    },
  ],
}
