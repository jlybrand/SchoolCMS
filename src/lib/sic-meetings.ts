import { toRichText } from '@/content/rich-text'

import { DISTRICT_TIME_ZONE } from './queue-age'
import { localDateOf } from './recurrence'

/**
 * A school's SIC (School Improvement Council) meetings (Jason, 2026-12-10 and 2026-12-15).
 *
 * TWO RECORDS, so approval is structural. The MEETING (`sic-meetings`) is its day, which the school
 * puts on the site itself, as it does an event. Its PAPERS (`sic-papers`) are the agenda and the
 * minutes, which go through approval. Neither can carry the other.
 *
 * PURE, shared by the two collections, the manager's screens and the queue.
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

/** What a meeting is called in the queue, the emails and the district's list. Nobody types it. */
export const meetingTitle = (date: unknown, school: string | null): string => {
  const day = meetingDay(date)
  const title = day === null ? 'SIC meeting' : `SIC meeting, ${day}`
  return school === null ? title : `${title} — ${school}`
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
        error: `You already have a meeting on ${day}. Open it from the list below.`,
      }
    : { ok: true, date }
}

/** A meeting as the school's list shows it, with its papers' state. */
export type MeetingRow = {
  id: number | string
  day: string
  agenda: boolean
  minutes: boolean
  /** Where its papers stand; null when it has none to speak of. */
  papers: 'writing' | 'sent' | 'changes' | 'approved' | null
}

/** `live`: something of its papers is on the site, whatever is being written now. */
export const meetingRow = (meeting: Row, papers: Row | null, live = false): MeetingRow => {
  const state = papers?.reviewState
  return {
    id: meeting.id as number | string,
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
