'use client'

import { useDocumentInfo } from '@payloadcms/ui'

import { SchoolSaveDraftButton } from '@/admin/SendForApproval/SchoolSaveDraftButton'
import { SendForApprovalButton } from '@/admin/SendForApproval/SendForApprovalButton'

import styles from './SaveBar.module.css'

/**
 * Save, publish or send — ONLY at the bottom of the screen (Jason, 2026-12-02: "publish changes,
 * publish, send for approval should … go at bottom of screen"; "there should not be two"). The
 * header's slots for them are left empty (`Empty`), and the same controls are drawn here, inside
 * the document's form: Publish and its dialog, Send for approval and its note for the district,
 * the approval-queue link, Save draft where it applies. Nothing about what they do changes.
 */
export const SaveControls = () => {
  const { id } = useDocumentInfo()
  return (
    <span className={styles.saves} id="save-controls">
      {/* Save draft only before the first save, as Payload's header shows it: autosave covers the
          rest. */}
      {id === undefined || id === null || id === '' ? <SchoolSaveDraftButton /> : null}
      <SendForApprovalButton />
    </span>
  )
}

/**
 * A bar of its own along the bottom of the screen, for a form with no toolbar — a school
 * manager's page, and any document before its first save: only the save controls.
 */
export const SaveBar = () => (
  <div aria-label="Save" className={styles.bar} id="save-bar" role="group">
    <SaveControls />
  </div>
)
