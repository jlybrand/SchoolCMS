import type { CollectionConfig } from 'payload'

import {
  sicMeetingsCreateAccess,
  sicMeetingsDeleteAccess,
  sicMeetingsReadAccess,
  sicMeetingsUpdateAccess,
} from '@/access/sic-meetings'
import { siteNameField } from '@/collections/fields/site-name'
import { auditChange, auditDelete } from '@/collections/hooks/audit'
import { revalidateOwnSite } from '@/collections/hooks/revalidate-on-publish'
import { keepMeetingWithPapers, oneMeetingADay } from '@/collections/hooks/sic-meetings'
import { meetingTitle } from '@/lib/sic-meetings'

/**
 * `sic-meetings` — a school's SIC (School Improvement Council) meeting DATES (Jason, 2026-12-15): added
 * first, live at once, NO APPROVAL (`src/access/sic-meetings.ts`). Nothing but a day is kept here, so
 * nothing but a day can skip approval. Its agenda and minutes are `sic-papers`.
 *
 * No drafts: a date is there or it is not.
 */
export const SicMeetings: CollectionConfig = {
  slug: 'sic-meetings',
  labels: { singular: 'SIC meeting', plural: 'SIC meetings' },
  defaultSort: '-date',
  admin: { group: 'Site', useAsTitle: 'title', defaultColumns: ['title', 'updatedAt'] },
  access: {
    read: sicMeetingsReadAccess,
    create: sicMeetingsCreateAccess,
    update: sicMeetingsUpdateAccess,
    delete: sicMeetingsDeleteAccess,
  },
  hooks: {
    beforeValidate: [oneMeetingADay],
    beforeDelete: [keepMeetingWithPapers],
    /** The district sees each in the activity log, as events (Jason, 2026-11-11). */
    afterChange: [auditChange('sic-meetings'), revalidateOwnSite],
    afterDelete: [auditDelete('sic-meetings')],
  },
  fields: [
    {
      /** "SIC meeting, January 6, 2027", written from its day. */
      name: 'title',
      type: 'text',
      admin: { hidden: true },
      hooks: {
        beforeChange: [
          ({ data, originalDoc }) => meetingTitle(data?.date ?? originalDoc?.date, null),
        ],
      },
    },
    siteNameField(),
    {
      name: 'date',
      type: 'date',
      required: true,
      index: true,
      label: 'Meeting date',
      admin: {
        date: { pickerAppearance: 'dayOnly', displayFormat: 'MMMM d, yyyy' },
        description: 'Shows on the school’s site as soon as it is saved.',
      },
    },
  ],
}
