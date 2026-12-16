import { Button, Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { AllSettings } from '@/admin/Administration/AllSettings'
import { inPayloadFrame } from '@/admin/frame'
import { siteChoices } from '@/admin/SitePages/site-pages'
import { pickedSite } from '@/admin/SitePicker/server'
import { reminderDays } from '@/lib/meeting-reminders'

import { ALL_MEETINGS_PATH, meetingOverview, type PaperWords } from './all-meetings'
import styles from './AllMeetings.module.css'

const PER_PAGE = 25

const pageFrom = (value: unknown): number =>
  typeof value === 'string' && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 1

/**
 * MEETINGS (`/admin/all-meetings`; Jason, 2026-12-16): the picked site's, or every site's, newest first, with where
 * each one's agenda and minutes stand (`all-meetings.ts`). A meeting opens its papers, as a school's
 * does. Read AS THE USER. The district's; a school manager has their own screen and is sent there.
 */
export const AllMeetingsView = async (props: AdminViewServerProps) => {
  const { req } = props.initPageResult
  if (!isDistrictAdmin(req.user as AuthUser | null)) redirect('/admin/meetings')
  const as = { req, user: req.user, overrideAccess: false, depth: 0 } as const
  const all = { ...as, pagination: false } as const

  const tenants = await req.payload.find({
    collection: 'tenants',
    ...all,
    select: { name: true, type: true },
  })
  const sites = siteChoices(tenants.docs)
  const picked = await pickedSite(sites)
  const names = new Map(sites.map(({ id, name }) => [id, name]))

  const [meetings, types, rules] = await Promise.all([
    req.payload.find({
      collection: 'meetings',
      ...as,
      sort: '-date',
      limit: PER_PAGE,
      page: pageFrom(props.searchParams?.page),
      ...(picked === null ? {} : { where: { tenant: { equals: picked } } }),
    }),
    req.payload.find({ collection: 'meeting-types', ...all }),
    req.payload.findGlobal({ slug: 'meeting-reminders', ...as }),
  ])
  const ofMeetings = { meeting: { in: meetings.docs.map(({ id }) => id) } }
  const [live, latest] =
    meetings.docs.length === 0
      ? [[], []]
      : (
          await Promise.all([
            req.payload.find({
              collection: 'meeting-papers',
              ...all,
              where: { and: [ofMeetings, { _status: { equals: 'published' } }] },
            }),
            req.payload.find({
              collection: 'meeting-papers',
              ...all,
              where: ofMeetings,
              draft: true,
            }),
          ])
        ).map(({ docs }) => docs)
  const byMeeting = (docs: readonly { meeting?: unknown }[] = []) =>
    new Map(docs.map((doc) => [relationshipIdOf(doc.meeting as never), doc] as const))
  const [liveOf, latestOf] = [byMeeting(live), byMeeting(latest)]
  const shared = {
    sites: names,
    types: new Map(types.docs.map(({ id, name }) => [String(id), name])),
    at: new Date(),
    days: reminderDays(rules),
  }
  const rows = meetings.docs.map((meeting) =>
    meetingOverview(meeting as unknown as Record<string, unknown>, {
      ...shared,
      live: liveOf.get(String(meeting.id)),
      latest: latestOf.get(String(meeting.id)),
    }),
  )

  const words = (value: PaperWords) =>
    value === 'Waiting for approval' ? (
      <Link href="/admin/approvals?kind=meeting-papers">{value}</Link>
    ) : (
      <span className={value === 'Late' ? styles.late : undefined}>{value}</span>
    )
  const { page = 1, totalPages } = meetings

  return inPayloadFrame(
    props,
    <Gutter>
      <AllSettings />
      <div className={styles.view} id="all-meetings">
        <div className={styles.header}>
          <h1 className={styles.title}>
            Meetings{picked === null ? '' : ` — ${names.get(picked)}`}
          </h1>
          <Button
            buttonStyle="primary"
            el="link"
            id="add-meeting"
            margin={false}
            to="/admin/collections/meetings/create"
          >
            Add a meeting
          </Button>
        </div>
        <ul className={styles.links}>
          <li>
            <Link href="/admin/meetings">The district’s own meetings</Link>
          </li>
          <li>
            <Link href="/admin/collections/meeting-contacts">Who gets each school’s reminders</Link>
          </li>
          <li>
            <Link href="/admin/globals/meeting-reminders">When reminders go</Link>
          </li>
        </ul>

        {rows.length === 0 ? (
          <p className={styles.empty}>
            There are no meetings yet. Schools add theirs from their home screen.
          </p>
        ) : (
          <>
            <p className={styles.intro}>
              Newest first. Open a meeting for its agenda, its minutes or its date.
            </p>
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">Meeting</th>
                    {picked === null ? <th scope="col">Site</th> : null}
                    <th scope="col">Type</th>
                    <th scope="col">Agenda</th>
                    <th scope="col">Minutes</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <th scope="row">
                        {/* Not prefetched: opening it makes its papers the first time. */}
                        <Link href={`/admin/meeting-papers?meeting=${row.id}`} prefetch={false}>
                          {row.day}
                        </Link>
                      </th>
                      {picked === null ? <td>{row.site}</td> : null}
                      <td>{row.type}</td>
                      <td>{words(row.agenda)}</td>
                      <td>{words(row.minutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {totalPages > 1 ? (
              <p className={styles.pages}>
                {page > 1 ? (
                  <Link href={`${ALL_MEETINGS_PATH}?page=${page - 1}`}>Newer meetings</Link>
                ) : null}
                <span>
                  Page {page} of {totalPages}
                </span>
                {page < totalPages ? (
                  <Link href={`${ALL_MEETINGS_PATH}?page=${page + 1}`}>Older meetings</Link>
                ) : null}
              </p>
            ) : null}
          </>
        )}
      </div>
    </Gutter>,
  )
}
