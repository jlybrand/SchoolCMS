import type { CollectionConfig } from 'payload'

import {
  meetingsCreateAccess,
  meetingsDeleteAccess,
  meetingsReadAccess,
  meetingsUpdateAccess,
} from '@/access/meetings'
import { siteNameField } from '@/collections/fields/site-name'
import { auditChange, auditDelete } from '@/collections/hooks/audit'
import { revalidateOwnSite } from '@/collections/hooks/revalidate-on-publish'
import {
  keepMeetingWithPapers,
  meetingFitsItsSite,
  titleOfMeeting,
} from '@/collections/hooks/meetings'
import { DISTRICT_TYPE, SCHOOL_MEETING_TYPES } from '@/lib/meetings'

/**
 * `meetings` — a meeting's DATE and TYPE (Jason, 2026-12-15): a school's SIC and PTA meetings, and the
 * district's own. Added first, live at once, NO APPROVAL (`src/access/meetings.ts`). Nothing but a day
 * and a type is kept here, so nothing else can skip approval. The agenda and minutes are
 * `meeting-papers`.
 *
 * No drafts: a date is there or it is not.
 */
export const Meetings: CollectionConfig = {
  slug: 'meetings',
  labels: { singular: 'Meeting', plural: 'Meetings' },
  defaultSort: '-date',
  admin: {
    group: 'Site',
    useAsTitle: 'title',
    defaultColumns: ['title', 'updatedAt'],
    components: {
      /** The way to the dates-first screen, for the district's own meetings. */
      beforeListTable: ['/admin/SchoolPlane/DistrictMeetingsLink#DistrictMeetingsLink'],
    },
  },
  access: {
    read: meetingsReadAccess,
    create: meetingsCreateAccess,
    update: meetingsUpdateAccess,
    delete: meetingsDeleteAccess,
  },
  hooks: {
    beforeValidate: [meetingFitsItsSite],
    beforeDelete: [keepMeetingWithPapers],
    /** The district sees each in the activity log, as events (Jason, 2026-11-11). */
    afterChange: [auditChange('meetings'), revalidateOwnSite],
    afterDelete: [auditDelete('meetings')],
  },
  fields: [
    {
      /** "SIC meeting, January 6, 2027": worked out, and afresh for a type the district can rename. */
      name: 'title',
      type: 'text',
      admin: { hidden: true },
      hooks: {
        beforeChange: [
          ({ data, originalDoc, req }) => titleOfMeeting({ ...originalDoc, ...data }, req),
        ],
        afterRead: [
          ({ value, siblingData, req }) =>
            siblingData?.type === DISTRICT_TYPE && siblingData.date !== undefined
              ? titleOfMeeting(siblingData, req)
              : value,
        ],
      },
    },
    siteNameField(),
    {
      /** A school's is SIC or PTA; the district's is one of its own (`meetingFitsItsSite`). */
      name: 'type',
      type: 'radio',
      required: true,
      index: true,
      label: 'Type of meeting',
      options: [
        ...SCHOOL_MEETING_TYPES.map(({ value, label }) => ({ value, label })),
        { value: DISTRICT_TYPE, label: 'One of the district’s own' },
      ],
    },
    {
      name: 'districtType',
      type: 'relationship',
      relationTo: 'meeting-types',
      index: true,
      label: 'Which of the district’s own',
      admin: {
        condition: (data) => (data as { type?: unknown } | undefined)?.type === DISTRICT_TYPE,
        description: 'For the district’s own meetings. Add one under Meeting types.',
      },
    },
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
