import type { Payload, PayloadRequest } from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { formsTurnedOn } from '@/lib/school-forms'
import {
  reportCardDate,
  reportCardDays,
  reportCardDue,
  reportCardLate,
  reportCardNote,
  reportCardUpdated,
  type ReportCardDays,
} from '@/lib/report-card-reminders'

/**
 * Where each school's State Report Card stands against the district's due date (Jason, 2026-12-17) — for the
 * reminder job, the school's home screen and the district's dashboard alike. Read with access overridden: the
 * callers decide who sees what.
 */
export type ReportCardStanding = {
  due: string | null
  days: ReportCardDays
  districtPerson: string | null
  schools: { id: string; name: string; updated: boolean }[]
}

export const reportCardStanding = async (
  payload: Payload,
  {
    at = new Date(),
    schools: only,
    req,
  }: { at?: Date; schools?: readonly string[]; req?: PayloadRequest } = {},
): Promise<ReportCardStanding> => {
  const all = {
    pagination: false,
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  } as const
  const rules = await payload.findGlobal({
    slug: 'report-card-reminders',
    depth: 0,
    overrideAccess: true,
    ...(req ? { req } : {}),
  })
  const due = reportCardDue(at, reportCardDate(rules))
  const days = reportCardDays(rules)
  const districtPerson = relationshipIdOf(rules.districtPerson as never)
  if (due === null) return { due, days, districtPerson, schools: [] }

  const tenants = await payload.find({
    collection: 'tenants',
    where: {
      and: [{ type: { equals: 'school' } }, ...(only ? [{ id: { in: [...only] } }] : [])],
    },
    ...all,
  })
  const ids = tenants.docs.map(({ id }) => id)
  const [settings, latest, live] = await Promise.all([
    payload.find({ collection: 'settings', where: { tenant: { in: ids } }, ...all }),
    payload.find({
      collection: 'report-cards',
      where: { tenant: { in: ids } },
      draft: true,
      ...all,
    }),
    payload.find({
      collection: 'report-cards',
      where: { and: [{ tenant: { in: ids } }, { _status: { equals: 'published' } }] },
      ...all,
    }),
  ])
  const of = <T extends { tenant?: unknown }>(docs: T[], school: string) =>
    docs.find((doc) => relationshipIdOf(doc.tenant as never) === school)

  return {
    due,
    days,
    districtPerson,
    schools: tenants.docs.flatMap((tenant) => {
      const id = String(tenant.id)
      // Only a school whose site has the report card form on (Jason, 2026-12-15).
      if (!formsTurnedOn(of(settings.docs, id)).has('reportCard')) return []
      return [
        {
          id,
          name: tenant.name,
          updated: reportCardUpdated({
            due,
            latest: of(latest.docs, id) ?? null,
            live: of(live.docs, id) ?? null,
          }),
        },
      ]
    }),
  }
}

/** The school's home screen (Jason, 2026-12-17): its report card is due soon or late, and not updated. */
export const reportCardNoteFor = async (
  payload: Payload,
  school: string | null | undefined,
  at = new Date(),
): Promise<string | null> => {
  if (!school) return null
  const standing = await reportCardStanding(payload, { at, schools: [school] })
  const own = standing.schools[0]
  return own
    ? reportCardNote({ at, due: standing.due, days: standing.days, updated: own.updated })
    : null
}

/** The district's dashboard: the schools past the due date and not updated, A to Z. */
export const lateReportCards = async (
  payload: Payload,
  at = new Date(),
): Promise<{ due: string | null; schools: string[] }> => {
  const standing = await reportCardStanding(payload, { at })
  return {
    due: standing.due,
    schools: standing.schools
      .filter(({ updated }) =>
        reportCardLate({ at, due: standing.due, days: standing.days, updated }),
      )
      .map(({ name }) => name)
      .sort((a, b) => a.localeCompare(b)),
  }
}
