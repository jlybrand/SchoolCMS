import type { CollectionConfig, Where } from 'payload'

import { eventsCreateAccess, ownSchools } from '@/access/events'
import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { siteNameField } from '@/collections/fields/site-name'
import { usableMeetingContact } from '@/collections/hooks/meeting-contact'

/**
 * `meeting-contacts` — who at a school is emailed when an SIC agenda or minutes are missing (Jason,
 * 2026-12-16): one of its managers, or anyone by name and email; nobody chosen means every manager.
 * One a school (the plugin's `isGlobal`), changed by the school with no approval.
 *
 * NEVER PUBLIC. A council member may be a parent, so their name and email are not on `meetings`, which
 * anyone may read: signed out, nothing here is readable by any route; signed in, only a school's own.
 * Kept until the school changes it, and deleted with its site.
 */
export const MeetingContacts: CollectionConfig = {
  slug: 'meeting-contacts',
  labels: { singular: 'Meeting contact', plural: 'Meeting contacts' },
  admin: {
    group: 'Site',
    defaultColumns: ['tenant', 'manager', 'name', 'email'],
    description:
      'Who each school has chosen to be emailed when an SIC agenda or minutes are missing. Schools set this on their Meetings screen.',
    // A school manager has it on their Meetings screen.
    hidden: ({ user }) => !isDistrictAdmin(user as AuthUser | null),
  },
  access: {
    read: ownSchools,
    create: eventsCreateAccess,
    update: ownSchools,
    delete: ownSchools,
  },
  hooks: { beforeValidate: [usableMeetingContact] },
  fields: [
    siteNameField(),
    {
      name: 'manager',
      type: 'relationship',
      relationTo: 'users',
      label: 'One of the school’s managers',
      filterOptions: ({ data }): Where => ({
        and: [
          { roles: { in: ['school-manager'] } },
          { 'tenants.tenant': { equals: relationshipIdOf(data?.tenant as never) ?? 0 } },
        ],
      }),
      admin: {
        allowCreate: false,
        allowEdit: false,
        description:
          'Or fill in a name and email below instead. With neither, every manager of the school is emailed.',
      },
    },
    { name: 'name', type: 'text', maxLength: 120, label: 'Name' },
    { name: 'email', type: 'text', maxLength: 254, label: 'Email' },
  ],
}
