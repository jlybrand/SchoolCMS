import { describe, expect, it } from 'vitest'

import {
  atNoon,
  checkNewMeeting,
  datesToCome,
  meetingKind,
  meetingRow,
  meetingsToShow,
  meetingTitle,
  NEEDS_AGENDA_OR_MINUTES,
  NEEDS_DATE,
  NEEDS_TYPE,
  papersProblem,
  schoolYearStart,
  typeProblem,
} from '@/lib/meetings'

/**
 * Meetings (Jason, 2026-12-10 and 2026-12-15): a school's DATES go on its site as the school
 * adds them; each meeting's agenda and minutes go through approval.
 */
const words = (text: string) => ({
  root: {
    type: 'root',
    version: 1,
    children: [{ type: 'paragraph', version: 1, children: [{ type: 'text', text, version: 1 }] }],
  },
})
const EMPTY = { root: { type: 'root', version: 1, children: [] } }
/** January 6, 2027, as the day picker stores a day. */
const JAN_6 = '2027-01-06T12:00:00.000Z'

describe('meetingTitle and meetingKind', () => {
  it('its type and its day, in the district’s time', () => {
    expect(meetingTitle(JAN_6, meetingKind('sic'))).toBe('SIC meeting, January 6, 2027')
    expect(meetingTitle(JAN_6, meetingKind('pta'))).toBe('PTA meeting, January 6, 2027')
    expect(meetingTitle(JAN_6, meetingKind('other', 'Calendar committee'))).toBe(
      'Calendar committee, January 6, 2027',
    )
    // Late on the 6th here is already the 7th in UTC.
    expect(meetingTitle('2027-01-07T02:00:00.000Z')).toBe('Meeting, January 6, 2027')
  })

  it('a date that is not one', () => {
    expect(meetingTitle(undefined, 'SIC meeting')).toBe('SIC meeting')
    expect(meetingTitle('soon')).toBe('Meeting')
  })
})

describe('typeProblem — which types a site may use (Jason, 2026-12-15)', () => {
  it('a school: SIC or PTA, never a district type', () => {
    expect(typeProblem('school', 'sic', null)).toBeNull()
    expect(typeProblem('school', 'pta', undefined)).toBeNull()
    for (const [type, own] of [
      ['other', 3],
      [undefined, null],
      ['board', null],
    ] as const)
      expect(typeProblem('school', type, own)).toBe(NEEDS_TYPE)
  })

  it('the district: one it added itself', () => {
    expect(typeProblem('district', 'other', 3)).toBeNull()
    expect(typeProblem('district', 'other', null)).toBe(NEEDS_TYPE)
    expect(typeProblem('district', 'sic', null)).toBe(NEEDS_TYPE)
  })
})

describe('checkNewMeeting', () => {
  it('a day, kept as the picker keeps one', () => {
    expect(checkNewMeeting('2027-01-06', [])).toEqual({ ok: true, date: JAN_6 })
  })

  it('no day, or not a real one', () => {
    for (const value of ['', null, '2027-02-30', 'January'])
      expect(checkNewMeeting(value, [])).toEqual({
        ok: false,
        error: NEEDS_DATE,
      })
  })

  it('a day that already has a meeting: open that one instead', () => {
    expect(checkNewMeeting('2027-01-06', [{ date: JAN_6 }])).toEqual({
      ok: false,
      error:
        'You already have this type of meeting on January 6, 2027. Open it from the list below.',
    })
  })
})

describe('papersProblem — what stops an agenda or minutes being sent', () => {
  it('nothing written', () => {
    expect(papersProblem({})).toBe(NEEDS_AGENDA_OR_MINUTES)
    expect(papersProblem({ agenda: EMPTY })).toBe(NEEDS_AGENDA_OR_MINUTES)
    expect(papersProblem({ agenda: words('Budget') })).toBeNull()
    expect(papersProblem({ minutes: words('Present: …') })).toBeNull()
  })

  it('cleared, when something is live: that is how a school takes them down', () => {
    expect(papersProblem({ agenda: EMPTY }, true)).toBeNull()
  })
})

describe('atNoon — a day, kept the same way however it arrives', () => {
  it('the district’s day, at noon UTC', () => {
    expect(atNoon('2027-01-06T12:00:00.000Z')).toBe(JAN_6)
    // Eight in the evening of the 6th here.
    expect(atNoon('2027-01-07T01:00:00.000Z')).toBe(JAN_6)
    expect(atNoon('soon')).toBeNull()
    expect(atNoon(undefined)).toBeNull()
  })
})

describe('meetingRow — a meeting in the school’s list', () => {
  const meeting = { id: 4, type: 'pta', date: JAN_6 }
  const said = { agenda: words('Budget'), minutes: EMPTY }

  it('a date alone: no papers', () => {
    const bare = {
      id: 4,
      type: 'PTA',
      day: 'January 6, 2027',
      agenda: false,
      minutes: false,
      papers: null,
    }
    expect(meetingRow(meeting, null)).toEqual(bare)
    expect(meetingRow(meeting, { agenda: EMPTY, reviewState: 'editing' })).toEqual(bare)
  })

  it('which of the two are there, and where they stand', () => {
    const papers = (over: object) => meetingRow(meeting, { ...said, ...over }).papers
    expect(meetingRow(meeting, said)).toMatchObject({ agenda: true, minutes: false })
    expect(papers({ _status: 'draft', reviewState: 'editing' })).toBe('writing')
    expect(papers({ _status: 'draft', reviewState: 'submitted' })).toBe('sent')
    expect(papers({ _status: 'draft', reviewState: 'changes-requested' })).toBe('changes')
    expect(papers({ _status: 'published' })).toBe('approved')
    // Cleared but not yet sent, with the old ones still on the site.
    expect(meetingRow(meeting, { _status: 'draft', reviewState: 'editing' }, true).papers).toBe(
      'writing',
    )
  })
})

/**
 * What the two page sections show (Jason, 2026-12-15): the dates to come, and this school year's
 * meetings with the older ones behind a button. A school year runs from July 1.
 */
describe('schoolYearStart', () => {
  it('the July 1 on or before the day', () => {
    expect(schoolYearStart('2026-12-15')).toBe('2026-07-01')
    expect(schoolYearStart('2027-06-30')).toBe('2026-07-01')
    expect(schoolYearStart('2027-07-01')).toBe('2027-07-01')
  })
})

describe('meetingsToShow', () => {
  const on = (day: string, posted = false) => ({ day, posted })
  const today = '2026-12-15'

  it('this school year’s, in calendar order (Jason); older ones apart', () => {
    const all = [on('2026-05-06', true), on('2026-09-16', true), on('2026-11-11'), on('2025-10-01')]
    const { current, earlier } = meetingsToShow(all, today)
    expect(current.map((m) => m.day)).toEqual(['2026-09-16', '2026-11-11'])
    expect(earlier.map((m) => m.day)).toEqual(['2025-10-01', '2026-05-06'])
  })

  it('one to come only once something is posted: until then it is a date', () => {
    const { current } = meetingsToShow([on('2027-01-06'), on('2027-02-03', true), on(today)], today)
    expect(current.map((m) => m.day)).toEqual([today, '2027-02-03'])
  })
})

describe('datesToCome', () => {
  it('today’s and after, soonest first', () => {
    const days = ['2027-02-03', '2026-11-11', '2026-12-15', '2027-01-06'].map((day) => ({ day }))
    expect(datesToCome(days, '2026-12-15').map((d) => d.day)).toEqual([
      '2026-12-15',
      '2027-01-06',
      '2027-02-03',
    ])
  })
})
