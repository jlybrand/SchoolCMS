import { createLocalReq, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { findLateMeetings } from '@/admin/Dashboard/dashboard-data'
import { listMeetingNotes } from '@/admin/SchoolPlane/school-data'
import { runMeetingReminders } from '@/jobs/meeting-reminders'

import { getTestPayload, isDenied, SEED_PASSWORD, seed, type Fixtures } from '../helpers/payload'

/**
 * SIC MEETING REMINDERS (Jason, 2026-12-16), inside real Payload: who is really mailed, and that a
 * contact's name and email never leave their school. `payload.sendEmail` is spied, so nothing
 * leaves the machine. The days themselves are `tests/unit/lib/meeting-reminders.test.ts`.
 */
const MEETING = '2030-01-15T12:00:00.000Z'
/** 7am in New York on a day of January 2030. */
const morning = (day: number) => new Date(Date.UTC(2030, 0, day, 12))
const FIRST = morning(8)
const AGENDA_LATE = morning(16)

const words = (text: string) =>
  ({
    root: {
      type: 'root',
      children: [{ type: 'paragraph', children: [{ type: 'text', text }] }],
    },
  }) as never

let payload: Payload
let f: Fixtures
let secondAdmin: number

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
  secondAdmin = (
    await payload.create({
      collection: 'users',
      data: {
        email: 'second-admin@test.local',
        password: SEED_PASSWORD,
        name: 'Second admin',
        roles: ['district-admin'],
      },
      overrideAccess: true,
    })
  ).id
}, 120_000)

const formOn = (settings: number, meetings: boolean) =>
  payload.update({
    collection: 'settings',
    id: settings,
    data: { forms: { meetings } } as never,
    user: f.districtAdmin,
    overrideAccess: true,
  })

const clear = async () => {
  for (const collection of ['meeting-papers', 'meetings', 'meeting-contacts'] as const)
    await payload.delete({ collection, where: { id: { exists: true } }, overrideAccess: true })
  await payload.updateGlobal({
    slug: 'meeting-reminders',
    data: { agendaFirst: 7, districtPerson: null },
    overrideAccess: true,
  })
}

beforeEach(async () => {
  await clear()
  await formOn(f.settingsA, true)
  await formOn(f.settingsB, true)
})
afterEach(() => {
  vi.restoreAllMocks()
})
afterAll(clear)

const addMeeting = async (tenant: number, extra: object = {}) =>
  (
    await payload.create({
      collection: 'meetings',
      data: { tenant, type: 'sic', date: MEETING, ...extra } as never,
      overrideAccess: true,
    })
  ).id

const setContact = (tenant: number, data: object, user = f.managerA) =>
  payload.create({
    collection: 'meeting-contacts',
    data: { tenant, ...data } as never,
    user,
    overrideAccess: false,
  })

/** Every email a run sends, as `address: subject`, with anyone copied after `cc`. */
const run = async (at: Date) => {
  const send = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
  await runMeetingReminders(await createLocalReq({}, payload), at)
  const sent = send.mock.calls
    .map(
      ([m]) =>
        `${String(m.to)}${m.cc ? ` cc ${[m.cc].flat().map(String).sort().join(',')}` : ''}: ${String(m.subject)}`,
    )
    .sort()
  send.mockRestore()
  return sent
}

const REMINDER = 'Reminder: the SIC agenda for January 15, 2030'
const NOT_POSTED = 'Not posted: the SIC agenda for January 15, 2030'
const WAITING = 'Not posted: 1 SIC agenda or minutes waiting for your approval'

describe('who is emailed', () => {
  it('with no contact chosen, the school’s own managers', async () => {
    await addMeeting(f.tenantA)
    expect(await run(FIRST)).toEqual([`${f.managerA.email}: ${REMINDER}`])
    expect(await run(morning(9))).toEqual([])
    expect(await run(new Date(FIRST.getTime() + 3_600_000))).toEqual([])
  })

  it('the contact the school named, instead', async () => {
    await addMeeting(f.tenantA)
    await setContact(f.tenantA, { name: 'Pat Reed', email: 'pat@example.org' })
    expect(await run(FIRST)).toEqual([`pat@example.org: ${REMINDER}`])
  })

  it('late: one email to the contact, the district person copied', async () => {
    await addMeeting(f.tenantA)
    await payload.updateGlobal({
      slug: 'meeting-reminders',
      data: { districtPerson: secondAdmin },
      user: f.districtAdmin,
      overrideAccess: false,
    })
    expect(await run(AGENDA_LATE)).toEqual([
      `${f.managerA.email} cc second-admin@test.local: ${NOT_POSTED}`,
    ])
  })

  it('late with nobody chosen: every district admin who gets alerts', async () => {
    await addMeeting(f.tenantA)
    expect(await run(AGENDA_LATE)).toEqual([
      `${f.managerA.email} cc district-admin@test.local,second-admin@test.local: ${NOT_POSTED}`,
    ])
  })

  it('late, and the copied message is refused: each person gets their own', async () => {
    await addMeeting(f.tenantA)
    const send = vi.spyOn(payload, 'sendEmail').mockImplementation(async (m) => {
      if (m.cc) throw new Error('one bad address')
    })
    await runMeetingReminders(await createLocalReq({}, payload), AGENDA_LATE)
    expect(send.mock.calls.filter(([m]) => !m.cc).map(([m]) => m.to)).toEqual(
      expect.arrayContaining([
        f.managerA.email,
        'district-admin@test.local',
        'second-admin@test.local',
      ]),
    )
  })

  it('late at a school with nobody to email: the district still hears', async () => {
    await addMeeting(f.tenantA)
    const managers = { tenants: [{ tenant: f.tenantB }] }
    await payload.update({
      collection: 'users',
      id: f.managerA.id,
      data: managers,
      overrideAccess: true,
    })
    const sent = await run(AGENDA_LATE)
    await payload.update({
      collection: 'users',
      id: f.managerA.id,
      data: { tenants: [{ tenant: f.tenantA }] },
      overrideAccess: true,
    })
    expect(sent).toEqual([
      `district-admin@test.local: ${NOT_POSTED}`,
      `second-admin@test.local: ${NOT_POSTED}`,
    ])
  })

  it('sent for approval: the school hears nothing more, the district does at the deadline', async () => {
    const meeting = await addMeeting(f.tenantA)
    await payload.create({
      collection: 'meeting-papers',
      data: {
        tenant: f.tenantA,
        meeting,
        agenda: words('Budget'),
        reviewState: 'submitted',
      } as never,
      draft: true,
      user: f.managerA,
      overrideAccess: false,
    })
    expect(await run(FIRST)).toEqual([])
    const sent = await run(AGENDA_LATE)
    expect(sent).toHaveLength(2)
    expect(sent.every((s) => s.endsWith(WAITING))).toBe(true)
  })

  it('posted: nobody', async () => {
    const meeting = await addMeeting(f.tenantA)
    await payload.create({
      collection: 'meeting-papers',
      data: {
        tenant: f.tenantA,
        meeting,
        agenda: words('Budget'),
        _status: 'published',
      } as never,
      user: f.districtAdmin,
      overrideAccess: false,
    })
    expect(await run(FIRST)).toEqual([])
    expect(await run(AGENDA_LATE)).toEqual([])
  })

  it('not for a PTA meeting, nor a school without the Meetings form', async () => {
    await addMeeting(f.tenantA, { type: 'pta' })
    await addMeeting(f.tenantB)
    await formOn(f.settingsB, false)
    expect(await run(FIRST)).toEqual([])
    expect(await run(AGENDA_LATE)).toEqual([])
  })

  it('follows the district’s days, and a date that moves', async () => {
    const id = await addMeeting(f.tenantA)
    await payload.updateGlobal({
      slug: 'meeting-reminders',
      data: { agendaFirst: 10 },
      user: f.districtAdmin,
      overrideAccess: false,
    })
    expect(await run(FIRST)).toEqual([])
    expect(await run(morning(5))).toHaveLength(1)
    await payload.update({
      collection: 'meetings',
      id,
      data: { date: '2030-01-18T12:00:00.000Z' },
      overrideAccess: true,
    })
    expect(await run(morning(5))).toEqual([])
    expect(await run(FIRST)).toHaveLength(1)
  })

  it('one address failing does not stop the next', async () => {
    await addMeeting(f.tenantA)
    await addMeeting(f.tenantB)
    const send = vi.spyOn(payload, 'sendEmail').mockRejectedValue(new Error('no'))
    await runMeetingReminders(await createLocalReq({}, payload), FIRST)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('runs as a task on Payload’s jobs queue, by the hour it was scheduled for', async () => {
    await addMeeting(f.tenantA, { date: '2026-01-13T12:00:00.000Z' })
    const send = vi.spyOn(payload, 'sendEmail').mockResolvedValue(undefined)
    await payload.jobs.queue({
      task: 'meetingReminders',
      input: {},
      waitUntil: new Date('2026-01-06T12:00:00Z'),
    })
    await payload.jobs.run({ queue: 'default' })
    expect(send.mock.calls.map(([m]) => m.subject)).toContain(
      'Reminder: the SIC agenda for January 13, 2026',
    )
  })
})

describe('the notes on both home screens (Jason, 2026-12-16)', () => {
  const notes = async (user: unknown, at: Date) =>
    (await listMeetingNotes(await createLocalReq({ user: user as never }, payload), at)).map(
      ({ day, text }) => `${day}: ${text}`,
    )

  it('a school sees its own only; the district sees every school’s, once late', async () => {
    await addMeeting(f.tenantA)
    await addMeeting(f.tenantB)
    expect(await notes(f.managerA, FIRST)).toEqual(['January 15, 2030: Agenda missing'])
    expect(await findLateMeetings(payload, f.districtAdmin, FIRST)).toEqual([])
    expect(await notes(f.managerA, AGENDA_LATE)).toEqual(['January 15, 2030: Agenda late'])
    const late = await findLateMeetings(payload, f.districtAdmin, AGENDA_LATE)
    expect(late.map((row) => `${row.school}: ${row.text}`).sort()).toEqual([
      'School A: Agenda late',
      'School B: Agenda late',
    ])
  })

  it('nobody else sees one, and the district’s read refuses a school', async () => {
    await addMeeting(f.tenantA)
    for (const user of [undefined, f.managerB, f.noTenantManager])
      expect(await notes(user, AGENDA_LATE).catch(() => [])).toEqual([])
    expect(await isDenied(() => findLateMeetings(payload, f.managerA, AGENDA_LATE))).toBe(true)
  })

  it('goes once it is sent, and waits on the district’s instead', async () => {
    const meeting = await addMeeting(f.tenantA)
    await payload.create({
      collection: 'meeting-papers',
      data: {
        tenant: f.tenantA,
        meeting,
        agenda: words('Budget'),
        reviewState: 'submitted',
      } as never,
      draft: true,
      user: f.managerA,
      overrideAccess: false,
    })
    expect(await notes(f.managerA, AGENDA_LATE)).toEqual([])
    expect(await findLateMeetings(payload, f.districtAdmin, AGENDA_LATE)).toMatchObject([
      { text: 'Agenda waiting for your approval', waiting: true },
    ])
  })
})

describe('meeting-contacts: a school’s own, and never public', () => {
  const pat = { name: 'Pat Reed', email: 'pat@example.org' }

  it('a school adds, changes and removes its own, with no approval', async () => {
    const { id } = await setContact(f.tenantA, pat)
    const changed = await payload.update({
      collection: 'meeting-contacts',
      id,
      data: { manager: f.managerA.id } as never,
      user: f.managerA,
      overrideAccess: false,
      depth: 0,
    })
    expect(changed).toMatchObject({ manager: f.managerA.id, name: null, email: null })
    await payload.delete({
      collection: 'meeting-contacts',
      id,
      user: f.managerA,
      overrideAccess: false,
    })
  })

  it('nobody else reads it: signed out, another school, the sync, a manager with no school', async () => {
    const { id } = await setContact(f.tenantA, pat)
    for (const user of [undefined, f.managerB, f.systemSync, f.noTenantManager]) {
      const seen = await payload
        .find({ collection: 'meeting-contacts', user: user as never, overrideAccess: false })
        .then(
          ({ docs }) => docs.length,
          () => 0,
        )
      expect(seen).toBe(0)
      expect(
        await isDenied(() =>
          payload.findByID({
            collection: 'meeting-contacts',
            id,
            user: user as never,
            overrideAccess: false,
          }),
        ),
      ).toBe(true)
    }
  })

  it('nor changes, removes or gives one away; and not a second for a school', async () => {
    const { id } = await setContact(f.tenantA, pat)
    const b = await setContact(f.tenantB, pat, f.managerB)
    const attempts = [
      () => setContact(f.tenantB, pat),
      () => setContact(f.tenantA, pat),
      () =>
        payload.update({
          collection: 'meeting-contacts',
          id: b.id,
          data: { email: 'x@example.org' },
          user: f.managerA,
          overrideAccess: false,
        }),
      () =>
        payload.delete({
          collection: 'meeting-contacts',
          id: b.id,
          user: f.managerA,
          overrideAccess: false,
        }),
    ]
    for (const attempt of attempts) expect(await isDenied(attempt)).toBe(true)
    await payload
      .update({
        collection: 'meeting-contacts',
        id,
        data: { tenant: f.tenantB } as never,
        user: f.managerA,
        overrideAccess: false,
      })
      .catch(() => null)
    const read = (contact: number) =>
      payload.findByID({
        collection: 'meeting-contacts',
        id: contact,
        depth: 0,
        overrideAccess: true,
      })
    expect((await read(id)).tenant).toBe(f.tenantA)
    expect(await read(b.id)).toMatchObject({ tenant: f.tenantB, email: 'pat@example.org' })
  })

  it('a manager of another school, or a district admin, is not one of its managers', async () => {
    for (const manager of [f.managerB.id, f.districtAdmin.id, 999_999])
      expect(await isDenied(() => setContact(f.tenantA, { manager }))).toBe(true)
    expect(await isDenied(() => setContact(f.tenantA, { name: 'Pat Reed' }))).toBe(true)
  })
})

describe('the district’s setting', () => {
  it('is the district’s alone to read and change', async () => {
    for (const user of [undefined, f.managerA, f.systemSync]) {
      const as = { slug: 'meeting-reminders', user: user as never, overrideAccess: false } as const
      expect(await isDenied(() => payload.findGlobal(as))).toBe(true)
      expect(await isDenied(() => payload.updateGlobal({ ...as, data: { agendaFirst: 9 } }))).toBe(
        true,
      )
    }
  })

  it('refuses days that make no sense, and a district person who is not one', async () => {
    for (const data of [{ agendaSecond: 9 }, { minutesLate: 2 }, { districtPerson: f.managerA.id }])
      expect(
        await isDenied(() =>
          payload.updateGlobal({
            slug: 'meeting-reminders',
            data: data as never,
            user: f.districtAdmin,
            overrideAccess: false,
          }),
        ),
      ).toBe(true)
  })
})
