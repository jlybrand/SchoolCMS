import Link from 'next/link'

import type { SchoolPageRow } from './school-data'
import { schoolEditPath, submissionStatus } from './school-plane'
import styles from './SchoolPlane.module.css'

/** What they have sent and where it stands (`04` §2.2), on a school manager's and a contributor's home. */
export const Submissions = ({ rows }: { rows: readonly SchoolPageRow[] }) => (
  <>
    <h2 className={styles.subtitle}>Your recent submissions</h2>
    {rows.length === 0 ? (
      <p className={styles.empty}>Nothing is waiting for the district right now.</p>
    ) : (
      <ul className={styles.rows}>
        {rows.map((row) => (
          <li className={styles.row} key={`${row.collection}-${row.id}`}>
            <Link href={schoolEditPath(row.collection, row.id)}>{row.title}</Link>
            <span className={styles.state}>{submissionStatus(row.reviewState)}</span>
          </li>
        ))}
      </ul>
    )}
  </>
)
