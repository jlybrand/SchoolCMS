import type { Payload, PayloadRequest } from 'payload'

import { thumbnailSrc } from '@/admin/Announcements/announcements'
import { contributorPages, contributorSite } from '@/access/contributor'
import { isContributor, isDistrictAdmin, relationshipIdOf, tenantIdsFor } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { sicMeetings } from '@/collections/sic-papers'
import { feedNote } from '@/lib/feed-source'
import {
  SCHOOL_FORMS,
  formsTurnedOn,
  schoolFormTitle,
  type SchoolFormCollection,
  type SchoolFormKey,
} from '@/lib/school-forms'

import type { FolderOption } from './upload-file'
import { notesWindow, reminderDays, schoolNote } from '@/lib/meeting-reminders'
import {
  hasPapers,
  meetingDay,
  meetingRow,
  SCHOOL_MEETING_TYPES,
  type MeetingRow,
} from '@/lib/meetings'

/**
 * Server-side reads for the school plane's views.
 *
 * Every read runs AS THE USER (`overrideAccess: false`, `req` carrying them), so the tenant
 * isolation the access functions enforce is the isolation these lists get — a school manager's
 * landing view cannot show another school's pages because the query that builds it cannot
 * return them. Nothing here filters by tenant itself; that would be a second, weaker copy of
 * the rule.
 *
 * `draft: true` so a title being edited shows as the user last typed it.
 */

export type SchoolPageRow = {
  id: number | string
  collection: 'pages' | 'posts' | 'events' | SchoolFormCollection
  title: string
  reviewState: string | null
  updatedAt: string
  /** A linked page (Jason, 2026-10-29) — "Update a page" marks it. */
  linked: boolean
}

const toRow = (
  doc: Record<string, unknown>,
  collection: SchoolPageRow['collection'] = 'pages',
): SchoolPageRow => ({
  id: doc.id as number | string,
  collection,
  title:
    typeof doc.title === 'string' && doc.title !== ''
      ? doc.title
      : (schoolFormTitle(collection) ??
        (collection === 'posts'
          ? 'Untitled post'
          : collection === 'events'
            ? 'Untitled event'
            : 'Untitled page')),
  reviewState: typeof doc.reviewState === 'string' ? doc.reviewState : null,
  updatedAt: typeof doc.updatedAt === 'string' ? doc.updatedAt : '',
  linked: doc.linkMode === 'redirect' || doc.linkMode === 'reuse',
})

/** Every page the user may edit, by title. A contributor reads more than they edit: theirs only. */
export const listSchoolPages = async (req: PayloadRequest): Promise<SchoolPageRow[]> => {
  const user = req.user as AuthUser | null
  const theirs = isContributor(user) ? ((await contributorPages(req, user))?.ids ?? []) : null
  if (theirs?.length === 0) return []
  const result = await req.payload.find({
    collection: 'pages',
    req,
    user: req.user,
    overrideAccess: false,
    draft: true,
    depth: 0,
    limit: 200,
    sort: 'title',
    ...(theirs === null ? {} : { where: { id: { in: theirs } } }),
    select: { title: true, reviewState: true, updatedAt: true, linkMode: true },
  })
  return result.docs.map((doc) => toRow(doc as unknown as Record<string, unknown>))
}

/**
 * The user's own pending submissions — pages and announcements, sent or sent back. Not events:
 * they skip approval (Jason, 2026-11-11), so one is never pending — most
 * recently changed first.
 *
 * "Your recent submissions" in `04` §2.2 also lists *Published*. An approve clears the
 * submitter along with the rest of the review state (`review-state.ts`); the audit trail now
 * holds who sent what, and reading it here is still to come. Until then this lists what is
 * still waiting.
 */
export const listMySubmissions = async (
  req: PayloadRequest,
  /** Where to look: only where the user may read, since a refused read throws. */
  collections: readonly ('pages' | 'posts' | SchoolFormCollection)[] = [
    'pages',
    'posts',
    // The school task forms' records (Jason, 2026-12-11).
    ...SCHOOL_FORMS.map(({ collection }) => collection),
  ],
): Promise<SchoolPageRow[]> => {
  if (!req.user) return []
  const mine = async (collection: 'pages' | 'posts' | SchoolFormCollection) => {
    const result = await req.payload.find({
      collection,
      req,
      user: req.user,
      overrideAccess: false,
      draft: true,
      depth: 0,
      limit: 20,
      sort: '-updatedAt',
      where: {
        and: [
          { submittedBy: { equals: req.user!.id } },
          // And one approved for later (Jason, 2026-11-04).
          { reviewState: { in: ['submitted', 'changes-requested', 'scheduled'] } },
        ],
      },
      select: (schoolFormTitle(collection) !== null
        ? { reviewState: true, updatedAt: true }
        : collection === 'meeting-papers'
          ? // Its title is worked out from its meeting's day, so the meeting comes too.
            { title: true, meeting: true, reviewState: true, updatedAt: true }
          : { title: true, reviewState: true, updatedAt: true }) as never,
    })
    return result.docs.map((doc) => toRow(doc as unknown as Record<string, unknown>, collection))
  }
  const rows: SchoolPageRow[] = []
  for (const collection of collections) rows.push(...(await mine(collection)))
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 20)
}

export type SchoolOption = { id: number | string; name: string }

/**
 * The schools a user is assigned to — or a contributor's one site — with their names — for the new-page form, and for the
 * school name the menu and account page show in place of a tenant picker. Takes `payload` and
 * the user rather than `req`, because admin slot components are handed those, not a request.
 */
export const schoolsOf = async (
  payload: Payload,
  user: AuthUser | null | undefined,
): Promise<SchoolOption[]> => {
  const site = contributorSite(user)
  const ids = site === null ? tenantIdsFor(user) : [site]
  if (ids.length === 0) return []
  const result = await payload.find({
    collection: 'tenants',
    overrideAccess: true,
    depth: 0,
    limit: ids.length,
    sort: 'name',
    where: { id: { in: ids } },
    select: { name: true },
  })
  return result.docs.map((doc) => ({
    id: doc.id,
    name: typeof doc.name === 'string' ? doc.name : String(doc.id),
  }))
}

/** The schools the user is assigned to, with their names, for the new-page form. */
export const listMySchools = (req: PayloadRequest): Promise<SchoolOption[]> =>
  schoolsOf(req.payload, req.user as AuthUser | null)

export type CalendarOption = { id: number | string; tenant: number | string; label: string }

/**
 * The calendars the user may add events to — their schools' — read AS THE USER, so the list is
 * what access allows and nothing more (Jason, 2026-11-11). Labelled "Site · Calendar" when the
 * user has several schools, so two schools' calendars of the same name are told apart.
 *
 * An IMPORTED calendar (iCal or Google, `source: 'feed'`) is not a choice (Jason, 2026-11-18): its
 * events come from its address, and the event hook refuses one added by hand anyway. The form
 * shows it instead, saying so (`listImportedCalendars`).
 */
export const listMyCalendars = async (req: PayloadRequest): Promise<CalendarOption[]> => {
  if (!req.user) return []
  const { docs } = await req.payload.find({
    collection: 'calendars',
    req,
    user: req.user,
    overrideAccess: false,
    depth: 0,
    pagination: false,
    sort: 'label',
    where: { source: { not_equals: 'feed' } },
    select: { label: true, name: true, tenant: true },
  })
  const schools = new Set(
    docs.map((d) => relationshipIdOf((d as { tenant?: unknown }).tenant as never)),
  )
  return docs.flatMap((doc) => {
    const tenant = relationshipIdOf((doc as { tenant?: unknown }).tenant as never)
    if (tenant === null) return []
    const name = typeof doc.name === 'string' && doc.name !== '' ? doc.name : String(doc.id)
    const label =
      schools.size > 1 && typeof doc.label === 'string' && doc.label !== '' ? doc.label : name
    return [{ id: doc.id, tenant: Number.isNaN(Number(tenant)) ? tenant : Number(tenant), label }]
  })
}

export type ImportedCalendar = { id: number | string; label: string; note: string }

/**
 * The user's schools' IMPORTED calendars (Jason, 2026-11-18), read as the user: shown beside the
 * new-event form's choices with "This calendar is a feed from …" (`feedNote` — the host, never
 * the address), rather than silently missing.
 */
export const listImportedCalendars = async (req: PayloadRequest): Promise<ImportedCalendar[]> => {
  if (!req.user) return []
  const { docs } = await req.payload.find({
    collection: 'calendars',
    req,
    user: req.user,
    overrideAccess: false,
    depth: 0,
    pagination: false,
    sort: 'label',
    where: { source: { equals: 'feed' } },
    select: { name: true, feedUrl: true },
  })
  return docs.map((doc) => ({
    id: doc.id,
    label: typeof doc.name === 'string' && doc.name !== '' ? doc.name : String(doc.id),
    note: feedNote((doc as { feedUrl?: unknown }).feedUrl),
  }))
}

/**
 * The folders the user may upload into — their schools' — read AS THE USER, so the list is what
 * access allows (Jason, 2026-11-13). Each labelled with its path ("Forms › Enrollment").
 */
export const listMyFolders = async (req: PayloadRequest): Promise<FolderOption[]> => {
  if (!req.user) return []
  const { docs } = await req.payload.find({
    collection: 'resource-folders',
    req,
    user: req.user,
    overrideAccess: false,
    depth: 0,
    pagination: false,
    sort: 'label',
    select: { label: true, name: true, tenant: true },
  })
  return docs.flatMap((doc) => {
    const tenant = relationshipIdOf((doc as { tenant?: unknown }).tenant as never)
    if (tenant === null) return []
    const label =
      typeof doc.label === 'string' && doc.label !== ''
        ? doc.label
        : typeof doc.name === 'string'
          ? doc.name
          : String(doc.id)
    return [{ id: doc.id, tenant: Number.isNaN(Number(tenant)) ? tenant : Number(tenant), label }]
  })
}

/** A file of the user's schools, as "Replace a file" shows it (Jason, 2026-11-16). */
export type MyFile = {
  id: number | string
  title: string
  kind: 'image' | 'document'
  mimeType: string
  filesize: number | null
  url: string | null
  /** The smallest size, for an image's preview. */
  thumbnail: string | null
  alt: string
  isDecorative: boolean
  folder: string | null
}

export const toMyFile = (
  doc: Record<string, unknown>,
  folders: ReadonlyMap<string, string>,
): MyFile | null => {
  const kind = doc.kind === 'image' || doc.kind === 'document' ? doc.kind : null
  if (kind === null) return null
  const folder = relationshipIdOf(doc.folder as never)
  const sizes = (doc.sizes ?? {}) as { thumbnail?: { url?: unknown } }
  return {
    id: doc.id as number | string,
    title:
      typeof doc.title === 'string' && doc.title !== '' ? doc.title : String(doc.filename ?? ''),
    kind,
    mimeType: String(doc.mimeType ?? ''),
    filesize: typeof doc.filesize === 'number' ? doc.filesize : null,
    url: typeof doc.url === 'string' ? doc.url : null,
    // An SVG has no smaller copies (Jason, 2026-12-17): the file itself, which scales.
    thumbnail: thumbnailSrc({ kind, url: doc.url, sizes }),
    alt: typeof doc.alt === 'string' ? doc.alt : '',
    isDecorative: doc.isDecorative === true,
    folder: folder === null ? null : (folders.get(folder) ?? null),
  }
}

/**
 * The files of the user's schools, by title — read AS THE USER, so a school sees its own and
 * nothing else (`src/access/resources.ts`). For "Replace a file".
 */
export const listMyFiles = async (req: PayloadRequest): Promise<MyFile[]> => {
  if (!req.user) return []
  const [{ docs }, folders] = await Promise.all([
    req.payload.find({
      collection: 'resources',
      req,
      user: req.user,
      overrideAccess: false,
      depth: 0,
      pagination: false,
      sort: 'title',
    }),
    listMyFolders(req),
  ])
  const labels = new Map(folders.map((f) => [String(f.id), f.label]))
  return docs
    .map((doc) => toMyFile(doc as unknown as Record<string, unknown>, labels))
    .filter((f): f is MyFile => f !== null)
}

/** One file of the user's schools, or null — another school's is null too, as unknown. */
export const getMyFile = async (req: PayloadRequest, id: string): Promise<MyFile | null> => {
  if (!req.user || !/^\d+$/.test(id)) return null
  const doc = await req.payload.findByID({
    collection: 'resources',
    id,
    req,
    user: req.user,
    overrideAccess: false,
    depth: 0,
    disableErrors: true,
  })
  if (!doc) return null
  const folders = await listMyFolders(req)
  return toMyFile(
    doc as unknown as Record<string, unknown>,
    new Map(folders.map((f) => [String(f.id), f.label])),
  )
}

/**
 * The school forms a school's site has on (Jason, 2026-12-10/11) — from its Site settings, read as
 * the platform: the settings are district-only, and this only says which tasks to offer.
 */
export const formsOfSchool = async (
  payload: Payload,
  school: number | string | null | undefined,
): Promise<ReadonlySet<SchoolFormKey>> => {
  if (school === null || school === undefined) return new Set()
  const { docs } = await payload.find({
    collection: 'settings',
    where: { tenant: { equals: school } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    select: { forms: true },
  })
  return formsTurnedOn(docs[0])
}

export type MeetingTypeChoice = {
  /** `sic`, `pta`, or a district type's id — what the new-meeting form sends back. */
  value: string
  label: string
}

/** The types a site's meetings may be (Jason, 2026-12-15): SIC and PTA, or the district's own list. */
export const meetingTypesOf = async (
  req: PayloadRequest,
  district: boolean,
): Promise<MeetingTypeChoice[]> => {
  if (!district) return SCHOOL_MEETING_TYPES.map(({ value, label }) => ({ value, label }))
  const { docs } = await req.payload.find({
    collection: 'meeting-types',
    sort: 'name',
    pagination: false,
    depth: 0,
    req,
    user: req.user,
    overrideAccess: false,
  })
  return docs.map((doc) => ({ value: String(doc.id), label: doc.name }))
}

/**
 * A site's meetings in calendar order, each with where its agenda and minutes stand (Jason, 2026-12-15) —
 * as the user, so a manager's are only their own; the district reads every school's, so it names which.
 */
export const listMeetings = async (
  req: PayloadRequest,
  site: string,
): Promise<(MeetingRow & { date: string; kind: string })[]> => {
  const all = {
    req,
    user: req.user,
    overrideAccess: false,
    depth: 0,
    pagination: false,
  } as const
  const ofSite = { tenant: { equals: site } }
  const [meetings, papers, live, types] = await Promise.all([
    req.payload.find({ collection: 'meetings', where: ofSite, sort: 'date', ...all }),
    req.payload.find({ collection: 'meeting-papers', where: ofSite, draft: true, ...all }),
    req.payload.find({
      collection: 'meeting-papers',
      where: { and: [ofSite, { _status: { equals: 'published' } }] },
      ...all,
    }),
    meetingTypesOf(req, isDistrictAdmin(req.user as AuthUser | null)),
  ])
  const byMeeting = new Map(
    papers.docs.map((doc) => [relationshipIdOf(doc.meeting as never), doc] as const),
  )
  const onSite = new Set(
    live.docs.filter(hasPapers).map((doc) => relationshipIdOf(doc.meeting as never)),
  )
  return meetings.docs.map((meeting) => {
    const own = relationshipIdOf(meeting.districtType as never)
    return {
      ...meetingRow(
        meeting as unknown as Record<string, unknown>,
        (byMeeting.get(String(meeting.id)) ?? null) as Record<string, unknown> | null,
        onSite.has(String(meeting.id)),
        types.find((type) => type.value === own)?.label ?? null,
      ),
      date: meeting.date,
      kind: own ?? meeting.type,
    }
  })
}

export type MeetingContact = {
  /** Its record, once the school has saved one. */
  id: number | string | null
  manager: string | null
  name: string
  email: string
}

/** Who a school chose to be emailed about its SIC agendas and minutes (Jason, 2026-12-16), as the user. */
export const meetingContactOf = async (
  req: PayloadRequest,
  site: string,
): Promise<MeetingContact> => {
  const { docs } = await req.payload.find({
    collection: 'meeting-contacts',
    where: { tenant: { equals: site } },
    limit: 1,
    depth: 0,
    req,
    user: req.user,
    overrideAccess: false,
  })
  const contact = docs[0]
  return {
    id: contact?.id ?? null,
    manager: relationshipIdOf(contact?.manager as never),
    name: contact?.name ?? '',
    email: contact?.email ?? '',
  }
}

/**
 * The managers of ONE OF THE USER'S OWN schools, to choose from. Read as the platform, because a
 * manager cannot read other users: so it refuses any school not theirs, and gives a name and nothing
 * else (an email only for someone with no name).
 */
export const managersOf = async (
  req: PayloadRequest,
  site: string,
): Promise<{ id: string; name: string }[]> => {
  if (!tenantIdsFor(req.user as AuthUser | null).includes(site)) return []
  const { docs } = await req.payload.find({
    collection: 'users',
    where: {
      and: [{ roles: { in: ['school-manager'] } }, { 'tenants.tenant': { equals: site } }],
    },
    sort: 'name',
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return docs.map((user) => ({ id: String(user.id), name: user.name?.trim() || user.email }))
}

/** The district's reminder days, read as the platform: only the district may read the setting. */
const districtDays = async (payload: Payload) =>
  reminderDays(
    await payload.findGlobal({ slug: 'meeting-reminders', depth: 0, overrideAccess: true }),
  )

export type MeetingNote = { id: number; day: string; text: string }

/** The user's own SIC meetings with an agenda or minutes to add (Jason, 2026-12-16), soonest first. */
export const listMeetingNotes = async (
  req: PayloadRequest,
  at = new Date(),
): Promise<MeetingNote[]> => {
  if (!req.user) return []
  const days = await districtDays(req.payload)
  const meetings = await sicMeetings(req.payload, { ...notesWindow(at, days), user: req.user })
  return meetings.flatMap((meeting) => {
    const text = schoolNote({ at, days, ...meeting })
    return text === null ? [] : [{ id: meeting.id, day: meetingDay(meeting.date) ?? '', text }]
  })
}

/** When the emails go, in words, from the district's setting — which only the district may read. */
export const reminderWords = async (req: PayloadRequest): Promise<string> => {
  const days = await districtDays(req.payload)
  const n = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`
  return `If an SIC agenda is missing, we send a reminder ${days.agendaFirst} and ${n(days.agendaSecond)} before the meeting. If the minutes are missing, we send one ${n(days.minutesFirst)} after it.`
}

/** The district's own site — whose meetings a district admin adds (Jason, 2026-12-15). */
export const districtSite = async (req: PayloadRequest): Promise<string | null> => {
  const { docs } = await req.payload.find({
    collection: 'tenants',
    where: { type: { equals: 'district' } },
    limit: 1,
    depth: 0,
    req,
    user: req.user,
    overrideAccess: false,
  })
  return docs[0] ? String(docs[0].id) : null
}
