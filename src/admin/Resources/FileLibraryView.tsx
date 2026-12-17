import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import type { ReactNode } from 'react'

import { isDistrictAdmin, isSchoolManager } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { inPayloadFrame } from '@/admin/frame'
import { OpenPanelButton } from '@/admin/Nav/OpenPanelButton'
import { pickedSite } from '@/admin/SitePicker/server'
import { fileSizeLabel, fileTypeLabel } from '@/content/document-item'
import { usesSummary } from '@/lib/file-uses'

import { getFileUses } from './file-uses-data'
import { libraryHref, libraryParams, LIBRARY_PATH, type LibraryParams } from './file-library'
import { FileDetails } from './FileDetails'
import { UploadFileDialog } from './UploadFileDialog'
import styles from './FileLibrary.module.css'
import { getLibraryFile, librarySites, listLibraryFiles, listLibraryFolders } from './library-data'

/**
 * The file library (Jason, 2026-11-17), at `/admin/file-library`, both planes, beside Payload's
 * own Files list: the FILES and the open file's DETAILS (`FileDetails`). The folders are in the
 * Files panel beside the menu (Jason, 2026-12-07), docked beside this screen:
 * - **All Files** — every file the user may read, across every folder (the district's: every
 *   site's, with the site named), newest first: "n files … ordered by date created".
 * - **a folder** — that folder's files, newest first.
 *
 * RENDERED FROM THE ADDRESS (`libraryParams`), so the back button, reloads and shared links
 * work. A folder in the address brings its own site; `?site=` alone narrows All Files to one
 * site. The search is a plain GET form and every other control is a link, so nothing navigates
 * while someone is still choosing (WCAG 3.2.2). Reads are as the user (`library-data.ts`) — a
 * school manager reads only their own school's.
 *
 * IN PAYLOAD'S FRAME — the side menu and top bar — unlike the other task screens (Jason,
 * 2026-11-17): `inPayloadFrame`.
 *
 * Built, then locked with Playwright + axe (CLAUDE.md's exception for admin views):
 * `tests/e2e/file-library.spec.ts`.
 */
export const FileLibraryView = async (props: AdminViewServerProps) => {
  const { initPageResult, searchParams } = props
  const { req } = initPageResult
  const framed = (children: ReactNode) => inPayloadFrame(props, children)
  const user = req.user as AuthUser | null
  if (!isDistrictAdmin(user) && !isSchoolManager(user)) redirect('/admin')

  const params = libraryParams((searchParams ?? {}) as Record<string, string | string[]>)
  const { sites, site: named, district } = await librarySites(req, params.site)
  // The address's site, or the one the district has picked (Jason, 2026-12-16) — but a link straight to a
  // file, as the dashboard's are, opens it whichever site it is on.
  const picked = district && named === null && params.file === null ? await pickedSite(sites) : null
  const asked = named ?? sites.find(({ id }) => id === picked) ?? null
  const deleted = searchParams?.done === 'deleted'

  // A school manager has one school (Jason, 2026-11-18); without it there is nothing to show.
  if (!district && asked === null) {
    return framed(
      <Gutter>
        <div className={styles.library} id="file-library">
          <h1 className={styles.title}>File library</h1>
          <p className={styles.muted}>
            Your account is not linked to a school yet. Ask the district web team to add it.
          </p>
        </div>
      </Gutter>,
    )
  }

  const folders = await listLibraryFolders(req, district ? null : asked!.id)
  const chosen =
    params.folder === 'all' ? null : folders.find((f) => String(f.id) === params.folder)
  const siteId = chosen ? chosen.site : (asked?.id ?? null)
  const at: LibraryParams = { ...params, folder: chosen ? String(chosen.id) : 'all', site: siteId }
  const siteName = new Map(sites.map((s) => [s.id, s.name]))
  const [list, file] = await Promise.all([
    listLibraryFiles(req, siteId, at, folders),
    at.file === null ? null : getLibraryFile(req, siteId, at.file, folders),
  ])
  const uses = file === null ? null : await getFileUses(req, file.id)
  // The upload pop-up's folder choices: the same folders, as its form takes them.
  const uploadFolders = folders.flatMap((f) =>
    f.site === null ? [] : [{ id: f.id, tenant: f.site, label: f.label }],
  )
  const closeHref = libraryHref(at, { file: null })
  const title = chosen ? chosen.label : 'All Files'
  // The district's All Files spans sites: each file says which; a folder's are all one site's.
  const showSite = district && !chosen && siteId === null
  const where = siteId === null ? null : (siteName.get(siteId) ?? null)

  return framed(
    <Gutter>
      <div className={styles.library} data-file-open={file !== null} id="file-library">
        <h1 className={styles.title}>File library</h1>
        <p className={styles.muted}>Choose a file to see and change it here.</p>
        {/* A box, not a paragraph: a paragraph may not hold the pop-up, and the browser broke it apart (#418). */}
        <div className={styles.picker}>
          {/* A pop-up, not a page (Jason, 2026-12-07); it starts on the folder showing. */}
          <UploadFileDialog
            folders={uploadFolders}
            sites={sites}
            startFolder={chosen ? String(chosen.id) : null}
            startSite={chosen ? chosen.site : (asked?.id ?? null)}
          />
          <OpenPanelButton
            atFolders
            className={styles.button}
            id="library-change-site"
            kind="files"
          >
            Choose a folder
          </OpenPanelButton>
        </div>
        {deleted ? (
          <p className={styles.done} role="status">
            File deleted.
          </p>
        ) : null}

        <div className={styles.columns}>
          <section aria-labelledby="files-heading" className={styles.files}>
            <h2 className={styles.columnTitle} id="files-heading">
              {title}
            </h2>
            {where ? (
              <p className={styles.muted} id="library-site">
                {where}
              </p>
            ) : null}
            <form action={LIBRARY_PATH} className={styles.search} method="get" role="search">
              {at.site !== null ? <input name="site" type="hidden" value={at.site} /> : null}
              {at.folder !== 'all' ? <input name="folder" type="hidden" value={at.folder} /> : null}
              <label className={styles.label} htmlFor="library-q">
                Search by title
              </label>
              <input
                className={styles.input}
                defaultValue={at.q}
                id="library-q"
                name="q"
                type="search"
              />
              <label className={styles.label} htmlFor="library-kind">
                Kind
              </label>
              <select
                className={styles.select}
                defaultValue={at.kind ?? ''}
                id="library-kind"
                name="kind"
              >
                <option value="">Images and documents</option>
                <option value="image">Images</option>
                <option value="document">Documents</option>
              </select>
              <button className={styles.button} type="submit">
                Search
              </button>
            </form>
            <p className={styles.count} id="library-count">
              {list.totalDocs === 1 ? '1 file' : `${list.totalDocs} files`}
            </p>
            {list.files.length === 0 ? (
              <p className={styles.muted}>No files here.</p>
            ) : (
              <ul className={styles.fileRows}>
                {list.files.map((f) => {
                  const open = file !== null && String(file.id) === String(f.id)
                  return (
                    <li className={styles.fileRow} data-open={open} key={String(f.id)}>
                      {f.kind === 'image' && f.thumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element -- the library's thumbnail
                        <img alt="" className={styles.thumb} src={f.thumbnail} />
                      ) : (
                        <span aria-hidden="true" className={styles.thumbDoc}>
                          {f.kind === 'image' ? 'IMG' : fileTypeLabel(f.mimeType)}
                        </span>
                      )}
                      <span className={styles.fileText}>
                        <Link
                          aria-current={open ? 'true' : undefined}
                          href={libraryHref(at, { file: String(f.id) })}
                        >
                          {f.title}
                        </Link>
                        <span className={styles.meta}>
                          {[
                            f.kind === 'image' ? 'Image' : fileTypeLabel(f.mimeType),
                            fileSizeLabel(f.filesize),
                            at.folder === 'all' ? f.folder : null,
                            showSite && f.site !== null ? (siteName.get(f.site) ?? null) : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
            {list.totalPages > 1 ? (
              <nav aria-label="Pages of files" className={styles.pager}>
                {at.page > 1 ? (
                  <Link href={libraryHref(at, { page: at.page - 1 })}>Previous</Link>
                ) : null}
                <span>
                  Page {at.page} of {list.totalPages}
                </span>
                {at.page < list.totalPages ? (
                  <Link href={libraryHref(at, { page: at.page + 1 })}>Next</Link>
                ) : null}
              </nav>
            ) : null}
          </section>

          {file !== null ? (
            <FileDetails
              closeHref={closeHref}
              file={file}
              folders={folders
                .filter((f) => f.site === file.site)
                .map((f) => ({ id: f.id, label: f.label }))}
              key={String(file.id)}
              usedOn={uses === null ? null : usesSummary(uses)}
              uses={uses}
            />
          ) : at.file !== null ? (
            <section aria-labelledby="file-heading" className={styles.details} id="file-details">
              <h2 className={styles.fileTitle} id="file-heading">
                File not found
              </h2>
              <p>That file isn’t in this library.</p>
            </section>
          ) : null}
        </div>
      </div>
    </Gutter>,
  )
}
