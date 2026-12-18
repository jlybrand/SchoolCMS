import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin, tenantIdsFor } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { inPayloadFrame } from '@/admin/frame'
import type { MeetingRow } from '@/lib/meetings'

import { MeetingContactForm } from './MeetingContactForm'
import { NewMeetingForm } from './NewMeetingForm'
import { RemoveMeetingButton } from './RemoveMeetingButton'
import {
  districtSite,
  formsOfSchool,
  listMeetings,
  managersOf,
  meetingContactOf,
  meetingTypesOf,
  reminderWords,
} from './school-data'
import styles from './SchoolPlane.module.css'

/** Where a meeting's agenda and minutes stand, in the school plane's words. */
const PAPERS: Record<NonNullable<MeetingRow['papers']>, string> = {
  writing: 'Not sent yet',
  sent: 'Sent for approval',
  changes: 'Needs changes',
  approved: 'Approved',
}

/**
 * "Update meetings" (`/admin/meetings`; Jason, 2026-12-15). THE DATES COME FIRST, and need no approval:
 * added one after another at the top, each is live at once. Below, the site's meetings in calendar order,
 * with where each one's agenda and minutes stand; a meeting opens to add them, and a school's go
 * through approval.
 *
 * A school's are its SIC and PTA meetings (one school per manager — Jason, 2026-11-18). The district
 * gets the same screen for ITS OWN, of the types it added; every school's are in the ordinary list.
 */
export const MeetingsView = async (props: AdminViewServerProps) => {
  const { initPageResult } = props
  const { req } = initPageResult
  const user = req.user as AuthUser | null
  if (!user) redirect('/admin/login')

  const district = isDistrictAdmin(user)
  const site = district ? await districtSite(req) : (tenantIdsFor(user)[0] ?? null)
  if (site === null) redirect('/admin')
  if (!district && !(await formsOfSchool(req.payload, site)).has('meetings')) redirect('/admin')

  const [meetings, types] = await Promise.all([
    listMeetings(req, site),
    meetingTypesOf(req, district),
  ])
  // Who is emailed about a missing SIC agenda or minutes (Jason, 2026-12-16): schools only.
  const reminders = district
    ? null
    : {
        contact: await meetingContactOf(req, site),
        managers: await managersOf(req, site),
        when: await reminderWords(req),
      }
  const has = (there: boolean) => (there ? 'Added' : 'Not yet')

  return inPayloadFrame(
    props,
    <Gutter>
      <div className={styles.view} id="meetings">
        <p className={styles.back}>
          {district ? (
            <Link href="/admin/all-meetings">All meetings</Link>
          ) : (
            <Link href="/admin">Back to start</Link>
          )}
        </p>
        <h1 className={styles.title}>{district ? 'The district’s meetings' : 'Meetings'}</h1>
        {types.length === 0 ? (
          <p className={styles.empty}>
            First, <Link href="/admin/collections/meeting-types/create">add a type of meeting</Link>
            , like “Calendar committee”.
          </p>
        ) : (
          <NewMeetingForm
            district={district}
            meetings={meetings.map(({ date, kind }) => ({ date, kind }))}
            site={site}
            types={types}
          />
        )}
        <h2 className={styles.subtitle}>Your meetings</h2>
        {meetings.length === 0 ? (
          <p className={styles.empty}>None yet. Add your first date above.</p>
        ) : (
          <>
            <p className={styles.hint}>Open a meeting to add its agenda or its minutes.</p>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Meeting</th>
                  <th scope="col">Type</th>
                  <th scope="col">Agenda</th>
                  <th scope="col">Minutes</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {meetings.map((meeting) => (
                  <tr key={meeting.id}>
                    <th scope="row">
                      {/* Not prefetched: opening it makes its papers the first time. */}
                      <Link href={`/admin/meeting-papers?meeting=${meeting.id}`} prefetch={false}>
                        {meeting.day}
                      </Link>
                    </th>
                    <td>{meeting.type}</td>
                    <td>{has(meeting.agenda)}</td>
                    <td>{has(meeting.minutes)}</td>
                    <td>
                      {meeting.papers ? (
                        district && meeting.papers === 'writing' ? (
                          'Not published yet'
                        ) : (
                          PAPERS[meeting.papers]
                        )
                      ) : (
                        <>
                          Date only.{' '}
                          <RemoveMeetingButton
                            day={`${meeting.type}, ${meeting.day}`}
                            id={meeting.id}
                          />
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
        {reminders === null ? null : (
          <>
            <h2 className={styles.subtitle}>SIC reminder emails</h2>
            <MeetingContactForm site={site} {...reminders} />
          </>
        )}
      </div>
    </Gutter>,
  )
}
