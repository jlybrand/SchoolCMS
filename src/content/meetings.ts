import { getPayload } from 'payload'

import config from '@payload-config'

import { relationshipIdOf } from '@/access/predicates'
import { SCHOOL_MEETING_TYPES } from '@/lib/meetings'

import { listPagePathIndex } from './pages'
import { toRichText } from './rich-text'
import type { ContentContext, MeetingRecord, MeetingTypeRef } from './types'

/**
 * A site's meetings for its pages (Jason, 2026-12-15).
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * It may import the SDK. It returns DD2 domain types and nothing else.
 * ============================================================================
 *
 * The DATES are live as a school adds them. The AGENDAS AND MINUTES are the APPROVED ones only: a change
 * still waiting is in the versions. The `tenant` clause is the only scoping here, as for menus, so it
 * is on both reads.
 */
type SiteMeeting = MeetingRecord & { day: string; posted: boolean }

export const listSiteMeetings = async (
  ctx: ContentContext,
  { type, districtType }: MeetingTypeRef,
): Promise<{ typeName: string; meetings: SiteMeeting[] }> => {
  const payload = await getPayload({ config })
  const all = { pagination: false, depth: 0, overrideAccess: true } as const
  const ofSite = { tenant: { equals: ctx.tenant.id } }
  const { docs } = await payload.find({
    collection: 'meetings',
    where: {
      and: [
        ofSite,
        { type: { equals: type } },
        ...(type === 'other' ? [{ districtType: { equals: districtType } }] : []),
      ],
    },
    ...all,
  })
  const own =
    type === 'other' && districtType !== null
      ? await payload.findByID({
          collection: 'meeting-types',
          id: districtType,
          depth: 0,
          overrideAccess: true,
          disableErrors: true,
        })
      : null
  const typeName = SCHOOL_MEETING_TYPES.find((t) => t.value === type)?.label ?? own?.name ?? ''
  if (docs.length === 0 || typeName === '') return { typeName, meetings: [] }

  const { docs: papers } = await payload.find({
    collection: 'meeting-papers',
    where: {
      and: [
        ofSite,
        { _status: { equals: 'published' } },
        { meeting: { in: docs.map((doc) => doc.id) } },
      ],
    },
    ...all,
  })
  const byMeeting = new Map(papers.map((doc) => [relationshipIdOf(doc.meeting as never), doc]))
  const paths = papers.length > 0 ? await listPagePathIndex(ctx) : undefined
  // Kept at noon UTC, so its UTC day is its day (`atNoon`).
  const format = new Intl.DateTimeFormat(ctx.locale, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })
  return {
    typeName,
    meetings: docs.map((doc) => {
      const said = byMeeting.get(String(doc.id))
      const agenda = toRichText(said?.agenda, paths)
      const minutes = toRichText(said?.minutes, paths)
      const day = doc.date.slice(0, 10)
      return {
        id: String(doc.id),
        day,
        iso: day,
        label: format.format(new Date(doc.date)),
        agenda,
        minutes,
        posted: agenda.length > 0 || minutes.length > 0,
      }
    }),
  }
}
