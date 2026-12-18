import type { PayloadRequest, TaskConfig } from 'payload'

import { isDistrictAdmin, isSchoolManager, tenantIdsFor } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { reportCardStanding } from '@/admin/ReportCards/report-card-standing'
import { isReminderTime } from '@/lib/meeting-reminders'
import { DISTRICT_TIME_ZONE } from '@/lib/queue-age'
import { reportCardEmail, reportCardStep } from '@/lib/report-card-reminders'
import type { Email } from '@/lib/review-emails'

/**
 * STATE REPORT CARD REMINDERS (Jason, 2026-12-17), once a day at the district's morning hour, as the SIC meeting
 * reminders: before the due date, to every school manager of a school that has not updated its report card; the
 * day after, the late email to them with the district person copied. The rules are
 * `src/lib/report-card-reminders.ts`.
 */
export const REPORT_CARD_REMINDERS_TASK = 'reportCardReminders'

export const runReportCardReminders = async (req: PayloadRequest, at: Date): Promise<void> => {
  if (!isReminderTime(at, DISTRICT_TIME_ZONE)) return
  const { payload } = req
  const standing = await reportCardStanding(payload, { at, req })
  const step = reportCardStep({ at, due: standing.due, days: standing.days })
  const behind = standing.schools.filter(({ updated }) => !updated)
  if (step === null || behind.length === 0) return

  const all = { pagination: false, depth: 0, overrideAccess: true, req } as const
  const { docs: users } = await payload.find({
    collection: 'users',
    where: { roles: { in: ['school-manager', 'district-admin'] } },
    ...all,
  })
  const managersOf = (school: string) =>
    users
      .filter(
        (user) =>
          isSchoolManager(user as unknown as AuthUser) &&
          tenantIdsFor(user as unknown as AuthUser).includes(school),
      )
      .map(({ email }) => email)
  const districtPerson =
    step === 'late'
      ? users.find(
          (user) =>
            isDistrictAdmin(user as unknown as AuthUser) &&
            String(user.id) === standing.districtPerson,
        )?.email
      : undefined

  const deliver = async (message: { to: string | string[]; cc?: string[] }, email: Email) => {
    try {
      await payload.sendEmail({ ...message, ...email })
      payload.logger.info(`reportCardReminders: sent "${email.subject}"`)
      return true
    } catch (err) {
      payload.logger.error(
        `reportCardReminders: could not send "${email.subject}": ${(err as Error).message}`,
      )
      return false
    }
  }

  const url = `${(process.env.NEXT_PUBLIC_SERVER_URL ?? '').replace(/\/$/, '')}/admin/update-report-card`
  for (const school of behind) {
    const to = managersOf(school.id)
    const cc = districtPerson ? [districtPerson] : []
    if (to.length === 0 && cc.length === 0) continue
    const email = reportCardEmail({ step, due: standing.due, school: school.name, url })
    // Resend refuses a whole message for one bad address: then each person on their own.
    if (!(await deliver(to.length > 0 ? { to, cc } : { to: cc }, email)))
      for (const address of [...to, ...cc]) await deliver({ to: address }, email)
  }
}

export const reportCardRemindersTask: TaskConfig = {
  slug: REPORT_CARD_REMINDERS_TASK,
  label: 'State report card reminders',
  retries: 0,
  schedule: [{ cron: '0 * * * *', queue: 'default' }],
  handler: async ({ job, req }) => {
    const scheduled = job.waitUntil ? new Date(job.waitUntil) : null
    const at = scheduled && !Number.isNaN(scheduled.getTime()) ? scheduled : new Date()
    await runReportCardReminders(req, at)
    return { output: {} }
  },
}
