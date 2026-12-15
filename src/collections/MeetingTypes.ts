import type { CollectionConfig } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import { districtOnly } from '@/access/tenant-scoped'
import type { AuthUser } from '@/access/types'
import { keepTypeInUse } from '@/collections/hooks/meetings'

/**
 * `meeting-types` — the DISTRICT'S OWN types of meeting (Jason, 2026-12-15): a committee, a hearing. For
 * the district's meetings only; a school's are SIC or PTA, which are fixed (`SCHOOL_MEETING_TYPES`)
 * and are not in this list. District-only to read and change; its names show on the district's site.
 */
export const MeetingTypes: CollectionConfig = {
  slug: 'meeting-types',
  labels: { singular: 'Meeting type', plural: 'Meeting types' },
  admin: {
    group: 'Site',
    useAsTitle: 'name',
    defaultColumns: ['name', 'updatedAt'],
    description: 'Types for the district’s own meetings. Schools use SIC and PTA.',
    hidden: ({ user }) => !isDistrictAdmin(user as AuthUser | null),
  },
  access: {
    read: districtOnly,
    create: districtOnly,
    update: districtOnly,
    delete: districtOnly,
  },
  hooks: { beforeDelete: [keepTypeInUse] },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      unique: true,
      maxLength: 80,
      label: 'Name',
      admin: { placeholder: 'Calendar committee' },
    },
  ],
}
