import { describe, expect, it } from 'vitest'

import {
  atNoon,
  checkNewMeeting,
  meetingRow,
  meetingTitle,
  NEEDS_AGENDA_OR_MINUTES,
  NEEDS_DATE,
  papersProblem,
} from '@/lib/sic-meetings'

/**
 * A school's SIC meetings (Jason, 2026-12-10 and 2026-12-15): the DATES go on the site as the school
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

describe('meetingTitle', () => {
  it('the day, in the district’s time, and the school when there is one', () => {
    expect(meetingTitle(JAN_6, null)).toBe('SIC meeting, January 6, 2027')
    expect(meetingTitle(JAN_6, 'Alston Middle School')).toBe(
      'SIC meeting, January 6, 2027 — Alston Middle School',
    )
    // Late on the 6th here is already the 7th in UTC.
    expect(meetingTitle('2027-01-07T02:00:00.000Z', null)).toBe('SIC meeting, January 6, 2027')
  })

  it('a date that is not one', () => {
    expect(meetingTitle(undefined, null)).toBe('SIC meeting')
    expect(meetingTitle('soon', null)).toBe('SIC meeting')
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
      error: 'You already have a meeting on January 6, 2027. Open it from the list below.',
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
  const meeting = { id: 4, date: JAN_6 }
  const said = { agenda: words('Budget'), minutes: EMPTY }

  it('a date alone: no papers', () => {
    const bare = { id: 4, day: 'January 6, 2027', agenda: false, minutes: false, papers: null }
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
