'use client'

import { useRouter } from 'next/navigation'
import { useId, useRef, useState } from 'react'

import type { SchoolOption } from '@/admin/SchoolPlane/school-data'
import type { FolderOption } from '@/admin/SchoolPlane/upload-file'
import { UploadFileForm } from '@/admin/SchoolPlane/UploadFileForm'

import styles from './FileLibrary.module.css'

/**
 * "Upload a file" on the file library: a pop-up, not a page (Jason, 2026-12-07). The same form
 * as the upload screen (`UploadFileForm`: the site, then the folder, then the file), started on
 * the folder showing, if one is. Each upload refreshes the list behind it; the form stays open
 * for another until Close.
 *
 * A NATIVE `<dialog>` (as the library's Delete): focus moves in and is trapped, Escape closes,
 * and focus goes back to the button. The form is mounted only while open, so each opening starts
 * clean. The upload screen (`/admin/upload-file`) stays for the start screen's card and Payload's
 * Files list.
 */
export const UploadFileDialog = ({
  sites,
  folders,
  startSite,
  startFolder,
}: {
  sites: readonly SchoolOption[]
  folders: readonly FolderOption[]
  startSite: string | null
  startFolder: string | null
}) => {
  const router = useRouter()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        aria-haspopup="dialog"
        className={styles.primary}
        id="library-upload"
        onClick={() => {
          setOpen(true)
          dialogRef.current?.showModal()
        }}
        type="button"
      >
        Upload a file
      </button>
      <dialog
        aria-labelledby={titleId}
        className={`${styles.dialog} ${styles.uploadDialog}`}
        id="upload-file-dialog"
        onClose={() => setOpen(false)}
        ref={dialogRef}
      >
        <h2 className={styles.dialogTitle} id={titleId}>
          Upload a file
        </h2>
        <p>An image or a document for a website. Video goes on YouTube.</p>
        {open ? (
          <UploadFileForm
            folders={folders}
            onUploaded={() => router.refresh()}
            schools={sites}
            startFolder={startFolder}
            startSite={startSite}
          />
        ) : null}
        <div className={styles.dialogActions}>
          <button
            className={styles.button}
            onClick={() => dialogRef.current?.close()}
            type="button"
          >
            Close
          </button>
        </div>
      </dialog>
    </>
  )
}
