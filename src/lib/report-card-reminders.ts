import { meetingDay } from './meetings'
import { DAY, DISTRICT_TIME_ZONE, localDay } from './queue-age'
import { emailDocument, escapeHtml, oneLine, SIGN_OFF, type Email } from './review-emails'

/**
 * THE STATE REPORT CARD'S DUE DATE (Jason, 2026-12-17): a month and day, the same every year, one for every school,
 * set by the district. A school that has not updated its report card for this year's date is emailed 7 and 2 days
 * before; the day after, its managers get a late email with the district person copied. PURE: the date, the days,
 * what "updated" means, the words.
 */
export const REPORT_CARD_DEFAULTS = { first: 7, second: 2 } as const

export type ReportCardDays = { first: number; second: number }
export type ReportCardStep = 'first' | 'second' | 'late'

export const MAX_REPORT_CARD_DAYS = 60

const usable = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 1 &&
  value <= MAX_REPORT_CARD_DAYS

export const reportCardDays = (stored: unknown): ReportCardDays => {
  const row = (stored ?? {}) as Record<string, unknown>
  return {
    first: usable(row.first) ? row.first : REPORT_CARD_DEFAULTS.first,
    second: usable(row.second) ? row.second : REPORT_CARD_DEFAULTS.second,
  }
}

export type ReportCardDate = { month: number; day: number }

/** The district's month and day, or null when it has set none. The month is stored as a radio choice: '1'–'12'. */
export const reportCardDate = (stored: unknown): ReportCardDate | null => {
  const row = (stored ?? {}) as Record<string, unknown>
  const month = Number(row.dueMonth)
  const day = row.dueDay
  return Number.isInteger(month) &&
    month >= 1 &&
    month <= 12 &&
    typeof day === 'number' &&
    Number.isInteger(day) &&
    day >= 1 &&
    day <= daysIn(month, 2024)
    ? { month, day }
    : null
}

/** Days in a month; `month` 1–12. */
const daysIn = (month: number, year: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate()

/** A year's date, at noon UTC: the same day in the district. February 29 is February 28 in a year without it. */
const dateIn = (year: number, { month, day }: ReportCardDate): Date =>
  new Date(Date.UTC(year, month - 1, Math.min(day, daysIn(month, year)), 12))

/**
 * The due date that counts today: of last year's, this year's and next year's, the nearest — so a date passed
 * stays the one that counts for six months, while a school may still be late for it.
 */
export const reportCardDue = (at: Date, date: ReportCardDate | null): string | null => {
  if (date === null) return null
  const year = new Date(localDay(at, DISTRICT_TIME_ZONE)).getUTCFullYear()
  const nearest = [year - 1, year, year + 1]
    .map((y) => dateIn(y, date))
    .reduce((best, next) =>
      Math.abs(next.getTime() - at.getTime()) < Math.abs(best.getTime() - at.getTime())
        ? next
        : best,
    )
  return nearest.toISOString()
}

/** How long before its due date a report card sent counts for that year: six months. */
export const REPORT_CARD_WINDOW_DAYS = 182

/** Days until the due date, on the district's calendar; negative after it. Null for no date. */
const daysUntil = (at: Date, due: unknown): number | null => {
  const day = typeof due === 'string' ? new Date(due) : null
  return day === null || Number.isNaN(day.getTime())
    ? null
    : Math.round((localDay(day, DISTRICT_TIME_ZONE) - localDay(at, DISTRICT_TIME_ZONE)) / DAY)
}

/** The email due today, if any; whether the school has updated is the caller's to ask. */
export const reportCardStep = ({
  at,
  due,
  days,
}: {
  at: Date
  due: unknown
  days: ReportCardDays
}): ReportCardStep | null => {
  const until = daysUntil(at, due)
  if (until === null) return null
  if (until === days.first) return 'first'
  if (until === days.second) return 'second'
  return until === -1 ? 'late' : null
}

type Version = { reviewState?: unknown; updatedAt?: unknown } | null | undefined

const after = (when: unknown, from: string | null): boolean =>
  typeof when === 'string' && from !== null && new Date(when).getTime() >= new Date(from).getTime()

/**
 * Sent for approval, or approved, in the six months before this year's due date or any time since — late counts.
 * Sent back by the district, it is not; nor while only being edited.
 */
export const reportCardUpdated = ({
  due,
  latest,
  live,
}: {
  due: string | null
  latest: Version
  live: Version
}): boolean => {
  const setAt =
    due === null
      ? null
      : new Date(new Date(due).getTime() - REPORT_CARD_WINDOW_DAYS * DAY).toISOString()
  const state = latest?.reviewState
  if (state === 'changes-requested') return false
  if ((state === 'submitted' || state === 'scheduled') && after(latest?.updatedAt, setAt))
    return true
  return after(live?.updatedAt, setAt)
}

const SUBJECTS: Record<ReportCardStep, string> = {
  first: 'Reminder',
  second: 'Second reminder',
  late: 'Late',
}

export const reportCardEmail = ({
  step,
  due,
  school,
  url,
}: {
  step: ReportCardStep
  due: unknown
  school: string
  url: string
}): Email => {
  const day = meetingDay(due) ?? ''
  const at = oneLine(school)
  const subject =
    step === 'late'
      ? `${SUBJECTS.late}: the State Report Card was due ${day}`
      : `${SUBJECTS[step]}: the State Report Card is due ${day}`
  const what =
    step === 'late'
      ? `${at}’s State Report Card was due ${day} and has not been sent to the district.`
      : `${at}’s State Report Card is due ${day}. It has not been sent to the district since the date was set.`
  const how =
    'Open “Update state report card”, paste the address of the school’s page on the state’s site, and press “Send for approval”:'
  return {
    subject,
    text: [what, '', how, '', url, '', SIGN_OFF].join('\n'),
    html: emailDocument(
      subject,
      `<p>${escapeHtml(what)}</p><p>${escapeHtml(how)}</p><p><a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>`,
    ),
  }
}

type OnScreen = { at: Date; due: unknown; days: ReportCardDays; updated: boolean }

/** The school's home screen: from the first reminder on, and once late, until it is updated. */
export const reportCardNote = ({ at, due, days, updated }: OnScreen): string | null => {
  const until = daysUntil(at, due)
  if (updated || until === null || until > days.first) return null
  const day = meetingDay(due) ?? ''
  return until >= 0
    ? `Your State Report Card is due ${day}. Update it and send it for approval.`
    : `Your State Report Card was due ${day}. Update it and send it for approval.`
}

/** The district's dashboard: past the date and not updated. */
export const reportCardLate = ({ at, due, updated }: OnScreen): boolean => {
  const until = daysUntil(at, due)
  return !updated && until !== null && until < 0
}
