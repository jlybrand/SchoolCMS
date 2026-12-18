import { DefaultDashboard, type DashboardViewServerProps } from '@payloadcms/next/views'
import { reportCardNoteFor } from '@/admin/ReportCards/report-card-standing'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'

import type { AuthUser } from '@/access/types'
import { BrandBand } from '@/admin/Brand/BrandBand'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'

import { schoolTasksFor } from '@/lib/school-forms'

import { formsOfSchool, listMeetingNotes, listMySubmissions, schoolsOf } from './school-data'
import { schoolEditPath, submissionStatus } from './school-plane'
import styles from './SchoolPlane.module.css'

/**
 * The admin's home screen (`admin.components.views.dashboard`).
 *
 * A district admin gets Payload's own dashboard, untouched — `DefaultDashboard` is a root
 * export and server-rendered, so unlike the document `Status` it can be handed back whole.
 *
 * A school manager gets the landing view `04` §2.2 describes: a few tasks named as verbs, then
 * what they have sent and where it stands. No collection names, no data model.
 */
export const SchoolHome = async (props: DashboardViewServerProps) => {
  const { req } = props.initPageResult
  if (!sendsForApproval(req.user as AuthUser | null)) return <DefaultDashboard {...props} />

  const [submissions, schools, notes] = await Promise.all([
    listMySubmissions(req),
    schoolsOf(req.payload, req.user as AuthUser | null),
    listMeetingNotes(req),
  ])
  // The State Report Card, due soon or late (Jason, 2026-12-17).
  const reportCard = await reportCardNoteFor(req.payload, schools[0] ? String(schools[0].id) : null)
  // A form's task only when the school's site has it on (Jason, 2026-12-10/11).
  const tasks = schoolTasksFor(await formsOfSchool(req.payload, schools[0]?.id))

  return (
    <Gutter>
      <div className={styles.view} id="school-home">
        <BrandBand payload={req.payload} {...(schools[0] ? { school: schools[0] } : {})} />
        <h1 className={styles.title}>What would you like to do?</h1>

        {/* An SIC agenda or minutes to add (Jason, 2026-12-16), on the days the emails go by. */}
        {notes.length === 0 && reportCard === null ? null : (
          <>
            <section aria-labelledby="home-attention" className={styles.attention}>
              <h2 className={styles.attentionTitle} id="home-attention">
                Needs attention
              </h2>
              <ul className={styles.rows}>
                {reportCard === null ? null : (
                  <li className={styles.row}>
                    <Link href="/admin/update-report-card">State report card</Link>
                    <span className={styles.state}>{reportCard}</span>
                  </li>
                )}
                {notes.map((note) => (
                  <li className={styles.row} key={note.id}>
                    {/* Not prefetched: opening it makes its papers the first time. */}
                    <Link href={`/admin/meeting-papers?meeting=${note.id}`} prefetch={false}>
                      SIC meeting, {note.day}
                    </Link>
                    <span className={styles.state}>{note.text}</span>
                  </li>
                ))}
              </ul>
            </section>
            <h2 className={styles.visuallyHidden}>Tasks</h2>
          </>
        )}

        <ul className={styles.tasks}>
          {tasks.map((task) => (
            <li key={task.href}>
              <Link className={styles.task} href={task.href}>
                <span className={styles.taskLabel}>{task.label}</span>
                <span className={styles.taskDescription}>{task.description}</span>
              </Link>
            </li>
          ))}
        </ul>

        <h2 className={styles.subtitle}>Your recent submissions</h2>
        {submissions.length === 0 ? (
          <p className={styles.empty}>Nothing is waiting for the district right now.</p>
        ) : (
          <ul className={styles.rows}>
            {submissions.map((row) => (
              <li className={styles.row} key={`${row.collection}-${row.id}`}>
                <Link href={schoolEditPath(row.collection, row.id)}>{row.title}</Link>
                <span className={styles.state}>{submissionStatus(row.reviewState)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Gutter>
  )
}
