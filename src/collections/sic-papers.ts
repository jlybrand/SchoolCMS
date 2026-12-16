import type { Payload, PayloadRequest } from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { paperState, type PaperState } from '@/lib/meeting-reminders'
import { formsTurnedOn } from '@/lib/school-forms'

/**
 * Every school's SIC meetings between two dates, with where each one's agenda and minutes stand: the one
 * read behind the reminder emails (`src/jobs/meeting-reminders.ts`) and the notes on both home screens
 * (Jason, 2026-12-16), so they cannot disagree.
 *
 * Only active schools with the Meetings form on: with it off, nobody there can add an agenda.
 *
 * With a `user`, the meetings and papers are read AS THEM, so a manager gets their own school's only.
 * Without one, as the platform. Names and form settings are always the platform's: a manager may not
 * read the settings, and they only decide which of those meetings count.
 */
export type SicMeeting = {
  id: number
  school: string
  schoolName: string
  date: string
  agenda: PaperState
  minutes: PaperState
}

export const sicMeetings = async (
  payload: Payload,
  {
    from,
    to,
    user,
    req,
  }: { from: string; to: string; user?: PayloadRequest['user']; req?: PayloadRequest },
): Promise<SicMeeting[]> => {
  const every = { pagination: false, depth: 0, ...(req ? { req } : {}) } as const
  const platform = { ...every, overrideAccess: true } as const
  const reader =
    user === undefined ? platform : ({ ...every, user, overrideAccess: false } as const)

  const { docs: meetings } = await payload.find({
    collection: 'meetings',
    where: {
      and: [
        { type: { equals: 'sic' } },
        { date: { greater_than_equal: from } },
        { date: { less_than_equal: to } },
      ],
    },
    sort: 'date',
    ...reader,
  })
  if (meetings.length === 0) return []

  const ofMeetings = { meeting: { in: meetings.map(({ id }) => id) } }
  const ids = [...new Set(meetings.map(({ tenant }) => relationshipIdOf(tenant as never) ?? ''))]
  const [live, latest, schools, settings] = await Promise.all([
    payload.find({
      collection: 'meeting-papers',
      where: { and: [ofMeetings, { _status: { equals: 'published' } }] },
      ...reader,
    }),
    payload.find({ collection: 'meeting-papers', where: ofMeetings, draft: true, ...reader }),
    payload.find({
      collection: 'tenants',
      where: { and: [{ id: { in: ids } }, { status: { equals: 'active' } }] },
      ...platform,
    }),
    payload.find({ collection: 'settings', where: { tenant: { in: ids } }, ...platform }),
  ])
  const formOn = new Set(
    settings.docs
      .filter((row) => formsTurnedOn(row).has('meetings'))
      .map((row) => relationshipIdOf(row.tenant as never)),
  )
  const names = new Map(
    schools.docs
      .filter(({ id }) => formOn.has(String(id)))
      .map(({ id, name }) => [String(id), name] as const),
  )
  const byMeeting = (docs: readonly { meeting?: unknown }[]) =>
    new Map(docs.map((doc) => [relationshipIdOf(doc.meeting as never), doc] as const))
  const [liveOf, latestOf] = [byMeeting(live.docs), byMeeting(latest.docs)]

  return meetings.flatMap((meeting) => {
    const school = relationshipIdOf(meeting.tenant as never)
    const schoolName = school === null ? undefined : names.get(school)
    if (school === null || schoolName === undefined) return []
    const key = String(meeting.id)
    const state = (paper: 'agenda' | 'minutes') =>
      paperState(paper, liveOf.get(key), latestOf.get(key))
    return [
      {
        id: meeting.id,
        school,
        schoolName,
        date: meeting.date,
        agenda: state('agenda'),
        minutes: state('minutes'),
      },
    ]
  })
}
