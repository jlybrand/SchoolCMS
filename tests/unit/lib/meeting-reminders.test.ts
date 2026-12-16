import { describe, expect, it } from 'vitest'

import {
  checkReminderDays,
  contactProblem,
  districtNote,
  districtWaitingEmail,
  isReminderTime,
  notesWindow,
  paperState,
  schoolNote,
  REMINDER_DEFAULTS,
  reminderDays,
  reminderEmail,
  remindersDue,
  reminderWindow,
  type PaperState,
} from '@/lib/meeting-reminders'
import { DISTRICT_TIME_ZONE } from '@/lib/queue-age'

/**
 * WHO is reminded about an SIC agenda or minutes, and WHEN (Jason, 2026-12-16). The job that reads and
 * sends is `tests/integration/meeting-reminders.test.ts`.
 */
const words = (text: string) => ({
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text }] }],
  },
})

/** 7am in New York on a day of January 2027. */
const morning = (day: number) => new Date(Date.UTC(2027, 0, day, 12))
const MEETING = '2027-01-12T12:00:00.000Z'

const due = (day: number, agenda: PaperState, minutes: PaperState, days = REMINDER_DEFAULTS) =>
  remindersDue({ at: morning(day), date: MEETING, agenda, minutes, days }).map(
    (r) => `${r.paper} ${r.step}`,
  )

describe('remindersDue', () => {
  it.each([
    [4, []],
    [5, ['agenda first']],
    [6, []],
    [9, []],
    [10, ['agenda second']],
    [11, []],
    [12, []],
    [13, ['agenda late']],
    [14, ['minutes first']],
    [15, []],
    [16, ['minutes late']],
    [17, []],
  ])('January %i, with nothing sent for a meeting on the 12th: %j', (day, expected) => {
    expect(due(day, 'missing', 'missing')).toEqual(expected)
  })

  it('sent for approval stops the reminders, but not the district hearing at the deadline', () => {
    expect([5, 10, 14].flatMap((day) => due(day, 'sent', 'sent'))).toEqual([])
    expect(due(13, 'sent', 'missing')).toEqual(['agenda late'])
    expect(due(16, 'posted', 'sent')).toEqual(['minutes late'])
  })

  it('posted: nothing at all', () => {
    expect([5, 10, 13, 14, 16].flatMap((day) => due(day, 'posted', 'posted'))).toEqual([])
  })

  it('follows the days the district set, two papers on one day included', () => {
    const days = { ...REMINDER_DEFAULTS, agendaFirst: 10, agendaLate: 2, minutesFirst: 2 }
    expect(due(2, 'missing', 'missing', days)).toEqual(['agenda first'])
    expect(due(5, 'missing', 'missing', days)).toEqual([])
    expect(due(14, 'missing', 'missing', days)).toEqual(['agenda late', 'minutes first'])
  })

  it('counts days on the district’s calendar, across a clock change', () => {
    // Clocks go forward on March 14, 2027.
    const at = new Date('2027-03-09T12:00:00Z')
    const on = (date: string) =>
      remindersDue({
        at,
        date,
        agenda: 'missing',
        minutes: 'missing',
        days: REMINDER_DEFAULTS,
      }).length
    expect(on('2027-03-16T12:00:00.000Z')).toBe(1)
    expect(on('2027-03-17T12:00:00.000Z')).toBe(0)
  })

  it('a date that is not one is nobody’s reminder', () => {
    expect(
      remindersDue({
        at: morning(5),
        date: 'soon',
        agenda: 'missing',
        minutes: 'missing',
        days: REMINDER_DEFAULTS,
      }),
    ).toEqual([])
  })
})

describe('reminderWindow', () => {
  it('holds every meeting that could be due today', () => {
    const { from, to } = reminderWindow(morning(12), REMINDER_DEFAULTS)
    expect(from <= '2027-01-08T12:00:00.000Z').toBe(true)
    expect(to >= '2027-01-19T12:00:00.000Z').toBe(true)
  })
})

describe('isReminderTime', () => {
  it.each([
    ['7am in winter', '2027-01-05T12:00:00Z', true],
    ['7am in summer', '2027-07-06T11:00:00Z', true],
    ['7am on a Sunday: a deadline can fall on one', '2027-01-10T12:00:00Z', true],
    ['8am', '2027-01-05T13:00:00Z', false],
  ])('%s', (_name, at, expected) => {
    expect(isReminderTime(new Date(at), DISTRICT_TIME_ZONE)).toBe(expected)
  })
})

describe('paperState', () => {
  it.each([
    ['no record', null, null, 'missing'],
    ['live', { agenda: words('Budget') }, null, 'posted'],
    [
      'live, and cleared in a newer version not approved',
      { agenda: words('Budget') },
      {},
      'posted',
    ],
    ['sent', null, { agenda: words('Budget'), reviewState: 'submitted' }, 'sent'],
    ['approved for later', null, { agenda: words('Budget'), reviewState: 'scheduled' }, 'sent'],
    ['written, not sent', null, { agenda: words('Budget') }, 'missing'],
    ['sent back', null, { agenda: words('Budget'), reviewState: 'changes-requested' }, 'missing'],
    ['only the minutes sent', null, { minutes: words('x'), reviewState: 'submitted' }, 'missing'],
  ])('%s', (_name, live, latest, expected) => {
    expect(paperState('agenda', live, latest)).toBe(expected)
  })
})

describe('the district’s days', () => {
  it('are the defaults until it sets them, and never something unusable', () => {
    expect(reminderDays(null)).toEqual(REMINDER_DEFAULTS)
    expect(reminderDays({ agendaFirst: 14, minutesLate: null, agendaSecond: -3 })).toEqual({
      ...REMINDER_DEFAULTS,
      agendaFirst: 14,
    })
  })

  it.each([
    ['the defaults', {}, []],
    ['second before first', { agendaFirst: 3, agendaSecond: 5 }, ['agendaSecond']],
    ['both on one day', { agendaFirst: 2 }, ['agendaSecond']],
    ['late before its reminder', { minutesLate: 2 }, ['minutesLate']],
    ['part of a day', { agendaFirst: 7.5 }, ['agendaFirst']],
    ['too far', { minutesLate: 61 }, ['minutesLate']],
    ['none given', { agendaLate: null }, ['agendaLate']],
  ])('%s', (_name, set, expected) => {
    expect(checkReminderDays({ ...REMINDER_DEFAULTS, ...set }).map((e) => e.path)).toEqual(expected)
  })
})

describe('contactProblem', () => {
  it.each([
    ['nobody: every manager', {}, null],
    ['a name and an email', { name: 'Pat Reed', email: 'pat@example.org' }, null],
    ['a name alone', { name: 'Pat Reed' }, 'email'],
    ['an email alone', { email: 'pat@example.org' }, 'name'],
    ['not an email', { name: 'Pat Reed', email: 'pat' }, 'email'],
    ['two addresses', { name: 'Pat', email: 'a@example.org,b@example.org' }, 'email'],
  ])('%s', (_name, values, path) => {
    expect(contactProblem(values)?.path ?? null).toBe(path)
  })
})

describe('the emails', () => {
  const base = {
    paper: 'agenda' as const,
    meetingDate: MEETING,
    school: 'Oak & Elm',
    url: 'https://admin.example.org/admin/meetings',
  }

  it('reminds, names the meeting, and links someone with an account', () => {
    const email = reminderEmail({ ...base, step: 'first', hasAccount: true })
    expect(email.subject).toBe('Reminder: the SIC agenda for January 12, 2027')
    expect(email.text).toContain('Oak & Elm')
    expect(email.text).toContain(base.url)
    expect(email.html).toContain('Oak &amp; Elm')
  })

  it('never sends someone with no account to a sign-in page', () => {
    const email = reminderEmail({ ...base, step: 'second', hasAccount: false })
    expect(email.subject).toMatch(/^Second reminder: /)
    expect(email.text + email.html).not.toContain(base.url)
    expect(email.text).toContain('school’s website manager')
  })

  it('late says it was not posted, and nothing about the district', () => {
    const email = reminderEmail({ ...base, paper: 'minutes', step: 'late', hasAccount: true })
    expect(email.subject).toBe('Not posted: the SIC minutes for January 12, 2027')
    expect(email.text).toContain('have not been posted on the school’s website.')
    expect(email.text + email.html).not.toContain('been told')
  })

  it('a school’s name cannot add a header or markup', () => {
    const email = reminderEmail({
      ...base,
      school: 'Oak\r\nBcc: x <b>',
      step: 'first',
      hasAccount: true,
    })
    expect(email.text).not.toMatch(/^Bcc/m)
    expect(email.html).not.toContain('<b>')
  })

  it('the district gets one email for every school’s waiting on it, with the queue', () => {
    const email = districtWaitingEmail(
      [
        { school: 'Oak', paper: 'agenda', meetingDate: MEETING },
        { school: 'Elm', paper: 'minutes', meetingDate: MEETING },
      ],
      'https://admin.example.org/admin/approvals',
    )!
    expect(email.subject).toBe('Not posted: 2 SIC agendas or minutes waiting for your approval')
    expect(email.text).toContain('- Oak: agenda for January 12, 2027')
    expect(email.text).toContain('- Elm: minutes for January 12, 2027')
    expect(email.text).toContain('/admin/approvals')
    expect(districtWaitingEmail([], 'x')).toBeNull()
  })
})

describe('the notes on screen', () => {
  const on = (day: number, agenda: PaperState, minutes: PaperState) => ({
    at: morning(day),
    date: MEETING,
    agenda,
    minutes,
    days: REMINDER_DEFAULTS,
  })

  it.each([
    [4, 'missing', 'missing', null],
    [5, 'missing', 'missing', 'Agenda missing'],
    [12, 'missing', 'missing', 'Agenda missing'],
    [13, 'missing', 'missing', 'Agenda late'],
    [14, 'missing', 'missing', 'Agenda late, minutes missing'],
    [14, 'posted', 'missing', 'Minutes missing'],
    [16, 'missing', 'missing', 'Agenda and minutes late'],
    [30, 'posted', 'missing', 'Minutes late'],
    [30, 'sent', 'sent', null],
    [30, 'posted', 'posted', null],
  ] as const)('a school on January %i, agenda %s, minutes %s: %s', (day, a, m, expected) => {
    expect(schoolNote(on(day, a, m))).toBe(expected)
  })

  it.each([
    [12, 'missing', 'missing', null],
    [13, 'missing', 'missing', 'Agenda late'],
    [15, 'missing', 'missing', 'Agenda late'],
    [16, 'missing', 'missing', 'Agenda and minutes late'],
    [12, 'sent', 'missing', null],
    [16, 'sent', 'missing', 'Minutes late, agenda waiting for your approval'],
    [16, 'posted', 'sent', 'Minutes waiting for your approval'],
    [16, 'posted', 'posted', null],
  ] as const)('the district on January %i, agenda %s, minutes %s: %s', (day, a, m, expected) => {
    expect(districtNote(on(day, a, m))?.text ?? null).toBe(expected)
  })

  it('says which the district can act on itself', () => {
    expect(districtNote(on(16, 'posted', 'sent'))?.waiting).toBe(true)
    expect(districtNote(on(16, 'posted', 'missing'))?.waiting).toBe(false)
  })

  it('looks at this school year only, from July 1', () => {
    expect(notesWindow(morning(12), REMINDER_DEFAULTS).from).toBe('2026-07-01T00:00:00.000Z')
    expect(notesWindow(new Date('2027-07-02T12:00:00Z'), REMINDER_DEFAULTS).from).toBe(
      '2027-07-01T00:00:00.000Z',
    )
  })
})
