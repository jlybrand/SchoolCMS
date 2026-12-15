import { toRichText } from '@/content/rich-text'

import { DISTRICT_TIME_ZONE } from './queue-age'
import { localDateOf } from './recurrence'

/**
 * MEETINGS (Jason, 2026-12-10 and 2026-12-15): a school's SIC (School Improvement Council) and PTA
 * meetings, and the district's own.
 *
 * TWO RECORDS, so approval is structural. The MEETING (`meetings`) is its day and its type, which a
 * school puts on its site itself, as it does an event. Its PAPERS (`meeting-papers`) are the agenda and
 * the minutes, which go through approval. Neither can carry the other.
 *
 * PURE, shared by the collections, the screens and the queue.
 */
type Row = Record<string, unknown>

/** "January 6, 2027", in the district's time; null for anything that is not a date. */
export const meetingDay = (value: unknown): string | null => {
  const at = typeof value === 'string' ? new Date(value) : null
  return at === null || Number.isNaN(at.getTime())
    ? null
    : new Intl.DateTimeFormat('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: DISTRICT_TIME_ZONE,
      }).format(at)
}

/** The types a SCHOOL's meeting may be. Fixed: the types the district adds are its own (Jason). */
export const SCHOOL_MEETING_TYPES = [
  { value: 'sic', label: 'SIC' },
  { value: 'pta', label: 'PTA' },
] as const

/** How one of the district's own types is stored: this, with which one beside it (`districtType`). */
export const DISTRICT_TYPE = 'other'

/** "SIC meeting", "PTA meeting" — or a district type by the name the district gave it. */
export const meetingKind = (type: unknown, districtType: string | null = null): string => {
  const school = SCHOOL_MEETING_TYPES.find((t) => t.value === type)
  return school ? `${school.label} meeting` : (districtType ?? 'Meeting')
}

/** "SIC meeting, January 6, 2027": what it is called everywhere in the admin. Nobody types it. */
export const meetingTitle = (date: unknown, kind = 'Meeting'): string => {
  const day = meetingDay(date)
  return day === null ? kind : `${kind}, ${day}`
}

export const NEEDS_TYPE = 'Choose the type of meeting.'

/**
 * Whether a meeting's type fits its site (Jason, 2026-12-15): a school's is SIC or PTA; the district's is
 * one it added itself. Null when it does.
 */
export const typeProblem = (
  site: 'school' | 'district',
  type: unknown,
  districtType: unknown,
): string | null => {
  const ofASchool = SCHOOL_MEETING_TYPES.some((t) => t.value === type)
  if (site === 'school') return ofASchool ? null : NEEDS_TYPE
  return type === DISTRICT_TYPE && districtType !== null && districtType !== undefined
    ? null
    : NEEDS_TYPE
}

export const hasWords = (value: unknown): boolean => {
  try {
    return toRichText(value).length > 0
  } catch {
    return false
  }
}

export const NEEDS_DATE = 'Choose the day of the meeting.'

export const NEEDS_AGENDA_OR_MINUTES =
  'Add the agenda or the minutes before sending them for approval.'

/** Whether a meeting's papers say anything. */
export const hasPapers = (papers: unknown): boolean => {
  const row = (papers ?? {}) as Row
  return hasWords(row.agenda) || hasWords(row.minutes)
}

/**
 * What stops the papers being sent, in words; null when they may go. Empty ones may go only when
 * something is LIVE: that is how a school takes an agenda or minutes down — clear them, and send that.
 */
export const papersProblem = (values: unknown, live = false): string | null =>
  live || hasPapers(values) ? null : NEEDS_AGENDA_OR_MINUTES

/** A meeting's day as it is kept: noon UTC, the same day in the district's time. */
export const atNoon = (value: unknown): string | null => {
  const at = typeof value === 'string' || value instanceof Date ? new Date(value) : null
  return at === null || Number.isNaN(at.getTime())
    ? null
    : `${localDateOf(at.toISOString(), DISTRICT_TIME_ZONE)}T12:00:00.000Z`
}

export type NewMeetingCheck = { ok: true; date: string } | { ok: false; error: string }

/**
 * A new meeting's day, as the browser's date box gives it (`2027-01-06`) — kept at noon UTC, as the
 * day picker on the form keeps one, so it is the same day in the district's time.
 */
export const checkNewMeeting = (
  value: unknown,
  /** The ones of the same type: an SIC and a PTA meeting may share a day. */
  meetings: readonly { date: unknown }[],
): NewMeetingCheck => {
  const typed = typeof value === 'string' ? value.trim() : ''
  const date = /^\d{4}-\d{2}-\d{2}$/.test(typed) ? `${typed}T12:00:00.000Z` : ''
  // A day the calendar does not have (February 30) parses to another, or to nothing.
  const at = new Date(date)
  if (date === '' || Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== typed)
    return { ok: false, error: NEEDS_DATE }
  const day = meetingDay(date)
  return meetings.some((meeting) => meetingDay(meeting.date) === day)
    ? {
        ok: false,
        error: `You already have this type of meeting on ${day}. Open it from the list below.`,
      }
    : { ok: true, date }
}

/** A meeting as the school's list shows it, with its papers' state. */
export type MeetingRow = {
  id: number | string
  /** "SIC", "PTA", or the district's own name for it. */
  type: string
  day: string
  agenda: boolean
  minutes: boolean
  /** Where its papers stand; null when it has none to speak of. */
  papers: 'writing' | 'sent' | 'changes' | 'approved' | null
}

/** `live`: something of its papers is on the site, whatever is being written now. */
export const meetingRow = (
  meeting: Row,
  papers: Row | null,
  live = false,
  districtType: string | null = null,
): MeetingRow => {
  const state = papers?.reviewState
  return {
    id: meeting.id as number | string,
    type:
      SCHOOL_MEETING_TYPES.find((t) => t.value === meeting.type)?.label ??
      districtType ??
      'Meeting',
    day: meetingDay(meeting.date) ?? 'No date',
    agenda: hasWords(papers?.agenda),
    minutes: hasWords(papers?.minutes),
    papers:
      state === 'submitted'
        ? 'sent'
        : state === 'changes-requested'
          ? 'changes'
          : !hasPapers(papers) && !live
            ? null
            : papers?._status === 'published'
              ? 'approved'
              : 'writing',
  }
}

/** The July 1 a day's school year began on. Days are `YYYY-MM-DD`, in the district's time. */
export const schoolYearStart = (today: string): string => {
  const [year, month] = today.split('-').map(Number) as [number, number]
  return `${month >= 7 ? year : year - 1}-07-01`
}

/** The dates to come, today's included, soonest first. */
export const datesToCome = <T extends { day: string }>(
  meetings: readonly T[],
  today: string,
): T[] => meetings.filter((m) => m.day >= today).sort((a, b) => a.day.localeCompare(b.day))

/**
 * What the Meetings section shows (Jason, 2026-12-15): this school year's, in calendar order, and the older
 * ones apart, for behind its button. A meeting still to come is here only once its agenda is posted;
 * until then it is a date, for the Meeting dates section.
 */
export const meetingsToShow = <T extends { day: string; posted: boolean }>(
  meetings: readonly T[],
  today: string,
): { current: T[]; earlier: T[] } => {
  const start = schoolYearStart(today)
  const shown = meetings
    .filter((m) => m.day <= today || m.posted)
    .sort((a, b) => a.day.localeCompare(b.day))
  return {
    current: shown.filter((m) => m.day >= start),
    earlier: shown.filter((m) => m.day < start),
  }
}
