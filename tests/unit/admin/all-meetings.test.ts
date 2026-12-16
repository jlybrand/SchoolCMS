import { describe, expect, it } from 'vitest'

import { meetingOverview } from '@/admin/Meetings/all-meetings'
import { REMINDER_DEFAULTS } from '@/lib/meeting-reminders'

/** Every site's meetings on one screen (Jason, 2026-12-16) — PURE: what a row says. */
const words = (text: string) => ({
  root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] },
})
const row = (meeting: object, papers: { live?: unknown; latest?: unknown } = {}, day = 20) =>
  meetingOverview(
    { id: 5, tenant: 4, type: 'sic', date: '2027-01-12T12:00:00.000Z', ...meeting },
    {
      sites: new Map([['4', 'Oak Elementary']]),
      types: new Map([['2', 'Calendar committee']]),
      live: papers.live,
      latest: papers.latest,
      at: new Date(Date.UTC(2027, 0, day, 12)),
      days: REMINDER_DEFAULTS,
    },
  )

describe('meetingOverview', () => {
  it('names the site, the type and the day', () => {
    expect(row({})).toMatchObject({
      id: 5,
      site: 'Oak Elementary',
      type: 'SIC',
      day: 'January 12, 2027',
    })
    expect(row({ type: 'other', districtType: { id: 2 } }).type).toBe('Calendar committee')
    expect(row({ tenant: 9 }).site).toBe('Unknown site')
  })

  it('says where the agenda and minutes stand', () => {
    const agenda = words('Budget')
    expect(
      row(
        {},
        { live: { agenda }, latest: { agenda, minutes: words('Six'), reviewState: 'submitted' } },
      ),
    ).toMatchObject({ agenda: 'Added', minutes: 'Waiting for approval' })
    expect(row({}, {}, 5)).toMatchObject({ agenda: 'Not yet', minutes: 'Not yet' })
  })

  it('late only as the reminders have it: past the deadline, SIC, this school year', () => {
    expect(row({})).toMatchObject({ agenda: 'Late', minutes: 'Late' })
    expect(row({}, {}, 13)).toMatchObject({ agenda: 'Late', minutes: 'Not yet' })
    expect(row({ type: 'pta' })).toMatchObject({ agenda: 'Not yet', minutes: 'Not yet' })
    expect(row({ date: '2026-05-12T12:00:00.000Z' })).toMatchObject({
      agenda: 'Not yet',
      minutes: 'Not yet',
    })
  })
})
