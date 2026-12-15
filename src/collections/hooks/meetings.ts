import {
  ValidationError,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeValidateHook,
  type PayloadRequest,
} from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { isDeletingSite } from '@/collections/hooks/tenant-delete'
import {
  atNoon,
  DISTRICT_TYPE,
  hasPapers,
  meetingDay,
  meetingKind,
  meetingTitle,
  typeProblem,
} from '@/lib/meetings'

const refuse = (message: string, path = 'date'): never => {
  throw new ValidationError({ errors: [{ path, message }] })
}

/**
 * A meeting's type fits its site — SIC or PTA for a school, the district's own for the district — and
 * there is one a day of each type (Jason, 2026-12-15); every date is kept the same way (`atNoon`). The
 * screens say so first; this is the rule, on every route.
 */
export const meetingFitsItsSite: CollectionBeforeValidateHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data) return data
  const merged = { ...originalDoc, ...data } as Record<string, unknown>
  const tenant = relationshipIdOf(merged.tenant as never)
  // No site: the field's own check says so.
  if (tenant === null) return data
  const site = await req.payload.findByID({
    collection: 'tenants',
    id: tenant,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    req,
  })
  const ofDistrict = site?.type === 'district'
  const districtType = relationshipIdOf(merged.districtType as never)
  const problem = typeProblem(ofDistrict ? 'district' : 'school', merged.type, districtType)
  if (problem) refuse(problem, 'type')

  // Not a date: the field's own check says so.
  const date = atNoon(merged.date)
  if (date === null) return data
  const { docs } = await req.payload.find({
    collection: 'meetings',
    where: {
      and: [
        { tenant: { equals: tenant } },
        { date: { equals: date } },
        ofDistrict ? { districtType: { equals: districtType } } : { type: { equals: merged.type } },
        ...(originalDoc?.id === undefined ? [] : [{ id: { not_equals: originalDoc.id } }]),
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (docs.length > 0) refuse(`There is already a meeting of this type on ${meetingDay(date)}.`)
  return { ...data, date, ...(ofDistrict ? {} : { districtType: null }) }
}

/** A type the district's meetings use is not removed from under them (Jason, 2026-12-15). */
export const keepTypeInUse: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { totalDocs } = await req.payload.count({
    collection: 'meetings',
    where: { districtType: { equals: id } },
    overrideAccess: true,
    req,
  })
  if (totalDocs > 0)
    refuse(
      `${totalDocs} ${totalDocs === 1 ? 'meeting is' : 'meetings are'} of this type. Remove ${totalDocs === 1 ? 'it' : 'them'} first, or rename the type.`,
      'name',
    )
}

/** What a stored meeting is called, its district type looked up by today's name. */
export const titleOfMeeting = async (
  meeting: Record<string, unknown>,
  req: PayloadRequest,
): Promise<string> => {
  const id = relationshipIdOf(meeting.districtType as never)
  const own =
    meeting.type !== DISTRICT_TYPE || id === null
      ? null
      : await req.payload.findByID({
          collection: 'meeting-types',
          id,
          depth: 0,
          overrideAccess: true,
          disableErrors: true,
          req,
        })
  return meetingTitle(meeting.date, meetingKind(meeting.type, own?.name ?? null))
}

/**
 * A meeting with an agenda or minutes is not removed with its date (Jason, 2026-12-15): those are the
 * council's record, and taking them down goes through approval — cleared, and sent. Live ones count,
 * and ones still being written. Empty papers go with the meeting.
 */
export const keepMeetingWithPapers: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (isDeletingSite(req)) return
  const read = (draft: boolean) =>
    req.payload.find({
      collection: 'meeting-papers',
      where: { meeting: { equals: id } },
      draft,
      pagination: false,
      depth: 0,
      overrideAccess: true,
      req,
    })
  const [live, latest] = await Promise.all([read(false), read(true)])
  if ([...live.docs, ...latest.docs].some(hasPapers))
    refuse(
      'This meeting has an agenda or minutes. Open it, clear them and send that for approval first.',
    )
  for (const papers of live.docs)
    await req.payload.delete({
      collection: 'meeting-papers',
      id: papers.id,
      overrideAccess: true,
      req,
    })
}
