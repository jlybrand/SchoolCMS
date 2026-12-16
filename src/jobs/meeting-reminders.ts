import type { PayloadRequest, TaskConfig } from 'payload'

import {
  isDistrictAdmin,
  isSchoolManager,
  relationshipIdOf,
  tenantIdsFor,
} from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { alertRecipients } from '@/lib/district-digest'
import {
  districtWaitingEmail,
  isReminderTime,
  paperState,
  reminderDays,
  reminderEmail,
  remindersDue,
  reminderWindow,
  type WaitingPaper,
} from '@/lib/meeting-reminders'
import { DISTRICT_TIME_ZONE } from '@/lib/queue-age'
import type { Email } from '@/lib/review-emails'
import { formsTurnedOn } from '@/lib/school-forms'

/**
 * Emails about missing SIC agendas and minutes (Jason, 2026-12-16), as a task on Payload's jobs queue.
 * Hourly, acting only in the 7am hour, district time, decided by the hour it was SCHEDULED for, and
 * never retried — all for the reasons `src/jobs/district-digest.ts` gives. What is due is
 * `src/lib/meeting-reminders.ts`.
 *
 * Only for an active school with the Meetings form on: with it off, nobody there can add an agenda.
 * Reads as the platform; there is no user in a job.
 */
export const MEETING_REMINDERS_TASK = 'meetingReminders'

type Row = Record<string, unknown>

export const runMeetingReminders = async (req: PayloadRequest, at: Date): Promise<void> => {
  if (!isReminderTime(at, DISTRICT_TIME_ZONE)) return

  const { payload } = req
  const all = { pagination: false, depth: 0, overrideAccess: true, req } as const
  const rules = await payload.findGlobal({
    slug: 'meeting-reminders',
    depth: 0,
    overrideAccess: true,
    req,
  })
  const days = reminderDays(rules)
  const { from, to } = reminderWindow(at, days)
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
    ...all,
  })
  if (meetings.length === 0) return

  const ofMeetings = { meeting: { in: meetings.map((meeting) => meeting.id) } }
  const [live, latest] = await Promise.all([
    payload.find({
      collection: 'meeting-papers',
      where: { and: [ofMeetings, { _status: { equals: 'published' } }] },
      ...all,
    }),
    payload.find({ collection: 'meeting-papers', where: ofMeetings, draft: true, ...all }),
  ])
  const byMeeting = (docs: readonly unknown[]) =>
    new Map(docs.map((doc) => [relationshipIdOf((doc as Row).meeting as never), doc] as const))
  const [liveOf, latestOf] = [byMeeting(live.docs), byMeeting(latest.docs)]

  const due = meetings.flatMap((meeting) => {
    const school = relationshipIdOf(meeting.tenant as never)
    if (school === null) return []
    const state = (paper: 'agenda' | 'minutes') =>
      paperState(paper, liveOf.get(String(meeting.id)), latestOf.get(String(meeting.id)))
    return remindersDue({
      at,
      date: meeting.date,
      agenda: state('agenda'),
      minutes: state('minutes'),
      days,
    }).map((reminder) => ({ ...reminder, school, meetingDate: meeting.date }))
  })
  if (due.length === 0) return

  const ids = [...new Set(due.map(({ school }) => school))]
  const ofSchools = { tenant: { in: ids } }
  const [schools, settings, contacts, managers] = await Promise.all([
    payload.find({
      collection: 'tenants',
      where: { and: [{ id: { in: ids } }, { status: { equals: 'active' } }] },
      ...all,
    }),
    payload.find({ collection: 'settings', where: ofSchools, ...all }),
    payload.find({ collection: 'meeting-contacts', where: ofSchools, ...all }),
    payload.find({
      collection: 'users',
      where: {
        and: [{ roles: { in: ['school-manager'] } }, { 'tenants.tenant': { in: ids } }],
      },
      ...all,
    }),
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

  /** Who hears for a school, today: a manager who has since left is no longer its contact. */
  const contactOf = (school: string): { to: string[]; hasAccount: boolean } => {
    const own = managers.docs.filter(
      (user) =>
        isSchoolManager(user as unknown as AuthUser) &&
        tenantIdsFor(user as unknown as AuthUser).includes(school),
    )
    const contact = contacts.docs.find((row) => relationshipIdOf(row.tenant as never) === school)
    const chosen = own.find(
      (user) => String(user.id) === relationshipIdOf(contact?.manager as never),
    )
    if (chosen) return { to: [chosen.email], hasAccount: true }
    if (contact?.email) {
      const email = contact.email.toLowerCase()
      return { to: [contact.email], hasAccount: own.some((u) => u.email.toLowerCase() === email) }
    }
    return { to: own.map((user) => user.email), hasAccount: true }
  }

  /** The person the district chose, while still a district admin; or every admin who gets alerts. */
  const districtTo = async (): Promise<string[]> => {
    const { docs: admins } = await payload.find({
      collection: 'users',
      where: { roles: { in: ['district-admin'] } },
      ...all,
    })
    const person = admins.find(
      (user) =>
        isDistrictAdmin(user as unknown as AuthUser) &&
        String(user.id) === relationshipIdOf(rules.districtPerson as never),
    )
    return person ? [person.email] : alertRecipients(admins).to
  }

  /** No address is logged. */
  const deliver = async (message: { to: string | string[]; cc?: string[] }, email: Email) => {
    try {
      await payload.sendEmail({ ...message, ...email })
      payload.logger.info(`meetingReminders: sent "${email.subject}"`)
      return true
    } catch (err) {
      payload.logger.error(
        `meetingReminders: could not send "${email.subject}": ${(err as Error).message}`,
      )
      return false
    }
  }
  /** One message a person: one bad address never stops the rest. */
  const sendEach = async (to: readonly string[], email: Email) => {
    for (const address of to) await deliver({ to: address }, email)
  }

  const admin = `${(process.env.NEXT_PUBLIC_SERVER_URL ?? '').replace(/\/$/, '')}/admin`
  const district = due.some(({ step }) => step === 'late') ? await districtTo() : []
  const waiting: WaitingPaper[] = []
  for (const { school, paper, step, state, meetingDate } of due) {
    const name = names.get(school)
    if (name === undefined) continue
    // Sent, and waiting on the district: the school has done its part.
    if (state !== 'missing') {
      waiting.push({ school: name, paper, meetingDate })
      continue
    }
    const { to, hasAccount } = contactOf(school)
    if (to.length === 0)
      payload.logger.warn(`meetingReminders: ${name} has no contact and no managers to remind.`)
    const email = reminderEmail({
      paper,
      step,
      meetingDate,
      school: name,
      url: `${admin}/meetings`,
      hasAccount,
    })
    const cc = step === 'late' ? district.filter((address) => !to.includes(address)) : []
    if (to.length === 0 || cc.length === 0) {
      await sendEach([...to, ...cc], email)
      continue
    }
    /**
     * Late: ONE message to the school, the district copied (Jason, 2026-12-16). Resend refuses a whole
     * message for one bad address, so a refused one goes to each person on their own instead.
     */
    if (!(await deliver({ to, cc }, email))) await sendEach([...to, ...cc], email)
  }

  const email = districtWaitingEmail(waiting, `${admin}/approvals`)
  if (email !== null) await sendEach(district, email)
}

export const meetingRemindersTask: TaskConfig = {
  slug: MEETING_REMINDERS_TASK,
  label: 'SIC agenda and minutes reminders',
  retries: 0,
  schedule: [{ cron: '0 * * * *', queue: 'default' }],
  handler: async ({ job, req }) => {
    const scheduled = job.waitUntil ? new Date(job.waitUntil) : null
    const at = scheduled && !Number.isNaN(scheduled.getTime()) ? scheduled : new Date()
    await runMeetingReminders(req, at)
    return { output: {} }
  },
}
