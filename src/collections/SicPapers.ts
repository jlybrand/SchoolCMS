import type { CollectionConfig } from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { textFilesAreThisSites } from '@/collections/hooks/text-images'
import { schoolForm } from '@/collections/school-form'
import { meetingTitle } from '@/lib/sic-meetings'

/**
 * `sic-papers` — one SIC meeting's agenda and minutes, as text (Jason, 2026-12-10 and 2026-12-15: the
 * fourth SCHOOL TASK FORM). One record a meeting, sent and approved ON ITS OWN, so January's minutes
 * never wait on February's agenda (`schoolForm`, `list`). The meeting and its day are `sic-meetings`,
 * which need no approval; no date is kept here.
 *
 * TAKEN DOWN like any other change: the school clears the text and sends that for approval.
 *
 * The page's Meetings section, which reads both, is the next slice.
 */
export const SicPapers: CollectionConfig = schoolForm({
  slug: 'sic-papers',
  labels: { singular: 'SIC agenda and minutes', plural: 'SIC agendas and minutes' },
  group: 'Site',
  name: 'SIC meetings',
  list: '/admin/sic-meetings',
  defaultSort: '-createdAt',
  defaultColumns: ['title', 'reviewState', '_status'],
  /** Its meeting's day, which the school may move at any time: read fresh, never a stored copy. */
  freshTitle: true,
  titleOf: async (school, record, req) => {
    const id = relationshipIdOf(record.meeting as never)
    const meeting =
      id === null
        ? null
        : await req.payload.findByID({
            collection: 'sic-meetings',
            id,
            depth: 0,
            overrideAccess: true,
            disableErrors: true,
            req,
          })
    return meetingTitle(meeting?.date, school)
  },
  /** A link or image in the words is this school's own file, never another's (`03` §6.4). */
  beforeValidate: [textFilesAreThisSites],
  fields: [
    {
      /** Its meeting, set when it is made (`SicPapersView`) and never changed. */
      name: 'meeting',
      type: 'relationship',
      relationTo: 'sic-meetings',
      required: true,
      unique: true,
      index: true,
      access: { update: () => false },
      admin: { hidden: true },
    },
    {
      name: 'meetingDate',
      type: 'ui',
      admin: {
        components: { Field: '/admin/SchoolPlane/MeetingDateField#MeetingDateField' },
      },
    },
    { name: 'agenda', type: 'richText', label: 'Agenda' },
    { name: 'minutes', type: 'richText', label: 'Minutes' },
  ],
})
