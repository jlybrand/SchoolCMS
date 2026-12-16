import type { Payload, PayloadRequest } from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { sicMeetings } from '@/collections/sic-papers'
import { districtNote, notesWindow, reminderDays } from '@/lib/meeting-reminders'
import { meetingDay } from '@/lib/meetings'
import {
  CONTENT_ACTIONS,
  STALE_DAYS,
  keyPageKind,
  type FeedFailure,
  type KeyPage,
  UNCHECKED_SHOWN,
  WAITING_KINDS,
} from '@/lib/dashboard'
import { DAY } from '@/lib/queue-age'

/**
 * The district dashboard's reads (`04` §3.1). Every read runs AS THE USER (`overrideAccess:
 * false`), so the panels show what the viewer's access allows and nothing wider — the dashboard
 * only renders for a district admin, but it does not lean on that.
 *
 * "Published" content is the main row with `_status: published`: with drafts on, the main row of
 * a published document holds its live version (see `src/admin/Approvals/queue-data.ts`), so its
 * `updatedAt` is when it last went live.
 */

type User = PayloadRequest['user']
type Row = Record<string, unknown>

const asUser = (user: User) => ({ user, overrideAccess: false, depth: 0 }) as const

/** Everything waiting for approval, the school forms' included, with when it was sent and which kind it is. */
export const findWaiting = async (payload: Payload, user: User) => {
  const reads = await Promise.all(
    WAITING_KINDS.map((collection) =>
      payload.find({
        collection,
        ...asUser(user),
        draft: true,
        pagination: false,
        where: { reviewState: { equals: 'submitted' } },
        select: { submittedAt: true },
      }),
    ),
  )
  return WAITING_KINDS.flatMap((collection, i) =>
    ((reads[i]?.docs ?? []) as Row[]).map((doc): Row => ({ ...doc, collection })),
  )
}

/** Every site, by name. */
export const findSites = async (payload: Payload, user: User) =>
  (
    await payload.find({
      collection: 'tenants',
      ...asUser(user),
      pagination: false,
      sort: 'name',
      select: { name: true },
    })
  ).docs.map((doc) => ({ id: String(doc.id), name: String(doc.name ?? doc.id) }))

/**
 * Site id → when its newest published page or announcement went live. Sites changed within the
 * window are found in one read per collection; only the rest are looked up one by one — they are
 * the few the panel names.
 */
export const findLastPublished = async (
  payload: Payload,
  user: User,
  siteIds: readonly string[],
  now: Date,
): Promise<Map<string, string>> => {
  const since = new Date(now.getTime() - STALE_DAYS * DAY).toISOString()
  const last = new Map<string, string>()
  const note = (doc: Row) => {
    const site = relationshipIdOf(doc.tenant as never)
    const at = typeof doc.updatedAt === 'string' ? doc.updatedAt : null
    if (site === null || at === null) return
    if ((last.get(site) ?? '') < at) last.set(site, at)
  }

  const recent = await Promise.all(
    (['pages', 'posts'] as const).map((collection) =>
      payload.find({
        collection,
        ...asUser(user),
        pagination: false,
        where: { _status: { equals: 'published' }, updatedAt: { greater_than: since } },
        select: { tenant: true, updatedAt: true },
      }),
    ),
  )
  recent.forEach((r) => (r.docs as Row[]).forEach(note))

  const quiet = siteIds.filter((id) => !last.has(id))
  const newest = await Promise.all(
    quiet.flatMap((site) =>
      (['pages', 'posts'] as const).map((collection) =>
        payload.find({
          collection,
          ...asUser(user),
          limit: 1,
          sort: '-updatedAt',
          where: { _status: { equals: 'published' }, tenant: { equals: site } },
          select: { tenant: true, updatedAt: true },
        }),
      ),
    ),
  )
  newest.forEach((r) => (r.docs as Row[]).forEach(note))
  return last
}

/** The published key pages — each site's front page — with their site's name. */
export const findKeyPages = async (
  payload: Payload,
  user: User,
  siteNames: ReadonlyMap<string, string>,
): Promise<KeyPage[]> => {
  const { docs } = await payload.find({
    collection: 'pages',
    ...asUser(user),
    pagination: false,
    where: {
      and: [
        { _status: { equals: 'published' } },
        { slug: { equals: 'home' } },
        { parent: { exists: false } },
      ],
    },
    select: {
      title: true,
      slug: true,
      parent: true,
      tenant: true,
      updatedAt: true,
    },
  })
  return (docs as Row[]).flatMap((doc) => {
    const kind = keyPageKind(doc)
    const site = relationshipIdOf(doc.tenant as never)
    if (kind === null || typeof doc.updatedAt !== 'string') return []
    return [
      {
        id: doc.id as number | string,
        site: (site && siteNames.get(site)) ?? 'Unknown site',
        title: typeof doc.title === 'string' && doc.title !== '' ? doc.title : 'Untitled page',
        kind,
        updatedAt: doc.updatedAt,
      },
    ]
  })
}

/** The newest content entries in the audit trail — no sign-ins or account changes. */
export const findRecentActivity = async (payload: Payload, user: User, limit = 10) =>
  (
    await payload.find({
      collection: 'audit-events',
      ...asUser(user),
      limit,
      sort: '-createdAt',
      where: { action: { in: [...CONTENT_ACTIONS] } },
      select: {
        action: true,
        contentType: true,
        documentId: true,
        documentTitle: true,
        actorLabel: true,
        tenant: true,
        createdAt: true,
        autoApproved: true,
      },
    })
  ).docs as Row[]

/**
 * Feed calendars whose last copy failed (`feedError`, set by `src/jobs/calendar-feeds.ts` and
 * cleared by the next good copy), with their site's name — for the dashboard's banners.
 */
export const findFeedFailures = async (
  payload: Payload,
  user: User,
  siteNames: ReadonlyMap<string, string>,
): Promise<FeedFailure[]> => {
  const { docs } = await payload.find({
    collection: 'calendars',
    ...asUser(user),
    pagination: false,
    where: {
      and: [
        { source: { equals: 'feed' } },
        { feedError: { exists: true } },
        { feedError: { not_equals: '' } },
      ],
    },
    select: { name: true, tenant: true, feedError: true },
  })
  return (docs as Row[]).map((doc) => {
    const site = relationshipIdOf(doc.tenant as never)
    return {
      id: doc.id as number | string,
      name: typeof doc.name === 'string' && doc.name !== '' ? doc.name : 'Unnamed calendar',
      site: (site && siteNames.get(site)) ?? 'Unknown site',
      error: typeof doc.feedError === 'string' ? doc.feedError : '',
    }
  })
}

/**
 * Documents not yet checked for accessibility (Jason, 2026-11-16; `07` §5): the oldest
 * `UNCHECKED_SHOWN`, and how many there are in all — the district's work queue.
 */
export const findUncheckedDocuments = async (payload: Payload, user: User) => {
  const { docs, totalDocs } = await payload.find({
    collection: 'resources',
    ...asUser(user),
    where: {
      and: [{ kind: { equals: 'document' } }, { remediationStatus: { equals: 'not-attested' } }],
    },
    sort: 'createdAt',
    limit: UNCHECKED_SHOWN,
    select: { title: true, tenant: true, createdAt: true },
  })
  return { docs: docs as Row[], total: totalDocs }
}

/** How many the panel lists; the rest are counted. */
export const LATE_MEETINGS_SHOWN = 10

/**
 * SIC meetings whose agenda or minutes are past their deadline this school year (Jason, 2026-12-16),
 * oldest first: the ones the district was emailed about.
 */
export const findLateMeetings = async (payload: Payload, user: User, at = new Date()) => {
  const days = reminderDays(
    await payload.findGlobal({ slug: 'meeting-reminders', ...asUser(user) }),
  )
  const meetings = await sicMeetings(payload, { ...notesWindow(at, days), user })
  return meetings.flatMap((meeting) => {
    const note = districtNote({ at, days, ...meeting })
    return note === null
      ? []
      : [
          {
            id: meeting.id,
            school: meeting.schoolName,
            day: meetingDay(meeting.date) ?? '',
            ...note,
          },
        ]
  })
}
