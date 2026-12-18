import { isContributor, isDistrictAdmin, isSchoolManager } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { toRichText } from '@/content/rich-text'
import { NEEDS_REPORT_CARD, toReportCardHref } from '@/lib/report-card'
import { contactProblem } from '@/lib/contact-info'
import { papersProblem } from '@/lib/meetings'

/**
 * The two decisions under the school plane's "Send for approval" control (`04` §2.3), kept
 * pure so they are test-first; the components in this directory only render them.
 */

/**
 * Whether this user gets the one button in place of Payload's draft and publish controls.
 *
 * Decided by role, not by Payload's `hasPublishPermission`: a district admin whose access
 * happens to refuse one publish should see why, not be quietly turned into a submitter. A user
 * holding district-admin as well keeps the publisher's controls — roles are flat (`03` §6.1),
 * and the publish gate is what actually decides, on every route.
 */
export const sendsForApproval = (user: AuthUser | null | undefined): boolean =>
  // A contributor's changes wait for the district too (Jason, 2026-12-18).
  isContributor(user) || (isSchoolManager(user) && !isDistrictAdmin(user))

export type PublishControl = 'send' | 'queue' | 'publish'

/**
 * What fills Payload's Publish slot on a page form.
 *
 * - `send` — a school manager's one button (`04` §2.3).
 * - `queue` — a district admin on a page WAITING for approval: a link to its place in the
 *   approval queue instead of Publish. Payload's Publish sends the form as loaded; if the school
 *   saved again since, it would overwrite that edit and clear the review state, so the school's
 *   change would vanish from their editor without a word. The queue's approve refuses that case
 *   (`src/access/approval.ts`). One approval path, one version check.
 * - `publish` — Payload's own Publish, for everything else. It renders nothing for a user without
 *   publish permission, so the sync account gets no control at all.
 */
export const publishControlFor = (
  user: AuthUser | null | undefined,
  reviewState: unknown,
): PublishControl => {
  if (sendsForApproval(user)) return 'send'
  if (isDistrictAdmin(user) && reviewState === 'submitted') return 'queue'
  return 'publish'
}

export type ReviewStatus = {
  /** `idle` nothing pending, `waiting` in the queue, `action` the school has something to do. */
  tone: 'idle' | 'waiting' | 'action'
  heading: string
  detail: string
  /** The reviewer's note — present only on changes requested, and only when non-empty. */
  note?: string
}

export type ReviewStatusInput = {
  /** The form's status: `published` with nothing pending is a live page or announcement. */
  _status?: unknown
  reviewState?: unknown
  reviewNote?: unknown
  submittedAt?: unknown
  /** False on a new post's form before its first save (Jason, 2026-12-02). */
  saved?: boolean
}

const sentOn = (submittedAt: unknown, timeZone: string): string | null => {
  if (typeof submittedAt !== 'string') return null
  const date = new Date(submittedAt)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone }).format(date)
}

/**
 * The status line a school manager sees in place of "Draft" / "Published".
 *
 * `04` §2.1 rules out draft-versus-published as a visible concept, so this speaks only of
 * what the school did and what happens next. `editing` and nothing-pending read the same:
 * the difference matters to the queue, not to the person typing. A stored value outside the
 * three reads as nothing pending, as it does in `resolveReview`.
 *
 * `timeZone` is a parameter so the date is the district's day, not the server's or the
 * test runner's.
 */
export const describeReview = (input: ReviewStatusInput, timeZone: string): ReviewStatus => {
  if (input.saved === false) {
    return {
      tone: 'idle',
      heading: 'Not saved yet',
      detail: 'It is saved when you send it for approval.',
    }
  }

  if (input.reviewState === 'submitted') {
    const day = sentOn(input.submittedAt, timeZone)
    return {
      tone: 'waiting',
      heading: day ? `Sent for approval on ${day}` : 'Sent for approval',
      detail: 'The district will review it before it goes live.',
    }
  }

  if (input.reviewState === 'changes-requested') {
    const note = typeof input.reviewNote === 'string' ? input.reviewNote.trim() : ''
    return {
      tone: 'action',
      heading: 'The district asked for changes',
      detail: 'Make the changes, then send it for approval again.',
      ...(note ? { note } : {}),
    }
  }

  /**
   * Live, nothing pending — straight after an auto-approved send especially, which goes live at
   * once (`04` §4.3). "Live", never "published" (`04` §2.1).
   */
  if (input._status === 'published' && !input.reviewState) {
    return {
      tone: 'idle',
      heading: 'This is live on the website',
      detail: 'Any change you make saves automatically. Send it for approval when you are ready.',
    }
  }

  return {
    tone: 'idle',
    heading: 'Your changes save automatically',
    detail: 'When you are ready, send them for approval.',
  }
}

/**
 * The one sentence for a post that sends readers to a page but names none (Jason, 2026-12-08) —
 * the button's and the server's (`postNeedsWords`).
 */
export const NEEDS_PAGE = 'Choose the page to send readers to.'

/** The one sentence for an announcement sent with no words — the button's and the server's. */
export const NEEDS_WORDS =
  'Write the post before sending it. The words go in the box under the headline.'

/**
 * What stops "Send for approval" before anything is sent, or null.
 *
 * An announcement with no words — refused on the server too (`postNeedsWords`). Stopped here as
 * well because a refused submit made before the editor has loaded leaves Payload's rich-text
 * editor read-only until a reload, and because the production build replaces the server's
 * sentence with "The following field is invalid: body".
 */
export const sendRefusal = (
  collection: string | undefined,
  body: unknown,
  /** A post's "send readers to a page" choice and its page (Jason, 2026-12-08). */
  link?: { mode: unknown; target: unknown },
  /** A school task form's fields as they stand (Jason, 2026-12-15). */
  values?: object,
  /** Whether a version of it is on the website. */
  live = false,
): string | null => {
  if (collection === 'report-cards') {
    const { url } = (values ?? {}) as { url?: unknown }
    return toReportCardHref(url) === null ? NEEDS_REPORT_CARD : null
  }
  if (collection === 'contact-info') return contactProblem(values)
  if (collection === 'meeting-papers') return papersProblem(values, live)
  if (collection !== 'posts') return null
  if (link?.mode === 'redirect') {
    const target = link.target
    return target === undefined || target === null || target === '' ? NEEDS_PAGE : null
  }
  return toRichText(body).length === 0 ? NEEDS_WORDS : null
}

export type ChangeToSendInput = {
  /** False before the first save: sending is what saves it. */
  saved: boolean
  /** Whether a version is on the website. */
  live: boolean
  /** The stored review state (`src/access/review-state.ts`). */
  reviewState: unknown
  /**
   * Typed in during this visit. Sticky: autosave leaves the form unmodified again a moment after
   * each edit, and the form's review state is the one it loaded with until the page reloads.
   */
  edited: boolean
}

/**
 * Whether Send for approval is active (Jason, 2026-12-02: "only active when the page or post has
 * a change"), as the district's Publish already is (`PagePublishControl`'s `nothingToPublish`).
 *
 * - Something typed this visit, a save not yet sent (`editing`), or a page sent back
 *   (`changes-requested`, resent once it is answered): yes.
 * - Waiting (`submitted`) or approved (`scheduled`), untouched: no — it is already with the
 *   district. Edits while waiting join the pending change, so pressing again is harmless.
 * - Nothing pending: only if nothing is live — then the page itself is the change.
 */
export const hasChangeToSend = (input: ChangeToSendInput): boolean => {
  if (!input.saved || input.edited) return true
  if (input.reviewState === 'editing' || input.reviewState === 'changes-requested') return true
  if (input.reviewState === 'submitted' || input.reviewState === 'scheduled') return false
  return !input.live
}
