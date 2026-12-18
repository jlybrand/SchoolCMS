import { describe, expect, it } from 'vitest'

import {
  REPORT_CARD_DEFAULTS,
  reportCardDate,
  reportCardDays,
  reportCardDue,
  reportCardEmail,
  reportCardLate,
  reportCardNote,
  reportCardStep,
  reportCardUpdated,
} from '@/lib/report-card-reminders'

/**
 * The State Report Card's due date and reminders (Jason, 2026-12-17): one date for every school, set by the
 * district; emails 7 and 2 days before if not updated; the day after, a late email to the school's managers and
 * the district person. PURE.
 */
const DUE = '2027-09-15T12:00:00.000Z'
/** 7am in New York, on a day of September 2027. */
const morning = (day: number) => new Date(Date.UTC(2027, 8, day, 11))
const days = REPORT_CARD_DEFAULTS

describe('reportCardDays', () => {
  it('the district’s, or 7 and 2', () => {
    expect(REPORT_CARD_DEFAULTS).toEqual({ first: 7, second: 2 })
    expect(reportCardDays({ first: 10, second: 3 })).toEqual({ first: 10, second: 3 })
    expect(reportCardDays({ first: 'x' })).toEqual(REPORT_CARD_DEFAULTS)
  })
})

describe('reportCardStep — which email, on which day', () => {
  it('7 and 2 days before, and the day after', () => {
    expect(reportCardStep({ at: morning(8), due: DUE, days })).toBe('first')
    expect(reportCardStep({ at: morning(13), due: DUE, days })).toBe('second')
    expect(reportCardStep({ at: morning(16), due: DUE, days })).toBe('late')
  })
  it('no other day, and nothing with no date', () => {
    for (const day of [7, 9, 14, 15, 17, 30])
      expect(reportCardStep({ at: morning(day), due: DUE, days }), String(day)).toBeNull()
    expect(reportCardStep({ at: morning(8), due: null, days })).toBeNull()
  })
})

describe('reportCardDate — a month and a day, every year (Jason, 2026-12-17)', () => {
  it('the stored month and day, or none', () => {
    expect(reportCardDate({ dueMonth: '9', dueDay: 15 })).toEqual({ month: 9, day: 15 })
    expect(reportCardDate({ dueMonth: null, dueDay: 15 })).toBeNull()
    expect(reportCardDate({ dueMonth: '9', dueDay: 40 })).toBeNull()
    expect(reportCardDate(undefined)).toBeNull()
  })
})

describe('reportCardDue — this year’s, or the nearest one', () => {
  const sept15 = { month: 9, day: 15 }
  it('this year, before and after the day', () => {
    expect(reportCardDue(morning(1), sept15)).toBe(DUE)
    expect(reportCardDue(morning(30), sept15)).toBe(DUE)
  })
  it('across the new year, whichever is nearer', () => {
    // Late December: next January's date is nearer than this January's.
    expect(reportCardDue(new Date(Date.UTC(2027, 11, 20, 11)), { month: 1, day: 10 })).toBe(
      '2028-01-10T12:00:00.000Z',
    )
    // March: last September's is past and the next is six months off.
    expect(reportCardDue(new Date(Date.UTC(2027, 2, 1, 11)), sept15)).toBe(
      '2026-09-15T12:00:00.000Z',
    )
  })
  it('February 29 is February 28 in a year without it', () => {
    expect(reportCardDue(new Date(Date.UTC(2027, 1, 1, 11)), { month: 2, day: 29 })).toBe(
      '2027-02-28T12:00:00.000Z',
    )
  })
  it('none without a date', () => {
    expect(reportCardDue(morning(1), null)).toBeNull()
  })
})

describe('reportCardUpdated — sent in the six months before the due date, or since', () => {
  it('sent for approval since then', () => {
    expect(
      reportCardUpdated({
        due: DUE,
        latest: { reviewState: 'submitted', updatedAt: '2027-09-01T12:00:00.000Z' },
        live: null,
      }),
    ).toBe(true)
  })
  it('approved since then', () => {
    expect(
      reportCardUpdated({
        due: DUE,
        latest: { reviewState: 'approved', updatedAt: '2027-09-02T12:00:00.000Z' },
        live: { updatedAt: '2027-09-02T12:00:00.000Z' },
      }),
    ).toBe(true)
  })
  it('not when it was last sent more than six months before (last year’s)', () => {
    expect(
      reportCardUpdated({
        due: DUE,
        latest: { reviewState: 'approved', updatedAt: '2027-02-01T12:00:00.000Z' },
        live: { updatedAt: '2027-02-01T12:00:00.000Z' },
      }),
    ).toBe(false)
  })
  it('sent late still counts', () => {
    expect(
      reportCardUpdated({
        due: DUE,
        latest: { reviewState: 'submitted', updatedAt: '2027-10-20T12:00:00.000Z' },
        live: null,
      }),
    ).toBe(true)
  })
  it('not when the district sent it back', () => {
    expect(
      reportCardUpdated({
        due: DUE,
        latest: { reviewState: 'changes-requested', updatedAt: '2027-09-03T12:00:00.000Z' },
        live: { updatedAt: '2027-09-02T12:00:00.000Z' },
      }),
    ).toBe(false)
  })
  it('not when only being edited', () => {
    expect(
      reportCardUpdated({
        due: DUE,
        latest: { reviewState: 'draft', updatedAt: '2027-09-03T12:00:00.000Z' },
        live: null,
      }),
    ).toBe(false)
  })
})

describe('reportCardEmail', () => {
  it('a reminder names the date and says what to do', () => {
    const email = reportCardEmail({
      step: 'first',
      due: DUE,
      school: 'Oak Elementary',
      url: 'https://x/admin',
    })
    expect(email.subject).toBe('Reminder: the State Report Card is due September 15, 2027')
    expect(email.text).toContain('Oak Elementary')
    expect(email.text).toContain('Send for approval')
    expect(email.text).toContain('https://x/admin')
  })
  it('late says so', () => {
    const email = reportCardEmail({
      step: 'late',
      due: DUE,
      school: 'Oak Elementary',
      url: 'https://x/admin',
    })
    expect(email.subject).toBe('Late: the State Report Card was due September 15, 2027')
  })
})

describe('on screen', () => {
  const base = { due: DUE, days, updated: false }
  it('the school is told from the first reminder on, and when it is late', () => {
    expect(reportCardNote({ ...base, at: morning(5) })).toBeNull()
    expect(reportCardNote({ ...base, at: morning(8) })).toBe(
      'Your State Report Card is due September 15, 2027. Update it and send it for approval.',
    )
    expect(reportCardNote({ ...base, at: morning(16) })).toBe(
      'Your State Report Card was due September 15, 2027. Update it and send it for approval.',
    )
    expect(reportCardNote({ ...base, at: morning(16), updated: true })).toBeNull()
  })
  it('the district sees it once it is late', () => {
    expect(reportCardLate({ ...base, at: morning(15) })).toBe(false)
    expect(reportCardLate({ ...base, at: morning(16) })).toBe(true)
    expect(reportCardLate({ ...base, at: morning(16), updated: true })).toBe(false)
  })
})
