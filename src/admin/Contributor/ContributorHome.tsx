import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import type { PayloadRequest } from 'payload'

import type { AuthUser } from '@/access/types'
import { BrandBand } from '@/admin/Brand/BrandBand'
import { Submissions } from '@/admin/SchoolPlane/Submissions'
import { listMySubmissions, schoolsOf } from '@/admin/SchoolPlane/school-data'
import styles from '@/admin/SchoolPlane/SchoolPlane.module.css'

import { contributorTasks, type ContributorHas } from './contributor'

/**
 * A contributor's home screen (Jason, 2026-12-18): the school manager's, with only what they were
 * given. Nothing else of the school's is read — access would refuse it.
 */
export const ContributorHome = async ({
  has,
  req,
}: {
  has: ContributorHas
  req: PayloadRequest
}) => {
  const [submissions, sites] = await Promise.all([
    listMySubmissions(req, [
      ...(has.pages ? (['pages'] as const) : []),
      ...(has.boards ? (['posts'] as const) : []),
    ]),
    schoolsOf(req.payload, req.user as AuthUser | null),
  ])
  const tasks = contributorTasks(has)
  return (
    <Gutter>
      <div className={styles.view} id="contributor-home">
        <BrandBand payload={req.payload} {...(sites[0] ? { school: sites[0] } : {})} />
        {tasks.length === 0 ? (
          <>
            <h1 className={styles.title}>Nothing has been set up for you yet</h1>
            <p className={styles.empty}>
              Ask the district web team to choose the pages or boards you look after.
            </p>
          </>
        ) : (
          <>
            <h1 className={styles.title}>What would you like to do?</h1>
            <ul className={styles.tasks}>
              {tasks.map((task) => (
                <li key={task.label}>
                  <Link className={styles.task} href={task.href}>
                    <span className={styles.taskLabel}>{task.label}</span>
                    <span className={styles.taskDescription}>{task.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Submissions rows={submissions} />
          </>
        )}
      </div>
    </Gutter>
  )
}
