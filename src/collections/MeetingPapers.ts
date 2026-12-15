import type { CollectionConfig } from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { textFilesAreThisSites } from '@/collections/hooks/text-images'
import { schoolForm } from '@/collections/school-form'

/**
 * `meeting-papers` — one meeting's agenda and minutes, as text (Jason, 2026-12-10 and 2026-12-15: the
 * fourth SCHOOL TASK FORM). One record a meeting, sent and approved ON ITS OWN, so January's minutes
 * never wait on February's agenda (`schoolForm`, `list`). The meeting and its day are `meetings`,
 * which need no approval; no date is kept here.
 *
 * TAKEN DOWN like any other change: the school clears the text and sends that for approval.
 *
 * The page's Meetings section, which reads both, is the next slice.
 */
export const MeetingPapers: CollectionConfig = schoolForm({
  slug: 'meeting-papers',
  labels: { singular: 'Agenda and minutes', plural: 'Agendas and minutes' },
  group: 'Site',
  name: 'Meetings',
  list: '/admin/meetings',
  defaultSort: '-createdAt',
  defaultColumns: ['title', 'reviewState', '_status'],
  /** Its meeting's own title, whose day may move at any time: read fresh, never a stored copy. */
  freshTitle: true,
  titleOf: async (school, record, req) => {
    const id = relationshipIdOf(record.meeting as never)
    const meeting =
      id === null
        ? null
        : await req.payload.findByID({
            collection: 'meetings',
            id,
            depth: 0,
            overrideAccess: true,
            disableErrors: true,
            req,
          })
    const title = meeting?.title ?? 'Meeting'
    return school === null ? title : `${title} — ${school}`
  },
  /** A link or image in the words is this school's own file, never another's (`03` §6.4). */
  beforeValidate: [textFilesAreThisSites],
  fields: [
    {
      /** Its meeting, set when it is made (`MeetingPapersView`) and never changed. */
      name: 'meeting',
      type: 'relationship',
      relationTo: 'meetings',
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
