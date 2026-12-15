'use client'

import {
  PublishButton,
  toast,
  useAuth,
  useConfig,
  useDocumentInfo,
  useForm,
  useFormFields,
  useFormModified,
  useLocale,
} from '@payloadcms/ui'
import Link from 'next/link'
import { formatAdminURL } from 'payload/shared'
import { useCallback, useId, useRef, useState } from 'react'

import type { AuthUser } from '@/access/types'
import { approvalAnchor } from '@/admin/Approvals/anchor'
import { PagePublishControl } from '@/admin/PagePublish/PagePublishControl'
import publishStyles from '@/admin/PagePublish/PagePublishControl.module.css'

import { hasChangeToSend, publishControlFor, sendRefusal } from './review-status'

import './send-for-approval.css'

/** `04` §2.3 fixes this wording. Not "Save", not "Publish", not "Save draft". */
export const SEND_FOR_APPROVAL = 'Send for approval'

/**
 * Fills Payload's `PublishButton` slot on `pages` and `posts` (`04` §2.3).
 *
 * Which control goes here is `publishControlFor`: a school manager gets the one button — and
 * would otherwise get NOTHING, since Payload's PublishButton renders null without publish
 * permission and autosave hides Save draft. A district admin gets Payload's own Publish, except
 * on a page waiting for approval, where they get a link to it in the approval queue — and on a
 * PAGE, one Publish button whose dialog asks now or later (`PagePublishControl`, Jason
 * 2026-11-11 / 2026-11-12).
 *
 * WHAT IT SENDS. A draft save with `reviewState: 'submitted'` — the same request Payload's
 * Save draft makes, plus the one field. `applyReviewState` decides what that write means
 * (`src/access/review-state.ts`); this control asks, it does not decide. A crafted request
 * gains nothing over the button: it is the same write, through the same gate.
 *
 * VALIDATED, unlike Save draft (which skips client validation): sending a page without a
 * title for approval is a mistake to show now, not one for the district to find in the queue.
 *
 * ACTIVE ONLY WITH A CHANGE TO SEND (Jason, 2026-12-02), as the district's Publish is: greyed out
 * on a live page with nothing pending, and on one already waiting or approved, until something is
 * typed — `hasChangeToSend`. The status line above says which. After an autosave the form is
 * unmodified again, so a change typed this visit is remembered here (`edited`) rather than read
 * from the form; sending an unmodified page that holds saved changes is exactly the point.
 */
export const SendForApprovalButton = () => {
  const { user } = useAuth()
  const reviewState = useFormFields(([fields]) => fields.reviewState?.value)
  const control = publishControlFor(user as AuthUser | null, reviewState)
  if (control === 'send') return <SendButton />
  if (control === 'queue') return <ReviewInQueue />
  return <DistrictPublish />
}

/**
 * Pages choose their Start when publishing (Jason, 2026-11-11), and announcements do too: they get
 * the same dialog, with its optional comment (Jason, 2026-11-12). Anything else keeps Payload's.
 */
const DistrictPublish = () => {
  const { collectionSlug } = useDocumentInfo()
  return collectionSlug === 'pages' || collectionSlug === 'posts' ? (
    <PagePublishControl />
  ) : (
    <PublishButton />
  )
}

/**
 * In place of Publish on a page waiting for approval — see `publishControlFor`. A link, not a
 * disabled button: it takes the reviewer to this page's own entry in the queue. SECONDARY since
 * the review panel on the page itself holds Approve (Jason, 2026-11-12: the queue link stays, as
 * the secondary way).
 */
const ReviewInQueue = () => {
  const { id, collectionSlug } = useDocumentInfo()
  return (
    <Link
      className="btn btn--style-secondary btn--size-medium"
      href={`/admin/approvals#${approvalAnchor(collectionSlug ?? 'pages', id ?? '')}`}
      id="action-review-in-queue"
    >
      Review in the approval queue
    </Link>
  )
}

const SendButton = () => {
  const { id, collectionSlug, hasPublishedDoc, uploadStatus } = useDocumentInfo()
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const { code: locale } = useLocale()
  const { getData, submit } = useForm()

  const body = useFormFields(([fields]) => fields.body?.value)
  const linkMode = useFormFields(([fields]) => fields.linkMode?.value)
  const linkTarget = useFormFields(([fields]) => fields.linkTarget?.value)
  const storedState = useFormFields(([fields]) => fields.reviewState?.value)
  const modified = useFormModified()

  /**
   * Typed this visit — kept once seen, since autosave clears `modified` a moment later. Cleared by
   * a send, which also stands in for the stored state until the page reloads.
   */
  const [edited, setEdited] = useState(false)
  const [sentState, setSentState] = useState<string | null>(null)
  // Set while rendering, React's pattern for state that follows a value (no effect, no extra pass).
  if (modified && !edited) setEdited(true)
  const saved = id !== undefined && id !== null && id !== ''
  const active = hasChangeToSend({
    saved,
    live: Boolean(hasPublishedDoc),
    reviewState: sentState ?? storedState,
    edited,
  })
  const disabled = !active || uploadStatus === 'uploading'
  /**
   * The optional comment for the district, asked in a dialog when sending (Jason, 2026-12-02: as
   * Publish asks). Local, not a form field, so autosave never sends it; it goes with the send as
   * `changeComment` and lands on the submit's activity-log entry, the queue and the digest.
   */
  const [note, setNote] = useState('')
  const [sending, setSending] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const ids = useId()
  const headingId = `${ids}-heading`
  const noteId = `${ids}-note`
  const noteHintId = `${ids}-note-hint`

  // Stopped before the dialog opens — see `sendRefusal` for why not leave it to the server.
  const open = useCallback(() => {
    if (!collectionSlug || uploadStatus === 'uploading') return
    const refusal = sendRefusal(
      collectionSlug,
      body,
      { mode: linkMode, target: linkTarget },
      getData(),
      Boolean(hasPublishedDoc),
    )
    if (refusal) {
      toast.error(refusal)
      return
    }
    dialog.current?.showModal()
  }, [body, collectionSlug, getData, hasPublishedDoc, linkMode, linkTarget, uploadStatus])

  const send = useCallback(async () => {
    if (!collectionSlug || sending) return
    setSending(true)
    const search = `?locale=${locale}&depth=0&fallback-locale=null&draft=true`
    const result = await submit({
      action: formatAdminURL({
        apiRoute: api,
        path: `/${collectionSlug}${id ? `/${id}` : ''}${search}`,
      }),
      method: id ? 'PATCH' : 'POST',
      overrides: {
        _status: 'draft',
        reviewState: 'submitted',
        ...(note.trim() === '' ? {} : { changeComment: note.trim() }),
      },
    })
    setSending(false)
    dialog.current?.close()
    if (result) {
      setNote('')
      setEdited(false)
      setSentState('submitted')
    }
  }, [api, collectionSlug, id, locale, note, sending, submit])

  return (
    <>
      <button
        // Payload's own `btn--disabled` greys it out (Jason, 2026-12-08); `disabled` stops it.
        className={`btn btn--style-primary btn--size-medium${disabled ? ' btn--disabled' : ''}`}
        disabled={disabled}
        id="action-send-for-approval"
        onClick={open}
        type="button"
      >
        {SEND_FOR_APPROVAL}
      </button>
      <dialog aria-labelledby={headingId} className={publishStyles.dialog} ref={dialog}>
        {/* Not a <form>: it sits inside Payload's document form (see `PagePublishControl`). */}
        <div className={publishStyles.form}>
          <h2 className={publishStyles.heading} id={headingId}>
            {SEND_FOR_APPROVAL}
          </h2>
          <p className={publishStyles.hint}>The district will review it before it goes live.</p>
          <label className={publishStyles.label} htmlFor={noteId}>
            Comment for the district
          </label>
          <span className={publishStyles.hint} id={noteHintId}>
            What changed, or anything they should know. Shown to them with your changes.
          </span>
          <textarea
            aria-describedby={noteHintId}
            className={publishStyles.comment}
            id={noteId}
            maxLength={2000}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            value={note}
          />
          <div className={publishStyles.actions}>
            <button
              className="btn btn--style-primary btn--size-medium"
              disabled={sending}
              id="send-for-approval-confirm"
              onClick={() => void send()}
              type="button"
            >
              {sending ? 'Sending…' : SEND_FOR_APPROVAL}
            </button>
            <button
              className="btn btn--style-secondary btn--size-medium"
              onClick={() => dialog.current?.close()}
              type="button"
            >
              Cancel
            </button>
          </div>
        </div>
      </dialog>
    </>
  )
}
