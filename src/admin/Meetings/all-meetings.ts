import { relationshipIdOf } from '@/access/predicates'
import { latePapers, paperState, type Paper, type ReminderDays } from '@/lib/meeting-reminders'
import { meetingDay, SCHOOL_MEETING_TYPES } from '@/lib/meetings'

/**
 * MEETINGS, for the district (Jason, 2026-12-16): every site's on one screen, newest first, with where each one's
 * agenda and minutes stand (`AllMeetingsView`). In place of three lists in the side menu. PURE: what a
 * row says.
 */
export const ALL_MEETINGS_PATH = '/admin/all-meetings'

/** Everything about meetings that the menu's item stands for. */
export const MEETING_COLLECTIONS = ['meetings', 'meeting-papers', 'meeting-contacts'] as const

export type PaperWords = 'Added' | 'Waiting for approval' | 'Late' | 'Not yet'

export type MeetingOverview = {
  id: number | string
  site: string
  type: string
  day: string
  agenda: PaperWords
  minutes: PaperWords
}

type Row = Record<string, unknown>

/** Late as the reminder emails have it: SIC only, and this school year's (`latePapers`). */
export const meetingOverview = (
  meeting: Row,
  {
    sites,
    types,
    live,
    latest,
    at,
    days,
  }: {
    sites: ReadonlyMap<string, string>
    types: ReadonlyMap<string, string>
    /** Its papers as they are on the site, and as last written; undefined for none. */
    live: unknown
    latest: unknown
    at: Date
    days: ReminderDays
  },
): MeetingOverview => {
  const state = {
    agenda: paperState('agenda', live, latest),
    minutes: paperState('minutes', live, latest),
  }
  const late = meeting.type === 'sic' ? latePapers({ at, date: meeting.date, days, ...state }) : []
  const words = (paper: Paper): PaperWords =>
    state[paper] === 'posted'
      ? 'Added'
      : state[paper] === 'sent'
        ? 'Waiting for approval'
        : late.includes(paper)
          ? 'Late'
          : 'Not yet'
  return {
    id: meeting.id as number | string,
    site: sites.get(relationshipIdOf(meeting.tenant as never) ?? '') ?? 'Unknown site',
    type:
      SCHOOL_MEETING_TYPES.find(({ value }) => value === meeting.type)?.label ??
      types.get(relationshipIdOf(meeting.districtType as never) ?? '') ??
      'Meeting',
    day: meetingDay(meeting.date) ?? 'No date',
    agenda: words('agenda'),
    minutes: words('minutes'),
  }
}
