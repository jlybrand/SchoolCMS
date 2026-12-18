# Phase 4 — Approval workflow and the two admin planes

How a school's change reaches the public: the review state on `pages`, who may move it, and
(as later slices land) the school plane's one button, the district queue, auto-approval
grants, notifications and audit.

Phase 4 landed across PRs #26–#40 and is **complete** (2026-10-27). §19 is the close-out: the
definition-of-done check and what carries forward.

| Slice                                               | State                |
| --------------------------------------------------- | -------------------- |
| Review state on `pages`                             | Merged (#26) — §1–§5 |
| School plane: "Send for approval" on a page         | Merged (#27) — §6–§7 |
| School plane: task view, constrained new page       | Merged (#28) — §8    |
| District queue: inline diff, one-click approve      | Merged (#29) — §9    |
| The Publish slot on a waiting page                  | Merged (#30) — §10   |
| Submitter email on approve / request changes        | Merged (#31) — §11   |
| District digest and overdue alert                   | Merged (#33) — §12   |
| Auto-approval grants (zero issued)                  | Merged (#35) — §13   |
| Page history is district-only                       | Merged (#36) — §14   |
| GraphQL schema builds; its gates are tested         | Merged (#37) — §15   |
| Choosing which district admins get mail             | Merged (#38) — §16   |
| Exit check: the journey, keyboard, whole-screen axe | **This PR** — §17    |

---

## 1. File inventory — review state

### Added

| File                                          | Holds                                                         |
| --------------------------------------------- | ------------------------------------------------------------- |
| `src/access/review-state.ts`                  | `resolveReview` (pure), `ReviewState`, `ReviewFields`         |
| `src/collections/hooks/review-state.ts`       | `applyReviewState` — the `beforeChange` adapter               |
| `tests/unit/access/review-state.test.ts`      | The transition table, role by state                           |
| `tests/unit/access/review-state-hook.test.ts` | The adapter: fields written, ids, which error each refusal is |
| `tests/integration/review-workflow.test.ts`   | The loop against real Payload, drafts beside a live page      |
| `tests/e2e/review-state-fields.spec.ts`       | The field read-only, axe in both Payload themes               |
| `tests/e2e/page-autosave.spec.ts`             | A changed field saves itself and stays off the live page      |

### Changed

| File                       | Change                                                 |
| -------------------------- | ------------------------------------------------------ |
| `src/collections/Pages.ts` | Four fields; `applyReviewState` last in `beforeChange` |
| `src/payload-types.ts`     | Regenerated                                            |

## 2. The fields

| Field         | Type                    | Admin                                           |
| ------------- | ----------------------- | ----------------------------------------------- |
| `reviewState` | `radio`, indexed        | Read-only, sidebar                              |
| `reviewNote`  | `textarea`              | Read-only, sidebar, only on `changes-requested` |
| `submittedAt` | `date`, indexed         | Hidden                                          |
| `submittedBy` | relationship -> `users` | Hidden                                          |

`reviewState` values: `null` (nothing pending), `editing`, `submitted`, `changes-requested`. No
default. All four live on the draft and on each version.

## 3. Transitions

`resolveReview({ user, current, requested, note, publishing, now })` -> `{ ok, fields }` or
`{ ok: false, reason, field? }`. "Asked" means `requested` is defined and differs from the stored
state.

| Actor          | Write                                | From                                 | Result                                                               |
| -------------- | ------------------------------------ | ------------------------------------ | -------------------------------------------------------------------- |
| school-manager | `reviewState: 'submitted'`           | null, `editing`, `changes-requested` | `submitted`; note cleared; `submittedAt = now`; `submittedBy = user` |
| school-manager | any save                             | `submitted`                          | unchanged (age kept)                                                 |
| school-manager | any save                             | `changes-requested`                  | unchanged (note kept)                                                |
| school-manager | any save                             | null, `editing`                      | `editing`                                                            |
| school-manager | asks `changes-requested` or null     | any                                  | refused -> `Forbidden`                                               |
| school-manager | publishing                           | any                                  | refused (the publish gate refuses first)                             |
| district-admin | publishing                           | any                                  | all four cleared                                                     |
| district-admin | asks `changes-requested` with a note | `submitted`                          | `changes-requested`; note trimmed; submitter kept                    |
| district-admin | asks `changes-requested`, empty note | `submitted`                          | refused -> `ValidationError` on `reviewNote`                         |
| district-admin | asks `changes-requested`             | anything else                        | refused -> `Forbidden`                                               |
| district-admin | asks anything else                   | any                                  | refused -> `Forbidden`                                               |
| district-admin | a draft save, not asking             | any                                  | unchanged                                                            |
| system-sync    | anything                             | any                                  | refused -> `Forbidden`                                               |
| no user        | anything (access overridden)         | any                                  | unchanged                                                            |

A stored value outside the three reads as null.

## 4. The write path

```
payload.update / create (any route)
  -> pagesUpdateAccess / pagesCreateAccess      refuses a publishing write by a non-district user
  -> beforeValidate: slug hooks
  -> beforeChange:
       publishGate                              throws Forbidden on publish by a non-district user
       composedPagesAreDistrictOnly
       applyReviewState                         resolveReview over (originalDoc, data); replaces all four fields
```

`data` in `beforeChange` already has the stored document merged in, so a value the request did
not send arrives equal to the stored one. That is why a save on a `submitted` page cannot be told
apart from a resend, and both keep it queued.

`submittedBy` is compared as a string inside `resolveReview` and written back as the user's own id
(a number under Postgres) by `storableSubmitter`.

### Not here yet

- Approve through the queue publishes **the version the reviewer saw** (§9). On a waiting page the
  page form offers no Publish (§10); a publishing write through the API is not version-checked.
- The district's actions (approve, request changes) have no UI yet; the school's button is §6.
- A brand-new page does not autosave before its first save (§5).

## 5. Autosave

`versions.drafts`: `{ autosave: true, validate: true }`.

| Situation                        | What happens                                                                      |
| -------------------------------- | --------------------------------------------------------------------------------- |
| Existing page, a field changes   | `PATCH /api/pages/:id?autosave=true&draft=true` after the debounce (800 ms)       |
| New page, before its first save  | Nothing autosaves; the form shows "Save draft"                                    |
| New page, after its first save   | As an existing page                                                               |
| Any autosave                     | Goes through `publishGate` and `applyReviewState`; never publishes or moves state |
| A draft missing a required field | Refused — `validate: true` applies required fields to drafts                      |

Without `validate: true`, Payload's create view calls `payload.create` on open and redirects to the
new id, leaving an untitled draft for every abandoned "new page".

`tests/e2e/page-autosave.spec.ts` retypes if no autosave lands within 4 s: Payload's `Autosave`
ignores the form state present when it mounts, so an edit made before mount is not saved.

## 6. Send for approval — the school manager's page form

### Files

| File                                                  | Holds                                                         |
| ----------------------------------------------------- | ------------------------------------------------------------- |
| `src/admin/SendForApproval/review-status.ts`          | `sendsForApproval(user)`, `describeReview(fields, timeZone)`  |
| `src/admin/SendForApproval/SendForApprovalButton.tsx` | `PublishButton` slot                                          |
| `src/admin/SendForApproval/SchoolSaveDraftButton.tsx` | `SaveDraftButton` slot                                        |
| `src/admin/SendForApproval/ReviewStatusField.tsx`     | The `reviewStatus` ui field's component                       |
| `src/admin/SendForApproval/send-for-approval.css`     | Hides Payload's `.status` when the school's button is present |
| `tests/unit/admin/send-for-approval.test.ts`          | Who gets the button; the status wording                       |
| `tests/e2e/send-for-approval.spec.ts`                 | The flow, both roles; axe in both themes                      |
| `tests/e2e/support/school-session.ts`                 | Creates the School A manager per run; `schoolTest`            |

Changed: `src/collections/Pages.ts` (two edit slots, `reviewStatus` ui field first),
`tests/e2e/admin-session.setup.ts` (also signs in the school manager),
`src/app/(payload)/admin/importMap.js` (regenerated), `package.json` (`@payloadcms/ui` 3.87.0,
exact).

### Who sees what

`sendsForApproval(user)` = has `school-manager` and not `district-admin`.

| Element in the page form          | `sendsForApproval` true                           | false                       |
| --------------------------------- | ------------------------------------------------- | --------------------------- |
| `PublishButton` slot              | "Send for approval" (`#action-send-for-approval`) | Payload's `PublishButton`   |
| `SaveDraftButton` slot (new page) | nothing                                           | Payload's `SaveDraftButton` |
| `reviewStatus` ui field           | shown, first in the form                          | condition false — absent    |
| Payload `.status` in the header   | `display: none`                                   | shown                       |

### The button

```
click
  -> useForm().submit  (client validation ON)
       POST   /api/pages?draft=true...        (new page)
       PATCH  /api/pages/:id?draft=true...    (existing)
       body: form data + { _status: 'draft', reviewState: 'submitted' }
  -> the write path in §4; applyReviewState decides the outcome
  -> Payload resets the form from the response -> reviewStatus re-renders
```

Never disabled: sending an unmodified page (already autosaved) is the normal case. A second press
on a `submitted` page keeps it `submitted` (§3).

### Status wording — `describeReview`

| `reviewState`          | Heading                         | Also                                                       |
| ---------------------- | ------------------------------- | ---------------------------------------------------------- |
| null, `editing`, other | Your changes save automatically | When you are ready, send them for approval.                |
| `submitted`            | Sent for approval on {Month D}  | Date in `America/New_York`; no date -> "Sent for approval" |
| `changes-requested`    | The district asked for changes  | The trimmed note, if any; "send it for approval again"     |

### Known gaps

- Payload's "more options" (⋯) button in the header has no accessible name (axe `button-name`,
  critical) for every role. The spec's axe check is scoped to `#action-send-for-approval` and
  `#review-status`, so it does not cover that button.
- The read-only `reviewState` / `reviewNote` sidebar fields still show for school managers,
  beside the status field.
- A school manager's new page is created by sending it; nothing autosaves before that (§5).

## 7. A school manager must have a school

`missingSchool(data, originalDoc)` in `src/access/user-school.ts`, run as a `beforeValidate` hook
on `users` (after the password check). Throws `ValidationError` on path `tenants` with
`NEEDS_SCHOOL`.

| Write                                                  | Result                         |
| ------------------------------------------------------ | ------------------------------ |
| roles include `school-manager`, no non-empty `tenant`  | refused                        |
| a field not sent is read from the stored document      | —                              |
| `district-admin` / `system-sync` / no roles, no school | allowed                        |
| any save on a manager STORED without a school          | refused until a school is sent |

Tests: `tests/unit/access/user-school.test.ts`, `tests/integration/user-school.test.ts`.

The isolation fixture `noTenantManager` (`tests/helpers/payload.ts`) is created with a school and
its `users_tenants` row deleted in SQL, so the access functions are still proven to fail closed on
a schoolless manager that predates the rule.

## 8. The school plane's home screen and tasks

### Files

| File                                       | Holds                                                                                         |
| ------------------------------------------ | --------------------------------------------------------------------------------------------- |
| `src/admin/SchoolPlane/school-plane.ts`    | `SCHOOL_TASKS`, `SCHOOL_PAGE_TYPES`, `checkNewPage`, `explainCreateError`, `submissionStatus` |
| `src/admin/SchoolPlane/school-data.ts`     | `listSchoolPages`, `listMySubmissions`, `listMySchools` (server reads)                        |
| `src/admin/SchoolPlane/SchoolHome.tsx`     | `views.dashboard`                                                                             |
| `src/admin/SchoolPlane/UpdatePageView.tsx` | `views.updatePage` at `/admin/update-page`                                                    |
| `src/admin/SchoolPlane/NewPageView.tsx`    | `views.newPage` at `/admin/new-page`; renders `NewPageForm`                                   |
| `src/admin/SchoolPlane/NewPageForm.tsx`    | The client form                                                                               |
| `tests/unit/admin/school-plane.test.ts`    | The pure decisions                                                                            |
| `tests/e2e/school-plane.spec.ts`           | The flows, both roles; axe on each view in both themes                                        |
| `tests/e2e/support/fixture-pages.ts`       | Throwaway pages + the axe helper, shared with `send-for-approval.spec.ts`                     |

Registered in `src/payload.config.ts` under `admin.components.views`.

### Routing by role

| Route                | `sendsForApproval` true       | false                        |
| -------------------- | ----------------------------- | ---------------------------- |
| `/admin`             | `SchoolHome` (`#school-home`) | Payload's `DefaultDashboard` |
| `/admin/update-page` | page list (`#update-page`)    | `redirect('/admin')`         |
| `/admin/new-page`    | new-page form (`#new-page`)   | `redirect('/admin')`         |

### Reads

All `payload.find` on `pages` run as the user (`overrideAccess: false`, `draft: true`), so the
access functions are the only tenant filter.

| Function            | Query                                                                                            |
| ------------------- | ------------------------------------------------------------------------------------------------ |
| `listSchoolPages`   | every readable page, by title, limit 200                                                         |
| `listMySubmissions` | `submittedBy = user` and `reviewState in (submitted, changes-requested)`, newest first, limit 20 |
| `listMySchools`     | the user's tenant ids -> names (`overrideAccess: true`, ids from the user)                       |

### Create

```
NewPageForm submit
  -> checkNewPage({ title, pageType, school, schools })   errors -> shown beside fields, focus first
  -> POST /api/pages?draft=true  { title, pageType, tenant, _status: 'draft' }
       slug derived by deriveSlugFromTitle; reviewState -> editing (applyReviewState)
  -> 2xx: router.push(/admin/collections/pages/:id)
  -> else: explainCreateError(body) in a role="alert" paragraph, focused
```

A school with one assignment is never asked for; with several, a radio group asks.

### Not here yet

- Tasks for posts, events, documents and photos join `SCHOOL_TASKS` with their modules (Phases 5–6).
- "Your recent submissions" lists only pending items; _Published_ needs the audit trail.
- Payload's own navigation (Pages, Users) still shows to school managers.
- The slug field stays editable on the page form for school managers.
- `uniqueSlugWithinParent` reads the `pages` table, so a slug changed by a later DRAFT save is not
  checked against siblings until it is published.

## 9. The district approval queue

### Files

| File                                             | Holds                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| `src/access/approval.ts`                         | `checkApproval`, `VersionToken` (pure)                                    |
| `src/collections/endpoints/approve-page.ts`      | `approvePage`, `latestVersion`, `approvePageEndpoint`, `APPROVE_MESSAGES` |
| `src/collections/hooks/revalidate-on-publish.ts` | `makeRevalidateOnPublish`, `tenantSitePath`, `tenantHostname`             |
| `src/admin/Approvals/page-diff.ts`               | `diffPage` (pure)                                                         |
| `src/lib/queue-age.ts`                           | `describeWait`, `businessDaysBetween`, `OVERDUE_BUSINESS_DAYS = 3`        |
| `src/admin/Approvals/request-changes.ts`         | `checkNote` (pure)                                                        |
| `src/admin/Approvals/queue-data.ts`              | `loadQueue` (`countWaiting` removed — `docs/phases/05` §18)               |
| `src/admin/Approvals/ApprovalsView.tsx`          | `views.approvals` at `/admin/approvals`                                   |
| `src/admin/Approvals/ApprovalItem.tsx`           | One item: diff, approve, request changes                                  |
| `src/admin/Approvals/PageDiffView.tsx`           | Renders a `PageDiff`                                                      |
| ~~`src/admin/Approvals/WaitingBanner.tsx`~~      | replaced by the dashboard's Approvals panel (`docs/phases/05` §18)        |
| `src/admin/Approvals/ApprovalsNavLink.tsx`       | `afterNavLinks` — "Approvals", district only                              |

Tests: `tests/unit/access/approval.test.ts`, `tests/unit/admin/{page-diff,request-changes}.test.ts`, `tests/unit/lib/queue-age.test.ts`,
`tests/unit/access/revalidate-on-publish.test.ts`, `tests/integration/approve-page.test.ts`,
`tests/e2e/approval-queue.spec.ts`.

Changed: `src/collections/Pages.ts` (`afterChange`, `endpoints`), `src/payload.config.ts` (view,
`beforeDashboard`, `afterNavLinks`), `src/admin/SchoolPlane/NewPageForm.tsx` (focus in an effect).

### Load

```
ApprovalsView (district only; else redirect /admin)
  -> loadQueue(req)
       find pages  reviewState = submitted, draft: true, sort submittedAt, limit 50, as the user
       per page:  latestVersion()            findVersions parent = id, sort -updatedAt, limit 1
                  findByID draft: false      the main row; live iff _status = published
                                             (disableErrors: a page deleted mid-load is skipped)
       names:     tenants, users (submittedBy), parent pages — one find each
  -> QueueItem { title, school, submitter, wait, diff = diffPage(live, version), token }
```

### Approve

```
ApprovalItem "Approve and publish"
  -> POST /api/pages/:id/approve   body = token { versionId, updatedAt }
  -> approvePage(req, id, token)
       not district-admin            -> 403 forbidden   (before any read)
       latestVersion() missing       -> 404 not-found
       checkApproval:
         reviewState != submitted    -> 409 not-waiting
         token != latest (id AND updatedAt) -> 409 changed
       payload.update(id, { ...version content, _status: 'published' }, as the reviewer)
         -> pagesUpdateAccess, publishGate, applyReviewState (clears), revalidateOnPublish
  -> 200 { ok: true }
```

`updatedAt` is in the token because autosave rewrites the latest version in place (same id).

### Request changes

`checkNote` in the browser, then `PATCH /api/pages/:id?draft=true { reviewState: 'changes-requested',
reviewNote }` — the transition in §3.

### Revalidation

`afterChange` on `pages`: when `doc._status === 'published'`, `revalidatePath('/sites/{hostname}',
'layout')` for the owning tenant. Draft saves do nothing. Errors are logged and never fail the
write; "static generation store missing" (outside Next) logs at debug.

### Diff

| Field              | Label                         | Shown as                                    |
| ------------------ | ----------------------------- | ------------------------------------------- |
| `title`            | Title                         | text                                        |
| `slug`             | Address                       | `/slug`                                     |
| `pageType`         | Page type                     | option label                                |
| `visibility`       | Who can see it                | Anyone / Staff only                         |
| `parent`           | Placed under                  | parent title, or Top of the site            |
| `meta.title`       | Title in search results       | text                                        |
| `meta.description` | Description in search results | text                                        |
| `body`             | —                             | block LCS: added / removed, unchanged count |

A never-published page diffs as new: the first five always, `meta` when set, every body block added.

### Not here yet

- Emails: submitter on outcome in §11; district digest and overdue alert in §12.
- Cloudflare purge on publish (`09` §4.2).
- The queue lists `pages` only; posts and events join with their modules.

## 10. The Publish slot on a waiting page

`publishControlFor(user, reviewState)` in `src/admin/SendForApproval/review-status.ts` decides what
`SendForApprovalButton` renders in Payload's `PublishButton` slot.

| User                           | `reviewState` | Renders                                                                 |
| ------------------------------ | ------------- | ----------------------------------------------------------------------- |
| school manager                 | any           | "Send for approval"                                                     |
| district admin (or both roles) | `submitted`   | link "Review in the approval queue" -> `/admin/approvals#approval-{id}` |
| district admin                 | anything else | Payload's `PublishButton`                                               |
| anyone else                    | any           | Payload's `PublishButton` (renders nothing without permission)          |

`reviewState` is read from the form, so the control follows the page as it is loaded.

When the queue link is present, `send-for-approval.css` also hides Payload's "Revert to published"
(`#action-revert-to-published`): reverting would replace the school's submission (`04` §4.4).

Each queue item is an `<article id="approval-{id}" tabindex="-1">`, the link's target.

UI only. A district admin's direct REST publish is not version-checked; the queue's endpoint is.

## 11. The submitter's email on approve or request changes

### Files

| File                                              | Holds                                                                              |
| ------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `src/lib/review-emails.ts`                        | `reviewOutcome`, `outcomeEmail`, `publicUrlFor` (pure)                             |
| `src/collections/hooks/notify-review-outcome.ts`  | `makeNotifyReviewOutcome` + `userEmail`, `schoolOf`, `pagePath`, `sendWithPayload` |
| `tests/unit/lib/review-emails.test.ts`            | The pure parts                                                                     |
| `tests/unit/access/notify-review-outcome.test.ts` | The hook with injected collaborators                                               |
| `tests/integration/review-emails.test.ts`         | Inside real Payload, `payload.sendEmail` spied                                     |

Changed: `src/collections/Pages.ts` (second `afterChange`), `src/payload.config.ts` (`email`),
`package.json` (`@payloadcms/email-resend` 3.87.0, exact), `.env.example`, `playwright.config.ts`
and `tests/setup/env.ts` (force `RESEND_API_KEY` empty).

### When it sends

`reviewOutcome(previousDoc, doc)`:

| `previousDoc.reviewState` | `doc`                                    | Outcome             |
| ------------------------- | ---------------------------------------- | ------------------- |
| `submitted`               | `_status: published`, `reviewState` null | `approved`          |
| `submitted`               | `reviewState: changes-requested`         | `changes-requested` |
| anything else             | anything                                 | none — no email     |

Recipient: the user in `previousDoc.submittedBy` (an approval clears it on `doc`).

### What it sends

| Outcome             | Subject                      | Link                                                                     |
| ------------------- | ---------------------------- | ------------------------------------------------------------------------ |
| `approved`          | `Your page is live: {title}` | `publicUrlFor(NEXT_PUBLIC_SERVER_URL, school hostname, page path)`       |
| `changes-requested` | `Changes needed: {title}`    | `{NEXT_PUBLIC_SERVER_URL}/admin/collections/pages/{id}`; the note quoted |

Plain text and HTML; title and note HTML-escaped, line breaks stripped from the subject.

### Delivery

`payload.sendEmail` -> `resendAdapter` when `RESEND_API_KEY` is set; otherwise Payload has no
adapter and logs the message. From: `RESEND_FROM_ADDRESS`, default `onboarding@resend.dev` (Resend
delivers that only to the account owner). Failures are logged; the write still succeeds.

The adapter also carries Payload's forgot-password email.

## 12. The district digest and overdue alert

### Files

| File                                        | Holds                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/lib/district-digest.ts`                | `isDigestTime`, `newlyOverdue`, `digestEmail`, `overdueAlertEmail`, `districtMail`, `DIGEST_HOUR = 7` (pure) |
| `src/jobs/district-digest.ts`               | `districtDigestTask` (Payload task `districtDigest`), `runDistrictDigest`                                    |
| `src/instrumentation.ts`                    | `register()`: `getPayload({ config, cron: true })` at server start, Node runtime only                        |
| `tests/unit/lib/district-digest.test.ts`    | The pure parts                                                                                               |
| `tests/integration/district-digest.test.ts` | Inside real Payload, `payload.sendEmail` spied; through `payload.jobs.queue` + `run`                         |

Changed: `src/payload.config.ts` (`jobs`), `src/lib/queue-age.ts` (moved from
`src/admin/Approvals/`; now exports `DISTRICT_TIME_ZONE`), `src/lib/review-emails.ts` (exports
`emailDocument`, `escapeHtml`, `oneLine`, `SIGN_OFF`), `tests/integration/tenant-isolation.test.ts`
(the jobs queue is district-only).

### Schedule

| Setting                  | Value                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Task schedule            | `0 * * * *` on queue `default` — hourly, server clock                                                                    |
| `jobs.autoRun`           | `SCHEDULE_CRON` (`*/5 * * * *`, `src/lib/schedule-step.ts`) — queues each task's next scheduled run and runs what is due |
| Crons start              | first `getPayload({ cron: true })` — `src/instrumentation.ts`, or an admin request                                       |
| Time the task decides by | `job.waitUntil` (the hour it was scheduled for), else now                                                                |
| `retries`                | 0                                                                                                                        |

`districtMail({ pages, at, timeZone: DISTRICT_TIME_ZONE, queueUrl })`:

| `at` (district time)              | Sends                          |
| --------------------------------- | ------------------------------ |
| not a weekday, or hour is not 7   | nothing                        |
| 7am weekday, nothing waiting      | nothing                        |
| 7am weekday, pages waiting        | digest                         |
| 7am weekday, a page newly overdue | digest, then the overdue alert |

Newly overdue: `describeWait(sentAt, at).overdue` and not `describeWait(sentAt, at - 24h).overdue`.

### Reads

As the platform (`overrideAccess: true`):

- `pages`, `draft: true`, `reviewState = submitted`, sorted by `submittedAt`, unpaginated
- `tenants` by id, for school names
- `users` with `roles` in `[district-admin]` — the recipients

### What it sends

| Email  | Subject                                                    | Body                                             |
| ------ | ---------------------------------------------------------- | ------------------------------------------------ |
| digest | `{n} page(s) waiting for approval`, `({k} overdue)` if any | each page: title — school — wait label (overdue) |
| alert  | `Overdue: {n} page(s) waiting more than 3 school days`     | each newly overdue page: title — school — wait   |

Both link to `{NEXT_PUBLIC_SERVER_URL}/admin/approvals`. One message per admin per email; a
failed send is logged and the loop continues.

### Access

| Surface                                       | Allowed        |
| --------------------------------------------- | -------------- |
| `jobs.access.run` / `queue` / `cancel`        | district admin |
| `payload-jobs` read                           | district admin |
| `payload-jobs` create / update / delete (API) | nobody         |

The runner writes the table with access bypassed.

---

## 13. Auto-approval grants

### Files

| File                                      | Holds                                                                                                                         |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `src/access/auto-approval.ts`             | `GRANT_SCOPES`, `AUTO_APPROVAL_RULES`, `grantsOf`, `applicableScopes`, `decideAutoApproval` (pure)                            |
| `src/admin/Grants/GrantScopesField.tsx`   | `users.autoApprove` rendered as a fieldset of native checkboxes                                                               |
| `src/admin/Grants/GrantsPanel.tsx`        | Dashboard panel (`beforeDashboard`, after the waiting banner), district admins only                                           |
| `src/admin/Grants/grant-data.ts`          | `findGrantHolders` — `users` where `autoApprove` in the known scopes, read as the viewer                                      |
| `src/admin/Grants/grants.ts`              | `grantRows` — one row per holder: name, else email, else `User {id}`; scopes as labels; sorted (pure)                         |
| `tests/unit/access/auto-approval.test.ts` | The boundary, against a synthetic rule table; the real table's `pages` entry                                                  |
| `tests/unit/admin/grants.test.ts`         | `grantRows`                                                                                                                   |
| `tests/integration/auto-approval.test.ts` | A manager holding every grant still queues a page; only the district issues a grant; `findGrantHolders`                       |
| `tests/e2e/auto-approval-grants.spec.ts`  | Grant → dashboard → revoke through the admin; axe on the field and the panel, both themes. Serial: the tests share one holder |

Changed: `src/collections/Users.ts` (`autoApprove` options from `GRANT_SCOPES`, custom Field
component), `src/access/types.ts` (`AuthUser.autoApprove`), `src/payload.config.ts`
(`beforeDashboard`). The stored shape is unchanged — `select hasMany`, table `users_auto_approve` —
so there is no migration.

### `decideAutoApproval({ user, change, rules? })`

`change = { collection, isCreate, changedFields, requiresTranslationReview }`. Checked in order;
the first match queues:

| Check                                                          | Reason                 |
| -------------------------------------------------------------- | ---------------------- |
| user is not a school manager                                   | `not-a-school-manager` |
| no known scope held that the collection defines                | `no-grant`             |
| `requiresTranslationReview`                                    | `translation-review`   |
| `isCreate` and the collection's `createAllowed` is false       | `new-document`         |
| any changed field is in the collection's `neverFields`         | `never-field`          |
| no changed fields                                              | `nothing-changed`      |
| no held scope's `permits(change)` is true for the WHOLE change | `outside-every-scope`  |

Otherwise `{ approve: true, scope }`. A `permits` that throws counts as false. `grantsOf` keeps
only strings in `GRANT_SCOPES`, once each; anything else in the field grants nothing.

### The rule table

| Collection | `neverFields`                                                | `createAllowed` | Scopes |
| ---------- | ------------------------------------------------------------ | --------------- | ------ |
| `pages`    | `body`, `layout`, `pageType`, `parent`, `visibility`, `meta` | false           | none   |

A unit test fails if a `richText`, `upload` or `blocks` field is added to `Pages` without joining
`neverFields`.

### Not here yet

- **Nothing calls `decideAutoApproval` on a write.** No collection has a scope, so every send
  queues through the review-state hook unchanged. Posts (`posts.routine`) and events
  (`events.schedule`) add their rules and the call in Phase 5, with the publish-on-behalf path:
  published as the submitter, audited, flagged as auto-approved.
- Grant changes are not audited, and there is no 30-day post-hoc review list: both need the
  audit trail.

---

## 14. Page history is district-only

Jason, 2026-10-27: a school manager sees no version history and restores nothing.

### Files

| File                                         | Holds                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `src/access/pages.ts`                        | `canUsePageHistory` (district admin), `pagesReadVersionsAccess` (boolean)                   |
| `src/collections/hooks/page-history.ts`      | `restoreIsDistrictOnly` — `beforeOperation`, refuses `restoreVersion`                       |
| `tests/unit/access/pages.test.ts`            | `canUsePageHistory`, `pagesReadVersionsAccess`                                              |
| `tests/unit/access/page-history.test.ts`     | `restoreIsDistrictOnly` by role, operation and `overrideAccess`                             |
| `tests/integration/tenant-isolation.test.ts` | "page history is district-only" — Local API, a school's OWN page                            |
| `tests/e2e/page-history.spec.ts`             | No Versions tab for a school; REST list → 403, REST restore refused; district keeps the tab |

Changed: `src/collections/Pages.ts` (`access.readVersions`, `hooks.beforeOperation`).

### Who may

| Operation                                                           | District admin | School manager | Sync | Anonymous |
| ------------------------------------------------------------------- | -------------- | -------------- | ---- | --------- |
| `findVersions`, `findVersionByID`, `countVersions` (`readVersions`) | yes            | no             | no   | no        |
| `restoreVersion` (hook; Payload itself checks `update`)             | yes            | no             | no   | no        |
| `findByID` / `find` with `draft: true` (`read`)                     | unchanged      | unchanged      | —    | —         |

`overrideAccess: true` (the Local API default) skips the hook. Before this, Payload's
`readVersions` default was any signed-in user (narrowed to their schools by the tenant plugin),
and `restoreVersion` checked only `update` — so a school manager could restore any past version
of their own page, the published one included, as a draft.

GraphQL (`versionsPages`, `restoreVersionPage`) is refused the same way —
`tests/integration/graphql.test.ts`.

---

## 15. GraphQL

`/api/graphql` did not build its schema before this: `users.autoApprove` values were
`events:schedule` / `posts:routine`, and Payload 3.87's `formatName`
(`@payloadcms/graphql/dist/utilities/formatName.js`) rewrites `. - / + , ( ) ' [ ]` and spaces but
not `:`. Every request failed with `Names must only contain [_a-zA-Z0-9]`.

| Scope (stored)    | GraphQL enum value |
| ----------------- | ------------------ |
| `events.schedule` | `events_schedule`  |
| `posts.routine`   | `posts_routine`    |

Postgres enum `enum_users_auto_approve` carries the stored values. No migrations exist yet (push
mode outside production); a local database from before this change needs
`ALTER TYPE enum_users_auto_approve RENAME VALUE 'events:schedule' TO 'events.schedule'` (and
the same for `posts:routine`), which keeps existing grant rows.

### `tests/integration/graphql.test.ts`

Calls `GRAPHQL_POST(config)` from `@payloadcms/next/routes` with real `Request`s and a JWT from
`payload.login`, against `dd2_test`. A refusal must carry Payload's Forbidden message, so a
malformed query cannot pass as one.

| Case                                                        | Expected                   |
| ----------------------------------------------------------- | -------------------------- |
| `{ __typename }`                                            | `Query`                    |
| school manager: `updatePage` own draft `_status: published` | Forbidden; still draft     |
| school manager: `createPage` with `_status: published`      | Forbidden; nothing created |
| school manager: `updatePage` own draft, `draft: true`       | saved                      |
| school manager: `Pages` where tenant = other school         | `docs: []`                 |
| school manager: `updatePage` other school's page            | Forbidden; unchanged       |
| anonymous: `Pages(draft: true)`                             | published only             |
| school manager: `versionsPages`, `restoreVersionPage`       | Forbidden                  |
| district admin: `versionsPages`                             | answered                   |
| school manager: `updateUser` self `autoApprove`             | Forbidden; still `[]`      |

---

## 16. Which district admins get the district's mail

Jason, 2026-10-23: the district chooses which admins are emailed; every admin keeps the same
rights.

### Files

| File                                         | Holds                                                                                       |
| -------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `src/collections/Users.ts`                   | `receivesAlerts` — checkbox, default `true`, update district-only, shown on district admins |
| `src/lib/district-digest.ts`                 | `alertRecipients(admins)` → `{ to, fallback }` (pure)                                       |
| `src/jobs/district-digest.ts`                | `recipients(req)` — district admins through `alertRecipients`; logs a warning on fallback   |
| `tests/unit/lib/district-digest.test.ts`     | `alertRecipients`                                                                           |
| `tests/integration/district-digest.test.ts`  | Default on; opted-out admin not mailed; everyone opted out → everyone mailed + warning      |
| `tests/integration/tenant-isolation.test.ts` | A school manager cannot change anyone's `receivesAlerts`                                    |
| `tests/e2e/alert-recipients.spec.ts`         | On a district admin's form, checked; absent on a school manager's; axe, both themes         |

### `alertRecipients`

| Admins                               | `to`                      | `fallback` |
| ------------------------------------ | ------------------------- | ---------- |
| some with `receivesAlerts !== false` | those, trimmed, once each | false      |
| all with `receivesAlerts === false`  | every admin with an email | true       |
| none with a usable email             | `[]`                      | false      |

`null` or missing counts as opted in. Applies to the digest and the overdue alert (§12); later
district alerts read the same field. Database: `users.receives_alerts boolean DEFAULT true`, so
existing rows read `true` (a local database from before this needs that column added).

---

## 17. The Phase 4 exit check

### Files

| File                                 | Holds                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------------------------ |
| `tests/e2e/phase-4-exit.spec.ts`     | The exit criterion as one journey, keyboard only on both planes; logs approve-to-live time |
| `tests/e2e/admin-planes-axe.spec.ts` | Whole-screen axe, both themes — the screens that pass                                      |
| `tests/e2e/support/site-url.ts`      | `siteUrl(baseURL, hostname, path)` — a tenant URL on the port under test                   |

Changed: `approval-queue.spec.ts`, `send-for-approval.spec.ts` and `page-autosave.spec.ts` built
public URLs on a hard-coded `:3000`; under `PORT=3100` they checked whatever else listened there.

### The journey (`phase-4-exit.spec.ts`)

Tab / Shift+Tab / Enter / Space / typing only; each control asserts `:focus-visible` with an
outline or box-shadow when reached.

1. School manager: `/admin` → "Add a page" → title, "General page", "Create the page".
2. Page form → "Send for approval" → status "Sent for approval on …".
3. School's session: `PATCH /api/pages/:id { _status: published }` → 403; stored draft, `submitted`.
4. Public URL → 404.
5. District admin: `/admin` → "Open the approval queue" → the page's article, title row in the diff.
6. "Approve and publish" (one Enter) → status "Published", focused.
7. Public URL → 200 with the title within 15 s. Measured locally: 159 ms (annotation
   `approve-to-live`).

### Whole-screen axe — state on 2026-10-27

| Screen                           | Light | Dark |
| -------------------------------- | ----- | ---- |
| School: home                     | pass  | pass |
| School: update a page            | pass  | pass |
| School: add a page               | pass  | pass |
| District: approval queue         | pass  | pass |
| School + district: the page form | FAIL  | FAIL |
| District: dashboard              | FAIL  | FAIL |
| District: pages list, users list | FAIL  | FAIL |

Every failure is Payload's markup, not a DD2 component:

| Rule                    | Element                                                                                                   | Screens                |
| ----------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------- |
| `label`                 | react-select input (`pageType`, `visibility`, `parent`; the tenant filter `.dashboard-breadcrumb-select`) | page form, dashboard   |
| `aria-hidden-focus`     | react-select `.dropdown-indicator` / `.clear-indicator` — `aria-hidden` but focusable                     | page form, dashboard   |
| `aria-input-field-name` | Lexical `.ContentEditable__root` (`role="textbox"`, no name)                                              | page form              |
| `button-name`           | Lexical toolbar `.toolbar-popup__button-bold` / `-italic` / `-link`                                       | page form              |
| `button-name`           | doc controls "⋯" `.popup-button`                                                                          | page form              |
| `color-contrast`        | Lexical `.LexicalEditorTheme__placeholder`                                                                | page form (light)      |
| `label`                 | `publishAt` date picker input                                                                             | page form              |
| `list`                  | `.doc-tabs__tabs` holds non-`li` children                                                                 | page form              |
| `label`                 | list-view row select checkbox, `aria-label=""`                                                            | pages list, users list |
| `button-name`           | list-view pagination `.clickable-arrow`                                                                   | pages list             |

Fixed in §18; every screen above now passes.

---

## 18. Repairing Payload's admin markup

Jason, 2026-10-27: swap the fields we own, repair the rest in place, report it upstream.

### Files

| File                                    | Holds                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| `src/admin/A11yPatch/repairs.ts`        | `repairAdminA11y(root)` — attribute-only repairs, idempotent, never overwrites a name |
| `src/admin/A11yPatch/A11yPatch.tsx`     | `admin.components.providers` — runs it on mount and per frame on child-list mutations |
| `src/app/(payload)/admin-overrides.css` | `.LexicalEditorTheme__placeholder` → `--theme-elevation-800`                          |
| `tests/unit/admin/a11y-patch.test.ts`   | Each repair against fixtures cut from Payload 3.87's markup (jsdom)                   |
| `tests/e2e/admin-planes-axe.spec.ts`    | All screens in §17, both themes; repaired screens wait for a repaired attribute first |

Changed: `src/collections/Pages.ts` — `pageType` and `visibility` are `radio` (same Postgres enums,
same generated types; GraphQL input is now `String`, not an enum).

### `repairAdminA11y`

| Element                                                                    | Repair                                                                                     |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `.doc-controls .popup-button` with no text                                 | `aria-label="More actions"`                                                                |
| `button.toolbar-popup__button[data-button-key]`                            | `aria-label` from the key (`inlineCode` → "Inline code")                                   |
| `.clickable-arrow--left` / `--right`                                       | "Previous page" / "Next page"                                                              |
| react-select combobox, date-picker input, Lexical `.ContentEditable__root` | `aria-label` = the enclosing `.field-type`'s `label.field-label` text, `.required` removed |
| `.dashboard-breadcrumb-select` combobox                                    | "Choose a view"                                                                            |
| `tr .select-row input[type=checkbox]`                                      | "Select {row's first link text}", else "Select row"                                        |
| `.rs__indicators [aria-hidden="true"]`                                     | `tabindex="-1"`                                                                            |
| `ul.doc-tabs__tabs` with non-`li` children                                 | `role="none"`                                                                              |

An element that already has a non-empty `aria-label` or an `aria-labelledby` is left alone.

### Removing a repair

Each row above is a Payload bug to report upstream. When a Payload bump fixes one, delete its
repair and its unit test; the whole-screen spec proves the screen still passes.

---

## 19. Close-out

### Exit criterion (`05`)

| Clause                                                    | Where it is proven                                                                          |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| A school manager creates a page and sends it for approval | `tests/e2e/phase-4-exit.spec.ts` (keyboard only)                                            |
| … and cannot publish by any route                         | `tenant-isolation.test.ts` (Local API, bulk), `graphql.test.ts`, the journey's REST attempt |
| The district approves from a diff in one click            | `phase-4-exit.spec.ts`, `approval-queue.spec.ts`                                            |
| … and it goes live within seconds                         | `phase-4-exit.spec.ts` — 159 ms locally (`approve-to-live` annotation)                      |

### Definition of done (`05`)

| Item                                         | State                                                                                                                                                    |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types; unit, integration, e2e                | Green at #40: vitest 1213, e2e 121 (one local-only failure, below)                                                                                       |
| Zero critical/serious axe — public and admin | Component gate (LTR + RTL); whole-screen admin, both planes, both themes (§17–§18)                                                                       |
| RTL for new layout                           | Admin CSS is logical-properties only (stylelint). The admin is English-only — no Payload `i18n` is configured — so there is no RTL admin render to check |
| Isolation tests                              | Green; extended to page history (§14), auto-approval grants (§13), alert settings (§16)                                                                  |
| New surfaces against `07`                    | Automated axe + keyboard-only journey. The screen-reader smoke test (`04` §6) is a manual release check — not yet run                                    |
| Content-access boundary lint                 | Green                                                                                                                                                    |
| ADRs and docs                                | ADR-16 (`02` §12) for §18; this document; `CLAUDE.md` status                                                                                             |
| Add-on register (`01` §4.4)                  | Reviewed 2026-10-27: nothing requested, nothing a year unrequested — none marked dead                                                                    |
| Behind preview until acceptance              | Nothing is deployed; applies from the pilot (Phase 9)                                                                                                    |

### Carried forward

| Item                                                                                          | Where it lands / who decides                                                                                                                                                  |
| --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Audit trail** (`04` §8): submit, approve, request changes, auto-approve, publish, delete    | **First item of Phase 5** (`05`; Jason, 2026-10-27). Needed before any grant can act, for "Published" in the school's recent submissions (§8), and for grant governance (§13) |
| Auto-approval acting on an approve: publish on the submitter's behalf                         | Phase 5, with the first scope (§13)                                                                                                                                           |
| `04` §9.3 "every submission queues, for each content type"                                    | Pages proven; posts and events in Phase 5                                                                                                                                     |
| `04` §9.1 unaided task completion by real DD2 staff; §9.4 approval time tracked               | Pilot and after cutover (Phases 9–10)                                                                                                                                         |
| `04` §9.7 emergency alert in under 60 s                                                       | Phase 5, alerts module                                                                                                                                                        |
| `requiresTranslationReview` pending set on the district dashboard (`04` §7)                   | Phase 7                                                                                                                                                                       |
| School tasks for posts, events, documents, photos (§8)                                        | Phases 5–6, with their modules                                                                                                                                                |
| Cloudflare purge on publish (§9)                                                              | With the hosting work (`09` §4.2)                                                                                                                                             |
| Screen-reader smoke test of the school task forms and the queue (`04` §6)                     | Manual release check; Phase 8 AT audit                                                                                                                                        |
| Upstream Payload issues for each `A11yPatch` repair (§18)                                     | Not filed — posting is Jason's call                                                                                                                                           |
| Payload's own navigation (Pages, Users) shown to school managers; slug editable for them (§8) | Open                                                                                                                                                                          |
| A district admin's REST publish is not version-checked (§10)                                  | Open; UI routes through the queue                                                                                                                                             |
| A slug changed in a later draft is not sibling-checked until publish (§8)                     | Open                                                                                                                                                                          |
| `settings-fields.spec.ts` fails against a local database that already holds district settings | Local only; CI's database is empty                                                                                                                                            |

Not carried: normalising a tenant hostname saved with a port (`shs.localhost:3000`) — dropped by
Jason, 2026-10-27.

---

## 20. Site task forms — slice 1A: a school's administrators (2026-12-11)

The first SITE TASK FORM (Jason, 2026-12-10/11; named 2026-12-16 — the overview and the terms are
`docs/site-task-forms.md`): structured records a manager changes through a
form, shown on the site by a section, through the same approval as pages. This part is the record,
its access and its approval; the manager's form (1B) and the public section (1C) follow.

| Piece                                                 | Does                                                                                                                                                                                     |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `school-leaders` (`src/collections/SchoolLeaders.ts`) | ONE list per school (`isGlobal` in `payload.config.ts` → unique `tenant`); `leaders[]`: name, title, otherTitle, photo (library image), email; drafts + autosave; the four review fields |
| `src/access/school-leaders.ts`                        | `posts`' rules: scoped read is a constraint; anonymous reads published only; a manager never publishes; delete and history district-only                                                 |
| `src/lib/school-leaders.ts`                           | `LEADER_TITLES` (Principal, Assistant principal — repeatable — and Other) and `leaderTitle` (Other → the typed title)                                                                    |
| Hooks                                                 | `publishGate` → `applyReviewState` (before); `auditChange`, `revalidateOwnSite`, `makeNotifyReviewOutcome` with `titleFor: 'Administrators'` (after)                                     |
| `ReviewedCollection`                                  | + `'school-leaders'`: the approve endpoint, `latestVersion`, the queue (`REVIEWED`, noun "list of administrators"), its filter, `DocumentReview`                                         |
| `diffLeaders` (`page-diff.ts`)                        | One line per person — title as the kind, name as the summary — added / removed / changed (which parts) / moved, by row id                                                                |
| `district-digest` job                                 | Reads waiting lists too, as "Administrators — School"                                                                                                                                    |
| Admin menu                                            | Hidden from school managers (`admin.hidden`); they get the task form (1B)                                                                                                                |

**Admin placement (Jason, 2026-12-11):** labelled **Add manually**, under **Staff directory** beside
Staff and Staff groups; the queue and emails still say "Administrators". Its list address asks
"Which site's administrators?" first (`SITE_RECORDS.leaders` in `site-records.ts`, the redirect in
`next.config.mjs`), as Menus and Site settings do — never opening whichever site the tenant box last
held.

No auto-approval: grants cover pages and announcements (rule 8). Tests:
`tests/unit/access/school-leaders.test.ts`, `tests/unit/admin/leaders-diff.test.ts`, the
`school-leaders` block of `tests/integration/tenant-isolation.test.ts` (invariants 1, 2, 4, 5, one
list per school, and send → approve the version seen), and `tests/integration/district-digest.test.ts`.

### Slice 1B — the manager's form and the per-site switch (2026-12-11)

| Piece                                                     | Does                                                                                                                                                             |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/school-forms.ts`                                 | `SCHOOL_FORMS` (today: administrators → task "Update administrators", `/admin/update-administrators`); `formsTurnedOn(settings)`; `schoolTasksFor`; `allFormsOn` |
| `settings.forms` ("Forms for this site")                  | One checkbox per form, plus "Select all" (`src/admin/SiteForms/SelectAllForms.tsx`, dispatches each box true); district-only like all settings                   |
| `SchoolHome`                                              | Tasks = `schoolTasksFor(formsOfSchool(...))` — a form's task only when the manager's site has it on                                                              |
| `UpdateAdministratorsView` + `updateAdministratorsTarget` | Manager with the form on → their school's list (made empty first, as the manager, when none); form off / no school → home; district → "Which site?"              |
| `school-leaders` form                                     | Save controls in the bottom save bar for everyone (`SaveBar`): Send for approval for managers, Publish / review link for the district                            |
| `listMySubmissions`                                       | Includes a waiting list of administrators, titled "Administrators"                                                                                               |
| `deferSectionValidation`                                  | An array marked `custom.deferValidation` (the leaders) is checked like a section: no errors while editing or on autosave, full check on send/publish             |

**The manager's form (Jason, 2026-12-11):** headed "Administrators — School" (`title`, written from
the school's name by a field hook, `leadersListTitle`; `useAsTitle`); breadcrumb just "Administrators"
(`LeadersStepNav`); no API tab (`views.edit.api.tab.condition`, district only); no Approval radios
(`reviewState` condition) — the box above the list says where it stands. The district's view is
unchanged.

NOT the plugin's one-per-site REDIRECT (`withoutGlobalViewRedirect`, `src/lib/global-view-redirect.ts`,
after the plugins): it looks for the site's record without drafts, so a list still waiting for
approval was missed, a second refused, and the manager sent home. The unique tenant stays.

NOT `admin.hidden` for managers: Payload refuses a hidden collection's document view, which the task
opens. Their side menu draws no collection groups (`ActionNav`), and the list address sends them home
via the chooser. Locked by `tests/unit/admin/school-forms.test.ts`,
`tests/unit/admin/update-administrators.test.ts`, `tests/unit/defer-section-validation.test.ts` and
`tests/e2e/school-forms.spec.ts` (form off → no task; on → open, add, send; Select all; axe).

### Slice 1C — the public "School leaders" section (2026-12-11)

| Piece                                                         | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `schoolLeadersBlock` (`src/collections/blocks/index.ts`)      | A section with only a heading; district only (not in `SCHOOL_BLOCKS` — Jason, 2026-12-11)                                                                                                                                                                                                                                                                                                                                                                                      |
| `toSchoolLeaders` mapper (`blocks.ts`) → `SchoolLeadersBlock` | `{ kind: 'schoolLeaders', id, heading }`                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `listSchoolLeaders` (`src/content/school-leaders.ts`)         | The site's list, `_status: published` only (a waiting change lives in versions), photos via `getImageAsset`; pure half `school-leaders-mapper.ts`                                                                                                                                                                                                                                                                                                                              |
| `toSchoolLeaders` (`school-leaders-mapper.ts`)                | Order kept; title via `leaderTitle`; photo alt = the person's name; bad email / missing photo left off; `featured` = Principal                                                                                                                                                                                                                                                                                                                                                 |
| `resolvePageBlocks`                                           | `schoolLeaders` → `ResolvedSchoolLeadersBlock` with `leaders`; none → the block goes                                                                                                                                                                                                                                                                                                                                                                                           |
| `SchoolLeaders` component (`src/blocks/SchoolLeaders/`)       | Featured (principal) row first, slightly larger photo and name; the rest below; people are list items, the block's heading the only one. MINIMAL look for now (Jason, 2026-12-14): rectangular photos (11.25rem; principal 14rem), text 18px+, cards start-aligned, the section as wide as a four-across staff list so the two line up. "Show each email as" (`emailDisplay`): the full address (default), a link on the name, or an icon — name and icon named "Email <name>" |
| Translation / queue                                           | Heading translated, names and titles not (`08` §9); the queue calls it "School leaders"                                                                                                                                                                                                                                                                                                                                                                                        |

An approve revalidates the site (`revalidateOwnSite` on `school-leaders`), so the section updates in
seconds. Tests: `tests/unit/content/school-leaders.test.ts`, `tests/unit/blocks.test.ts`, the
`listSchoolLeaders` case in `tests/integration/content-layer.test.ts`, and the
`Blocks/SchoolLeaders` stories under the component axe gate.

## 21. Site task forms — the State Report Card (Jason, 2026-12-15)

The second form: "Update state report card". A school gives the address of its page on the state's
site; the district can open any school's ("Site" → State report cards → "Which school's?").

| Piece                                           | Does                                                                                                                                                                                                                          |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `schoolForm` (`src/collections/school-form.ts`) | What every task form's collection has: one record per school, drafts, publish gate, review state, audit, outcome email, approve endpoint, heading, save bar. `SchoolLeaders` and `ReportCards` are their own fields and words |
| `SCHOOL_FORMS` (`src/lib/school-forms.ts`)      | Each form's box, task, collection and "Which site?"; `schoolFormTitle` names its record in the queue, emails, digest and the manager's list                                                                                   |
| `schoolFormTarget`, `SchoolFormView`            | Where a form's address takes a manager or the district (was `updateAdministratorsTarget`)                                                                                                                                     |
| `ReportCards` (`report-cards`)                  | One field, `url`                                                                                                                                                                                                              |
| `toReportCardHref` (`src/lib/report-card.ts`)   | A web address, given `https://` if copied without it; anything else is none                                                                                                                                                   |
| `sendRefusal`                                   | Says what is missing before the send dialog opens                                                                                                                                                                             |
| `diffReportCard`                                | The queue: the old address and the new                                                                                                                                                                                        |
| `getReportCard` (`src/content/report-card.ts`)  | The APPROVED address of this site only: the last link on the School card (`getSchoolCard`), and first in a school's footer Resources (`SiteFrame`)                                                                            |

Both links open in a new window, and say so (Jason, 2026-12-15): the card is the state's site.

Deleting a site removes its task forms' records with its settings (`tenant-delete.ts`).

Tests: `tests/unit/lib/report-card.test.ts`, `tests/unit/admin/school-form-target.test.ts`,
`school-forms`, `site-records`, `page-diff`, `send-for-approval`; `tests/integration/tenant-isolation.test.ts`
(every invariant), `content-layer.test.ts` (approved only, this site only); `tests/e2e/school-forms.spec.ts`.

## 22. Site task forms — contact information (Jason, 2026-12-15)

The third form: "Update contact information" — phone, fax, email, address, office hours. One record a
site, the district's own too ("Site" → Contact information → "Which site's?"). These were in Site
settings; they are kept ONLY here now. Social media and the School card's links stay in Site settings.

| Piece                                                            | Does                                                                                                                        |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `ContactInfo` (`contact-info`)                                   | `schoolForm` with its fields.                                                                                               |
| `contactProblem`, `CONTACT_MESSAGES` (`src/lib/contact-info.ts`) | What is wrong, in words: the fields' checks and `sendRefusal`                                                               |
| `custom.deferValidation` on a field                              | Checked on Send and Publish, not as it is typed (`defer-section-validation.ts`)                                             |
| `diffContactInfo`                                                | The queue: each detail that changed; the address as one line                                                                |
| `getContactInfo` (`src/content/contact-info.ts`)                 | The APPROVED record, or null. `getSettings` (the footer) and `getSchoolCard` (the hours) use it; null is no contact details |

**Contracted** (2026-12-16): the old `settings.contact` group, `settings.schoolCard.officeHours`, both
fallbacks, `startFromSettings` and the one-time move are gone. A database that still has the columns
runs `scripts/retire-settings-contact.sql` before Payload next starts on it; it refuses while any site's
details have no approved record.

Tests: `tests/unit/lib/contact-info.test.ts`, `defer-section-validation`, `school-forms`, `site-records`,
`page-diff`, `send-for-approval`; `tests/integration/tenant-isolation.test.ts` (every invariant),
`content-layer.test.ts` (draft, approved, this site only); `tests/e2e/school-forms.spec.ts`.

## 23. Site task forms — meetings, the form (Jason, 2026-12-15)

The fourth form: "Update meetings". **Dates need no approval; agendas and minutes do** (Jason), so
they are TWO records, and neither can carry the other. The page section that shows them, and the
reminder for missing minutes, are the next slice.

| Piece                                                               | Does                                                                                                                                                                                                                          |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Meetings` (`meetings`)                                             | A meeting's DATE and TYPE, nothing else. No drafts: live when saved. A school adds, moves and removes its own (`src/access/meetings.ts`, the second exception to CLAUDE.md rule 3, after events); the activity log shows each |
| `meetingFitsItsSite`, `keepMeetingWithPapers` (`hooks/meetings.ts`) | A type that fits the site, and one a day of each type, kept at noon UTC; a date with an agenda or minutes is not removed                                                                                                      |
| `MeetingPapers` (`meeting-papers`)                                  | `schoolForm` with `list`: one meeting's agenda and minutes. `meeting` is set once. Titled by its meeting's day, read fresh (`freshTitle`)                                                                                     |
| `SCHOOL_FORMS` with `chooser: null`                                 | Many records to a school: no "Which site?"; the district uses the ordinary lists under "Site"                                                                                                                                 |
| `MeetingsView` (`/admin/meetings`)                                  | The manager's screen: `NewMeetingForm` (dates, one after another), the table, `RemoveMeetingButton` for a bare date                                                                                                           |
| `MeetingPapersView` (`/admin/meeting-papers?meeting=`)              | Opens a meeting's papers, made empty the first time, as the user                                                                                                                                                              |
| `MeetingDateField`                                                  | The date on top of the papers' form, saved by itself, at once                                                                                                                                                                 |
| `textFilesAreThisSites`                                             | A link or image in the words is this school's own file                                                                                                                                                                        |
| `diffPapers`                                                        | The queue: the lines of the agenda and minutes that changed                                                                                                                                                                   |

A school takes an agenda or minutes down by clearing the text and sending that for approval.

**Types** (Jason): a school's meetings are SIC or PTA (`SCHOOL_MEETING_TYPES`), which work alike. The
district adds its own (`meeting-types`, "Site" → Meeting types) for ITS OWN meetings only; a school never
sees them, and they are refused on a school's site. A type in use is not removed; renamed, its
meetings follow. `MeetingsView` is the district's screen too, reached from the Meetings list
(`DistrictMeetingsLink`).

**The activity log now has the school forms.** Their audit hook ran from the first one, but `audit.ts`
knew only pages, posts and events and dropped them (found 2026-12-15).

Tests: `tests/unit/lib/meetings.test.ts`, `audit-school-forms`, `school-forms`, `school-form-target`,
`page-diff`, `send-for-approval`; `tests/integration/tenant-isolation.test.ts` (dates: own school only,
and no words kept; papers: every invariant); `tests/e2e/school-forms.spec.ts`.

## 24. SIC meeting reminders by email (Jason, 2026-12-16)

A school's contact is emailed while an SIC agenda or minutes are missing; at the deadline the district
is copied. SIC only, not PTA or the district's own meetings; only for an active school with the Meetings
form on.

| Piece                                                                       | What it does                                                                                                                                                |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MeetingReminders` (global `meeting-reminders`, "Site" → Meeting reminders) | The district's days and its district person. District only. Defaults: agenda 7 and 2 days before, late 1 day after; minutes 2 days after, late 4 days after |
| `MeetingContacts` (`meeting-contacts`)                                      | One a school: one of its managers, or a name and email, or neither (every manager). The school's own, no approval, never readable signed out                |
| `usableMeetingContact` (`hooks/meeting-contact.ts`)                         | The manager is that school's; a typed contact has a name and one email                                                                                      |
| `MeetingContactForm`                                                        | "SIC reminder emails", at the foot of the school's `/admin/meetings`                                                                                        |
| `src/lib/meeting-reminders.ts`                                              | Pure: what is due today (`remindersDue`), the setting's checks, the emails                                                                                  |
| `meetingRemindersTask` (`src/jobs/meeting-reminders.ts`)                    | Hourly; acts in the 7am hour, district time, every day of the week                                                                                          |

`remindersDue` compares today with one exact day for each email, counted from the meeting's date as it is
that morning. Nothing records what was sent.

| The paper is           | Reminders   | At the deadline                                |
| ---------------------- | ----------- | ---------------------------------------------- |
| Not sent, or sent back | The contact | The contact, the district copied               |
| Sent for approval      | Nobody      | The district only, "waiting for your approval" |
| On the site            | Nobody      | Nobody                                         |

The late notice is one message to the contact with the district in `cc`; if it is refused, each person
gets their own. Papers waiting for approval come to the district alone, every school's in one email. The
district is the person chosen, or, with nobody chosen or that person no longer a district admin,
`alertRecipients`. A contact with no account
is asked to give the agenda to the school's website manager, not sent to a sign-in page.

**On screen**, from the same days and the same read (`sicMeetings`, `src/collections/sic-papers.ts`), for
this school year's meetings:

- A school's home: "Needs attention", over the tasks (`listMeetingNotes`, `schoolNote`). Missing from the
  day of the first reminder, late from the deadline, gone once it is sent. Each opens its meeting.
- The district's dashboard: "SIC agendas and minutes" (`findLateMeetings`, `districtNote`). Only what is past
  its deadline, with a link to the queue when it waits there. Links to Meeting reminders, as the Meetings
  list does.

Tests: `tests/unit/lib/meeting-reminders.test.ts`, `tests/integration/meeting-reminders.test.ts`,
`tests/e2e/school-forms.spec.ts`, `tests/e2e/meetings.spec.ts`,
`tests/e2e/district-dashboard.spec.ts`.

## 25. State Report Card due date and reminders (Jason, 2026-12-17)

One due date for every school's State Report Card, set by the district as a month and day that repeats every
year. A school whose report card form is on, and that has not sent its report card for this year's date, is
emailed before the date and told when it is late.

| Piece                                                                                       | What it does                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ReportCardReminders` (global `report-card-reminders`, Administration → State requirements) | The month and day (`dueMonth` radio, `dueDay`), the two reminder days (default 7 and 2 before) and the district person. District only. A day the month lacks is refused; February 29 falls on the 28th in other years                                         |
| `src/lib/report-card-reminders.ts`                                                          | Pure: this year's date (`reportCardDue`, the nearest of last, this and next year's), which email is due today (`reportCardStep`), what counts as updated (`reportCardUpdated`), the email words, and the notes on screen (`reportCardNote`, `reportCardLate`) |
| `reportCardStanding` (`src/admin/ReportCards/report-card-standing.ts`)                      | Each school with the form on, and whether it is up to date; shared by the job and both screens                                                                                                                                                                |
| `reportCardRemindersTask` (`src/jobs/report-card-reminders.ts`)                             | Hourly; acts in the 7am hour, district time, as the meeting reminders                                                                                                                                                                                         |

"Updated" means sent for approval, or approved, in the six months before this year's date or any time after it
(`REPORT_CARD_WINDOW_DAYS`), so a late report card counts for its year and not the next. Sent back by the
district, or only being edited, it is not.

The emails:

- Before (`first`, `second`): to every school manager of the school.
- Late (the day after the date): one email to the school's managers, the district person copied. With no
  district person chosen, the managers alone.

On screen:

- The school's home: "Needs attention" from the first reminder day on, until it is sent; opens Update state
  report card (`reportCardNoteFor`).
- The district's dashboard: "State report cards", the schools past the date and not updated, shown only when
  there is one (`lateReportCards`).

Tests: `tests/unit/lib/report-card-reminders.test.ts`, `tests/integration/report-card-reminders.test.ts`,
`tests/unit/admin/administration.test.ts`.

## 26. Contributors — chosen pages only (Jason, 2026-12-18)

A person who looks after chosen pages of one site (Counseling, Finance) and everything under them. The site
may be a school's or the district's. Their changes go through approval. What
they see is under Screens, below.

| Piece                                                                 | What it does                                                                                                                                               |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `contributor` (`src/access/types.ts`)                                 | The role. Alone: an account with a second role is refused on save, and treated as having no site if stored                                                 |
| `tenantIdsFor` (`src/access/predicates.ts`)                           | Answers with **no site** for a contributor, so every rule that asks by site refuses them: events, posts, files, forms, meetings, and any added later       |
| `contributorPages` (`src/access/contributor.ts`)                      | Their site, every page they look after right now, and the chosen ones. Reads the stored tree, so a draft's new parent changes nothing. Never the home page |
| `pagesReadAccess`, `pagesCreateAccess`, `pagesUpdateAccess`           | Read: theirs in any state, and their site's public ones. Change: theirs. Add: under theirs                                                                 |
| `contributorPageGate` (`src/collections/hooks/contributor-pages.ts`)  | On every save: the page is theirs, on their site, and not moved out. A chosen page itself does not move                                                    |
| `resourcesReadAccess`, `resourcesCreateAccess`, `foldersCreateAccess` | Their site's files to use, and new ones to add. No change, replacement or removal, and no folders                                                          |
| `sendsForApproval`, `resolveReview`, `schoolLayoutGate`               | As a school manager: one button, the district's queue, the simple components                                                                               |
| `contributorProblem`, `contributorPicksAreThisSites`                  | The account: exactly one site, no other role, and pages and boards of that site                                                                            |

### Posting on chosen boards

`users.postBoards`: the boards a contributor posts on, instead of pages or as well.

| Piece                                                                                       | What it does                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `onTheirBoards`, `contributorBoards` (`src/access/contributor.ts`)                          | The posts on their boards, as a constraint, for `src/access/posts.ts`: read and change any of them, add one, delete one that was never live                                                           |
| `contributorPostGate` (`src/collections/hooks/contributor-posts.ts`)                        | On every save: the post is on their boards as stored, in its newest draft, and after the save. A draft moving a live post onto their board does not make it theirs                                    |
| `boardsReadAccess`, `foldersReadAccess`, `staffReadAccess` (`src/access/post-structure.ts`) | Their boards, the folders those are in, and the tag list                                                                                                                                              |
| `pagesReadAccess`                                                                           | With boards and no pages: their site's public pages, to link to                                                                                                                                       |
| `contributorPicks` (`src/lib/contributor-picks.ts`)                                         | Payload checks every picked record as the person saving. For a contributor it is looked up as the platform, so a page holding the district's calendar card, or under an unpublished page, still saves |

The `posts.routine` grant is for school managers only; a contributor's posts always go to the queue.

Deleting a chosen page or board removes it from the account. A contributor with nothing chosen reaches no page, post
or file.

Tests: `tests/unit/access/contributor.test.ts`, `tests/integration/contributors.test.ts` (which also fails
when a collection is added and not decided there).

### Screens

| Piece                                                                           | What it does                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PageSectionsField`, `PostBoardsField` (`src/admin/Contributor/PicksField.tsx`) | On the user form, under the site, once the role is Contributor: that site's pages as a tree of checkboxes, and its boards. A page under a chosen one shows as included. Choosing another site drops what is not on it |
| `ROLE_LABELS` (`src/access/types.ts`)                                           | The roles' names on the form; the stored values are unchanged. Auto-approval is hidden for a contributor                                                                                                              |
| `ContributorHome` (from `SchoolHome`)                                           | Their tasks and what they have sent. With nothing chosen yet, it says so                                                                                                                                              |
| `contributorTasks`, `contributorMenu` (`src/admin/Contributor/contributor.ts`)  | Pure: the tasks and the side menu for what they were given. Links only, no panels of the whole site                                                                                                                   |
| "Update a page", "Add a page", "Upload a file"                                  | The school's screens: their pages only, a new page asks which of theirs it goes under, and no new folders                                                                                                             |

The task screens — these, and the school's Add a post, Add an event, Replace a file and Meetings — are drawn in
Payload's frame, with the side menu and top bar (`inPayloadFrame`, Jason, 2026-12-18).

Tests: `tests/unit/admin/contributor.test.ts`, `tests/e2e/contributors.spec.ts`.
