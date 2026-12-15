import {
  ValidationError,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeValidateHook,
} from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { isDeletingSite } from '@/collections/hooks/tenant-delete'
import { atNoon, hasPapers, meetingDay } from '@/lib/sic-meetings'

const refuse = (message: string): never => {
  throw new ValidationError({ errors: [{ path: 'date', message }] })
}

/**
 * One meeting a day for a school (Jason, 2026-12-15), and every date kept the same way (`atNoon`). The
 * screens say so first; this is the rule, on every route.
 */
export const oneMeetingADay: CollectionBeforeValidateHook = async ({ data, originalDoc, req }) => {
  if (data?.date === undefined) return data
  const date = atNoon(data.date)
  // Not a date: the field's own check says so.
  if (date === null) return data
  const site = relationshipIdOf((data.tenant ?? originalDoc?.tenant) as never)
  if (site !== null) {
    const { docs } = await req.payload.find({
      collection: 'sic-meetings',
      where: {
        and: [
          { tenant: { equals: site } },
          { date: { equals: date } },
          ...(originalDoc?.id === undefined ? [] : [{ id: { not_equals: originalDoc.id } }]),
        ],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })
    if (docs.length > 0) refuse(`There is already a meeting on ${meetingDay(date)}.`)
  }
  return { ...data, date }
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
      collection: 'sic-papers',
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
      collection: 'sic-papers',
      id: papers.id,
      overrideAccess: true,
      req,
    })
}
