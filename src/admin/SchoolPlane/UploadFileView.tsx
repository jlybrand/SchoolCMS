import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { contributorFileSite } from '@/access/contributor'
import { isDistrictAdmin, isSchoolManager } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { inPayloadFrame } from '@/admin/frame'
import { LIBRARY_PATH } from '@/admin/Resources/file-library'
import { librarySites } from '@/admin/Resources/library-data'

import { listMyFolders } from './school-data'
import styles from './SchoolPlane.module.css'
import { UploadFileForm } from './UploadFileForm'

const one = (value: string | string[] | undefined): string | null => {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' && /^\d+$/.test(raw) ? raw : null
}

/**
 * "Upload a file" (Jason, 2026-11-13) — a file into a site's library. Payload's own upload
 * screen refuses a school manager (its access check runs before a school is known), so this one
 * was theirs; since every file is in a folder, chosen FIRST (Jason, 2026-12-07), the district
 * uploads here too: Payload's screen asks for the folder last, in its sidebar.
 *
 * `?site=` and `?folder=` start it on a site and folder. No approval: a file isn't on the site
 * until an approved page uses it.
 */
export const UploadFileView = async (props: AdminViewServerProps) => {
  const { initPageResult, searchParams } = props
  const { req } = initPageResult
  const user = req.user as AuthUser | null
  // A contributor adds files and has no file library to go back to (Jason, 2026-12-18).
  const contributor = contributorFileSite(user) !== null
  if (!isDistrictAdmin(user) && !isSchoolManager(user) && !contributor) redirect('/admin')

  const [{ sites, district }, folders] = await Promise.all([
    librarySites(req, null),
    listMyFolders(req),
  ])
  const site = one(searchParams?.site)
  const folder = one(searchParams?.folder)

  return inPayloadFrame(
    props,
    <Gutter>
      <div className={styles.view} id="upload-file">
        <p className={styles.back}>
          {contributor ? (
            <Link href="/admin">Back to start</Link>
          ) : (
            <Link href={LIBRARY_PATH}>Back to the file library</Link>
          )}
        </p>
        <h1 className={styles.title}>Upload a file</h1>
        <p className={styles.intro}>
          An image or a document for {district ? 'a' : contributor ? 'the' : 'your school’s'}{' '}
          website. Video goes on YouTube.
        </p>
        <UploadFileForm folders={folders} schools={sites} startFolder={folder} startSite={site} />
      </div>
    </Gutter>,
  )
}
