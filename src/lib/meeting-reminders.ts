import { toEmailHref } from './contact'
import { DIGEST_HOUR, localTime } from './district-digest'
import { hasWords, meetingDay } from './meetings'
import { DAY, DISTRICT_TIME_ZONE, localDay } from './queue-age'
import { emailDocument, escapeHtml, oneLine, SIGN_OFF, type Email } from './review-emails'

/**
 * REMINDERS for an SIC meeting's agenda and minutes (Jason, 2026-12-16): the school's contact is emailed
 * while one is missing, and at the deadline the district is copied. SIC only for now, not PTA and not
 * the district's own meetings.
 *
 * Each is due on ONE exact day, counted from the meeting's date as it stands that morning. So a date
 * added late skips the days already past, a moved one is followed, and nothing need record what was
 * sent. A run the server was down for still happens, deciding by the hour it was scheduled for
 * (`src/jobs/meeting-reminders.ts`).
 *
 * PURE: who is due, whether the settings make sense, what the emails say.
 */
export type Paper = 'agenda' | 'minutes'
export type ReminderStep = 'first' | 'second' | 'late'
/** `sent`: waiting on the district, so the school's contact has nothing left to do. */
export type PaperState = 'missing' | 'sent' | 'posted'

/** Agenda reminders count days BEFORE the meeting; every other number, days AFTER it. */
export const REMINDER_DEFAULTS = {
  agendaFirst: 7,
  agendaSecond: 2,
  agendaLate: 1,
  minutesFirst: 2,
  minutesLate: 4,
}
export type ReminderDays = typeof REMINDER_DEFAULTS
export type ReminderDay = keyof ReminderDays

export const MAX_REMINDER_DAYS = 60

const usable = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_REMINDER_DAYS

const NAMES = Object.keys(REMINDER_DEFAULTS) as ReminderDay[]

/** The district's days, with the default for any it has not set. */
export const reminderDays = (stored: unknown): ReminderDays => {
  const row = (stored ?? {}) as Record<string, unknown>
  return Object.fromEntries(
    NAMES.map((name) => [name, usable(row[name]) ? row[name] : REMINDER_DEFAULTS[name]]),
  ) as ReminderDays
}

/** What is wrong with the days as typed, each beside its own box. */
export const checkReminderDays = (
  values: Record<string, unknown>,
): { path: ReminderDay; message: string }[] => {
  const wrong = NAMES.filter((name) => !usable(values[name]))
  if (wrong.length > 0)
    return wrong.map((path) => ({
      path,
      message: `Enter a whole number of days, from 1 to ${MAX_REMINDER_DAYS}.`,
    }))
  const days = values as ReminderDays
  return [
    ...(days.agendaSecond >= days.agendaFirst
      ? [
          {
            path: 'agendaSecond' as const,
            message: 'The second reminder must be closer to the meeting than the first.',
          },
        ]
      : []),
    ...(days.minutesLate <= days.minutesFirst
      ? [
          {
            path: 'minutesLate' as const,
            message: 'Minutes must become late after their reminder goes out.',
          },
        ]
      : []),
  ]
}

/** The digest's hour, but on any day of the week: a deadline can fall on a Sunday. */
export const isReminderTime = (at: Date, timeZone: string): boolean =>
  localTime(at, timeZone).hour === DIGEST_HOUR

/** Where one paper stands, from what is live and the newest version. */
export const paperState = (paper: Paper, live: unknown, latest: unknown): PaperState => {
  const says = (row: unknown) => hasWords((row as Record<string, unknown> | null)?.[paper])
  if (says(live)) return 'posted'
  const state = (latest as { reviewState?: unknown } | null)?.reviewState
  return says(latest) && (state === 'submitted' || state === 'scheduled') ? 'sent' : 'missing'
}

export type DueReminder = { paper: Paper; step: ReminderStep; state: PaperState }

/** What is due TODAY for one meeting. `late` is due for a paper still waiting on the district, too. */
export const remindersDue = ({
  at,
  date,
  agenda,
  minutes,
  days,
}: {
  at: Date
  date: unknown
  agenda: PaperState
  minutes: PaperState
  days: ReminderDays
}): DueReminder[] => {
  const meeting = typeof date === 'string' ? new Date(date) : null
  if (meeting === null || Number.isNaN(meeting.getTime())) return []
  const since = Math.round(
    (localDay(at, DISTRICT_TIME_ZONE) - localDay(meeting, DISTRICT_TIME_ZONE)) / DAY,
  )
  const schedule: [Paper, ReminderStep, PaperState, number][] = [
    ['agenda', 'first', agenda, -days.agendaFirst],
    ['agenda', 'second', agenda, -days.agendaSecond],
    ['agenda', 'late', agenda, days.agendaLate],
    ['minutes', 'first', minutes, days.minutesFirst],
    ['minutes', 'late', minutes, days.minutesLate],
  ]
  return schedule
    .filter(
      ([, step, state, on]) =>
        on === since && (step === 'late' ? state !== 'posted' : state === 'missing'),
    )
    .map(([paper, step, state]) => ({ paper, step, state }))
}

/** The meetings worth reading: any that could be due today, with a day to spare each way. */
export const reminderWindow = (at: Date, days: ReminderDays): { from: string; to: string } => ({
  from: new Date(
    at.getTime() - (Math.max(days.agendaLate, days.minutesLate) + 1) * DAY,
  ).toISOString(),
  to: new Date(at.getTime() + (days.agendaFirst + 1) * DAY).toISOString(),
})

const typed = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

/** What is wrong with a contact's name and email. Both empty is fine: the school's managers get them. */
export const contactProblem = (values: {
  name?: unknown
  email?: unknown
}): { path: 'name' | 'email'; message: string } | null => {
  const name = typed(values.name)
  const email = typed(values.email)
  if (name === '' && email === '') return null
  if (name === '') return { path: 'name', message: 'Enter the person’s name.' }
  return toEmailHref(email) === null
    ? { path: 'email', message: 'Enter one email address, like name@example.org.' }
    : null
}

export type ReminderEmailInput = {
  paper: Paper
  step: ReminderStep
  meetingDate: unknown
  school: string
  /** The school's Meetings screen. */
  url: string
  /** Whether the reader can sign in. A council member may not be staff. */
  hasAccount: boolean
}

const SUBJECTS: Record<ReminderStep, string> = {
  first: 'Reminder',
  second: 'Second reminder',
  late: 'Not posted',
}

export const reminderEmail = ({
  paper,
  step,
  meetingDate,
  school,
  url,
  hasAccount,
}: ReminderEmailInput): Email => {
  const day = meetingDay(meetingDate) ?? ''
  const at = oneLine(school)
  const are = paper === 'agenda' ? 'has' : 'have'
  const it = paper === 'agenda' ? 'it' : 'them'
  const heading = `${SUBJECTS[step]}: the SIC ${paper} for ${day}`
  const what =
    step === 'late'
      ? `The ${paper} for ${at}’s SIC meeting on ${day} ${are} not been posted on the school’s website.`
      : `The ${paper} for ${at}’s SIC meeting on ${day} ${are} not been sent to the district for approval yet.`
  const how = hasAccount
    ? `Open Meetings, choose ${day}, add the ${paper} and press “Send for approval”:`
    : `Please give the ${paper} to the school’s website manager, who can add ${it} and send ${it} for approval.`
  return {
    subject: heading,
    text: [what, '', how, ...(hasAccount ? ['', url] : []), '', SIGN_OFF].join('\n'),
    html: emailDocument(
      heading,
      `<p>${escapeHtml(what)}</p><p>${escapeHtml(how)}</p>` +
        (hasAccount ? `<p><a href="${escapeHtml(url)}">Open Meetings</a></p>` : ''),
    ),
  }
}

export type WaitingPaper = { school: string; paper: Paper; meetingDate: unknown }

/**
 * The district's own, for papers past their deadline that the school HAS sent: the school is not
 * emailed about those, so there is nothing to copy the district on. One email for every school's.
 */
export const districtWaitingEmail = (
  waiting: readonly WaitingPaper[],
  queueUrl: string,
): Email | null => {
  if (waiting.length === 0) return null
  const heading = `Not posted: ${waiting.length} SIC ${waiting.length === 1 ? 'agenda or minutes' : 'agendas or minutes'} waiting for your approval`
  const intro = 'These are past their deadline, and the school has sent them for approval:'
  const lines = waiting.map(
    ({ school, paper, meetingDate }) =>
      `${oneLine(school)}: ${paper} for ${meetingDay(meetingDate) ?? ''}`,
  )
  return {
    subject: heading,
    text: [
      intro,
      '',
      ...lines.map((line) => `- ${line}`),
      '',
      'Open the approval queue:',
      '',
      queueUrl,
      '',
      SIGN_OFF,
    ].join('\n'),
    html: emailDocument(
      heading,
      `<p>${escapeHtml(intro)}</p><ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>` +
        `<p><a href="${escapeHtml(queueUrl)}">Open the approval queue</a></p>`,
    ),
  }
}
