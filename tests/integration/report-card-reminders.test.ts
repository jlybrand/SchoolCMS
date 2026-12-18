import { createLocalReq, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { lateReportCards, reportCardNoteFor } from '@/admin/ReportCards/report-card-standing'
import { runReportCardReminders } from '@/jobs/report-card-reminders'
import { meetingDay } from '@/lib/meetings'
import { isReminderTime } from '@/lib/meeting-reminders'
import { DAY, DISTRICT_TIME_ZONE } from '@/lib/queue-age'

import { getTestPayload, isDenied, SEED_PASSWORD, seed, type Fixtures } from '../helpers/payload'

/**
 * STATE REPORT CARD REMINDERS (Jason, 2026-12-17), inside real Payload: who is emailed on which day, that a school
 * which has sent its report card since the date was set is left alone, and the notes on screen. `sendEmail` is
 * spied, so nothing leaves the machine. The days and words are `tests/unit/lib/report-card-reminders.test.ts`.
 */
/**
 * A due date a month from today: a report card the tests save carries today's date, which must fall in the six
 * months before it.
 */
const DUE_AT = new Date(Date.now() + 30 * DAY)
DUE_AT.setUTCHours(12, 0, 0, 0)
const DUE_MONTH = String(DUE_AT.getUTCMonth() + 1)
const DUE_DAY = DUE_AT.getUTCDate()
const DUE_WORDS = meetingDay(DUE_AT.toISOString()) ?? ''
/** The district's 7am, `n` days before the due date; negative after it. 11:00 or 12:00 UTC, by the season. */
const before = (n: number) => {
  const day = DUE_AT.getTime() - n * DAY
  return [new Date(day - 3_600_000), new Date(day)].find((at) =>
    isReminderTime(at, DISTRICT_TIME_ZONE),
  ) as Date
}

let payload: Payload
let f: Fixtures
let person: { id: number; email: string }

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
  // A district admin to copy, as the meeting reminders' tests have.
  const found = await payload.find({
    collection: 'users',
    where: { email: { equals: 'report-card-person@test.local' } },
    overrideAccess: true,
  })
  person = (found.docs[0] ??
    (await payload.create({
      collection: 'users',
      data: {
        email: 'report-card-person@test.local',
        password: SEED_PASSWORD,
        name: 'Report card person',
        roles: ['district-admin'],
      },
      overrideAccess: true,
    }))) as unknown as { id: number; email: string }
}, 120_000)

const formOn = (settings: number, reportCard: boolean) =>
  payload.update({
    collection: 'settings',
    id: settings,
    data: { forms: { reportCard } } as never,
    overrideAccess: true,
  })

const setRules = (data: object) =>
  payload.updateGlobal({
    slug: 'report-card-reminders',
    data: {
      dueMonth: DUE_MONTH,
      dueDay: DUE_DAY,
      first: 7,
      second: 2,
      districtPerson: null,
      ...data,
    } as never,
    // As on the screen: the person picker checks its choice with the saver's access.
    user: f.districtAdmin,
    overrideAccess: false,
  })

const clear = async () => {
  await payload.delete({
    collection: 'report-cards',
    where: { id: { exists: true } },
    overrideAccess: true,
  })
  // No date and no district person: one left by an earlier run may no longer exist.
  await payload.updateGlobal({
    slug: 'report-card-reminders',
    data: { dueMonth: null, dueDay: null, districtPerson: null } as never,
    overrideAccess: true,
  })
}

beforeEach(async () => {
  await clear()
  await formOn(f.settingsA, true)
  await formOn(f.settingsB, false)
  await setRules({})
})
afterEach(() => {
  vi.restoreAllMocks()
})
afterAll(clear)

/** Every email a run sends, as `address: subject`, with anyone copied after `cc`. */
const run = async (at: Date) => {
  const send = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
  await runReportCardReminders(await createLocalReq({}, payload), at)
  const sent = send.mock.calls
    .map(
      ([m]) =>
        `${[m.to].flat().map(String).sort().join(',')}${m.cc && [m.cc].flat().length > 0 ? ` cc ${[m.cc].flat().map(String).sort().join(',')}` : ''}: ${String(m.subject)}`,
    )
    .sort()
  send.mockRestore()
  return sent
}

const REMINDER = `Reminder: the State Report Card is due ${DUE_WORDS}`
const SECOND = `Second reminder: the State Report Card is due ${DUE_WORDS}`
const LATE = `Late: the State Report Card was due ${DUE_WORDS}`

describe('who is emailed, and when', () => {
  it('7 and 2 days before, the school’s managers — only where the form is on', async () => {
    expect(await run(before(7))).toEqual([`${f.managerA.email}: ${REMINDER}`])
    expect(await run(before(2))).toEqual([`${f.managerA.email}: ${SECOND}`])
    expect(await run(before(6))).toEqual([])
    // Not at another hour of the right day.
    expect(await run(new Date(before(7).getTime() + 3_600_000))).toEqual([])
  })

  it('late, the day after: the managers, the district person copied', async () => {
    await setRules({ districtPerson: person.id })
    expect(await run(before(-1))).toEqual([`${f.managerA.email} cc ${person.email}: ${LATE}`])
  })

  it('late with no district person: the managers alone', async () => {
    expect(await run(before(-1))).toEqual([`${f.managerA.email}: ${LATE}`])
  })

  it('a school that sent its report card since the date was set is left alone', async () => {
    await payload.create({
      collection: 'report-cards',
      data: {
        tenant: f.tenantA,
        url: 'https://screportcards.com/overview/?q=example',
        reviewState: 'submitted',
      } as never,
      draft: true,
      // Sent by the school's manager, as on the screen.
      user: f.managerA,
      overrideAccess: false,
    })
    expect(await run(before(7))).toEqual([])
    expect(await run(before(-1))).toEqual([])
  })

  it('with no due date, nothing', async () => {
    await setRules({ dueMonth: null, dueDay: null })
    expect(await run(before(7))).toEqual([])
  })
})

describe('on screen', () => {
  it('the school is told; the district sees it once late', async () => {
    expect(await reportCardNoteFor(payload, String(f.tenantA), before(10))).toBeNull()
    expect(await reportCardNoteFor(payload, String(f.tenantA), before(6))).toBe(
      `Your State Report Card is due ${DUE_WORDS}. Update it and send it for approval.`,
    )
    expect(await lateReportCards(payload, before(0))).toMatchObject({ schools: [] })
    const late = await lateReportCards(payload, before(-1))
    expect(late.schools).toHaveLength(1)
  })
})

describe('the settings', () => {
  it('a school manager may neither read nor change them', async () => {
    expect(
      await isDenied(() =>
        payload.findGlobal({
          slug: 'report-card-reminders',
          user: f.managerA,
          overrideAccess: false,
        }),
      ),
    ).toBe(true)
    expect(
      await isDenied(() =>
        payload.updateGlobal({
          slug: 'report-card-reminders',
          data: { dueDay: 1 } as never,
          user: f.managerA,
          overrideAccess: false,
        }),
      ),
    ).toBe(true)
  })

  it('a day the month does not have is refused', async () => {
    expect(await isDenied(() => setRules({ dueMonth: '2', dueDay: 30 }))).toBe(true)
    await setRules({ dueMonth: '2', dueDay: 29 })
  })
})
