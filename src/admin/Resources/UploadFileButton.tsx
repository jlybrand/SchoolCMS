'use client'

import { Button } from '@payloadcms/ui'

/**
 * "Upload a file" on the file library's list (Jason, 2026-11-13: files are uploaded, not
 * "created"). Takes the place of Payload's "Create New", which `admin-overrides.css` hides on
 * this list only — its wording is Payload's for every collection. Both planes go to the upload
 * task (`/admin/upload-file`), which asks the folder first (Jason, 2026-12-07); Payload's screen
 * refuses a school manager and asks the folder last.
 */
export const UploadFileButton = () => {
  return (
    <div className="upload-file-action">
      <Button
        buttonStyle="primary"
        el="link"
        id="list-upload-file"
        margin={false}
        to="/admin/upload-file"
      >
        Upload a file
      </Button>
    </div>
  )
}
