# Phase 5 — Core content modules

How the content modules work mechanically, and the audit trail they write to. Phase 5 opens
with the audit trail (`05`, scheduled at the Phase 4 close); the modules — posts, events, people
and the CSI sync, alerts — follow, each writing to it.

| Slice                        | State                                                    |
| ---------------------------- | -------------------------------------------------------- |
| Audit trail                  | Merged (#42) — §1                                        |
| News/announcements (`posts`) | Complete — §2–§8, §15–§19 (#43–#49 and later)            |
| Calendars and events         | Complete — §26–§29 (#73 and later)                       |
| Alerts                       | Complete — §37 (#96)                                     |
| Directories + CSI sync       | Complete — §38–§40 (#97, #98)                            |
| Phase 5                      | **Complete** — exit check and close-out §41 (2026-11-13) |

Sections §9–§14, §20–§25 and §30–§36 are page and admin work done during Phase 5 (permalinks,
linked pages, Page settings, page types and composition, Live Preview, publishing, history).

---

## 1. The audit trail

### Files

| File                                    | Holds                                                                                                                           |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/audit.ts`                      | `auditEntries(input)` → `AuditEntry[]` (pure); `AuditAction`                                                                    |
| `src/collections/hooks/audit.ts`        | `auditChange(collection)` (afterChange), `auditDelete(collection)` (afterDelete), `auditLogin` (afterLogin), `AUDIT_COLLECTION` |
| `src/collections/AuditEvents.ts`        | `audit-events` — admin label "Activity log", GraphQL `AuditEvent` / `AuditEvents`                                               |
| `tests/unit/lib/audit.test.ts`          | Which writes produce which entries                                                                                              |
| `tests/integration/audit-trail.test.ts` | Real routes; append-only; district-only read; rollback when the entry cannot be written                                         |

Changed:

- `src/collections/Pages.ts` — `auditChange('pages')` FIRST in `afterChange`; `afterDelete: [auditDelete('pages')]`
- `src/collections/Users.ts` — `afterChange: [auditChange('users')]`, `afterDelete: [auditDelete('users')]`, `afterLogin: [auditLogin]`
- `src/collections/hooks/page-history.ts` — only a published version can be restored; sets `req.context.restoreAsDraft`
- `src/payload.config.ts` — `AuditEvents` in `collections`
- `src/collections/hooks/review-state.ts` — a restore requests no review transition (below)
- `tests/integration/tenant-isolation.test.ts`, `tests/integration/graphql.test.ts`,
  `tests/e2e/admin-planes-axe.spec.ts` — cases below

### Entries

`pages` (`previous` = Payload's `previousDoc`, `doc` = the result):

| Condition, checked in order                                           | `action`          | `summary` |
| --------------------------------------------------------------------- | ----------------- | --------- |
| `operation === 'delete'`                                              | `delete`          | —         |
| `req.context.isRestoringVersion`                                      | `restore`         | —         |
| `doc._status === 'published'`, `previous.reviewState === 'submitted'` | `approve`         | —         |
| `doc._status === 'published'`, otherwise                              | `publish`         | —         |
| `previous` `submitted` → `doc` `changes-requested`                    | `request-changes` | the note  |
| `doc` `submitted`, `previous` not `submitted`                         | `submit`          | —         |
| anything else (edits, autosaves, saves on a waiting page)             | none              |           |

`users` — reads only `roles`, `tenants`, `receivesAlerts`, `email`, `name`, `autoApprove`:

| Write                                           | Entries                                                                                        |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| create                                          | `user-create` — `Roles: …`                                                                     |
| delete                                          | `user-delete`                                                                                  |
| roles / schools / alert setting / email changed | `user-change` — `Roles: a → b; Schools changed; Alert emails: on → off; Email address changed` |
| `autoApprove` changed                           | `grant-change` — `Auto-approval: {labels} → {labels}`                                          |
| successful sign-in (`afterLogin`)               | `login` — actor is the person signing in                                                       |
| failed sign-in, password change, anything else  | none                                                                                           |

Every entry: `contentType` (the slug), `documentId`, `documentTitle` (title / name, else email,
else `Page {id}` / `User {id}`), `tenant` (pages: the page's school; users: null), `actor`
(user id, or null), `actorLabel` (the actor's email then, or `System`), `autoApproved`
(`action === 'auto-approve'`; nothing produces one yet — §13 of `docs/phases/04`).

### Writing

`payload.create({ collection: 'audit-events', data, req, overrideAccess: true })` inside the
change's transaction.

Before writing, each `actor` is checked against `users` (`findByID`, access overridden). If no
row matches — the seed's synthetic `{ id: 0 }` request identity, or a user deleting their own
account — `actor` is null and `actorLabel` keeps the identity's email, or `System` when it has
none. A throw from it fails the change, which Payload rolls back
(`audit-trail.test.ts` "never an invisible change").

### Access

| Operation                                         | District admin | School manager | Sync | Anonymous |
| ------------------------------------------------- | -------------- | -------------- | ---- | --------- |
| read                                              | yes            | no             | no   | no        |
| create / update / delete (any API, incl. GraphQL) | no             | no             | no   | no        |

`admin.hidden` for anyone but a district admin. Not a multi-tenant plugin collection: `tenant`
is set by the hook, and user/grant rows have none.

### Restoring: only a published version (Jason, 2026-10-27)

`restoreIsDistrictOnly` (`beforeOperation`, `restoreVersion`) also reads the version
(`findVersionByID`, access overridden) and refuses unless `version._status === 'published'`:
`APIError('Only a version that was published can be restored.', 403)`. Applies to district
admins; school managers are refused before it. `overrideAccess` passes.

It also sets `req.context.restoreAsDraft = args.draft === true`. Payload sets a restore's status
from `draft` only after the hooks run, so `applyReviewState` would otherwise read the restored
version's own `published` as a publish and clear the review state on a draft restore.

**Payload 3.87's Local API `restoreVersion` drops `draft`**, so every Local API restore
publishes. A restore as a draft is REST (`POST /api/pages/versions/:id?draft=true`) or the
admin's option; `tests/e2e/page-history.spec.ts` covers it.

### The restore fix

Restoring a version a school manager saved carried that version's `reviewState: 'editing'`
into the write; `applyReviewState` read it as the district requesting `editing` and refused
it. With `req.context.isRestoringVersion`, `requested` and `note` are now `undefined`, so the
page keeps its current review state. Regression: `tenant-isolation.test.ts` "a district admin
can restore a version a SCHOOL saved".

### Not here yet

- Readers of the trail: "Published" in the school's recent submissions (`docs/phases/04` §8),
  the 30-day post-hoc list of auto-approvals and the grant history (`04` §4.3), an activity
  feed on the district dashboard.
- Auto-approve entries: written when the first scope acts (Phase 5 posts).
- Sync runs (`03` §7): not written — each CSI sync run logs its summary instead (§39).
- New collections join by adding `auditChange(slug)` / `auditDelete(slug)` and a branch in
  `auditEntries`.

---

## 2. News and announcements (`posts`) — the collection

### Files

| File                                  | Holds                                                                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/Posts.ts`            | `posts` — admin "News and announcements" / "Announcement", GraphQL `Post` / `Posts`                                                   |
| `src/access/posts.ts`                 | `postsReadAccess`, `postsCreateAccess`, `postsUpdateAccess`, `postsDeleteAccess`, `postsReadVersionsAccess`, `PUBLIC_POST_CONSTRAINT` |
| `src/collections/hooks/post-hooks.ts` | `uniquePostSlug` (beforeValidate), `stampPublishedDate` + `stampPublishedDateHook` (beforeChange)                                     |
| `src/content/syndication.ts`          | `syndicationConstraint(tenantId)` → `Where`; `SYNDICATION_SCOPES`                                                                     |
| `src/content/post-mapper.ts`          | `toPost(row)` → `Post \| null` (pure)                                                                                                 |
| `src/content/posts.ts`                | `listPosts(ctx, { limit })` → `Post[]`                                                                                                |
| `src/content/types.ts`                | `Post`                                                                                                                                |
| `tests/e2e/support/fixture-posts.ts`  | `makePost`, `dropPost`                                                                                                                |

Changed:

- `src/lib/audit.ts` — `posts` recorded as pages are (`REVIEWED` map; untitled → `Post {id}`)
- `src/lib/slug.ts` — `nextFreeSlug(base, taken)`
- `src/collections/hooks/page-history.ts` — reads the version from the collection the hook runs on
- `src/payload.config.ts` — `Posts` in `collections`; `posts: {}` in the multi-tenant plugin
- `tests/helpers/payload.ts` — `seed` deletes posts and returns `districtTenant`; `seedPosts(payload, f)`

### Fields

| Field                                                     | Type                                               | Who writes it                         |
| --------------------------------------------------------- | -------------------------------------------------- | ------------------------------------- |
| `tenant`                                                  | injected by the multi-tenant plugin                |                                       |
| `title`, `body` (required)                                | text, rich text (global editor)                    | anyone with update access             |
| `slug`                                                    | text, derived from the title                       | hooks; then anyone with update access |
| `excerpt` ("Summary")                                     | textarea, ≤ 300                                    | anyone with update access             |
| `visibility`                                              | radio `public` / `staff`                           | anyone with update access             |
| `publishedDate`                                           | date                                               | district only (field access); stamped |
| `syndication.scope`                                       | radio `this-tenant` / `district-wide` / `selected` | district only — read too              |
| `syndication.syndicatedTo`                                | relationship → tenants, hasMany, not sortable      | district only — read too              |
| `reviewState`, `reviewNote`, `submittedAt`, `submittedBy` | as pages                                           | `applyReviewState`                    |
| `requiresTranslationReview`                               | checkbox                                           | district only                         |

Versions: drafts, autosave, `validate: true`, 50 per document — as pages.

### Hooks, in order

| Stage           | Hooks                                                       |
| --------------- | ----------------------------------------------------------- |
| beforeOperation | `restoreIsDistrictOnly`                                     |
| beforeValidate  | `deriveSlugFromTitle`, `uniquePostSlug`                     |
| beforeChange    | `publishGate`, `stampPublishedDateHook`, `applyReviewState` |
| afterChange     | `auditChange('posts')`                                      |
| afterDelete     | `auditDelete('posts')`                                      |

`uniquePostSlug`: finds the tenant's posts whose slug is `like` the slug (access overridden).
On create, takes `nextFreeSlug` — `picture-day`, `picture-day-2`, … the lowest free. On update,
a slug another post in the school holds is a `ValidationError` on `slug`.

`stampPublishedDate`: a write with `_status: 'published'` and no `publishedDate` on the write or
the stored document gets now. Display only — nothing filters on it.

### Access

| Operation    | District admin | School manager                       | Sync | Anonymous                |
| ------------ | -------------- | ------------------------------------ | ---- | ------------------------ |
| read         | all            | `{ tenant: { in: their schools } }`  | no   | `PUBLIC_POST_CONSTRAINT` |
| create       | yes            | own school; not `_status: published` | no   | no                       |
| update       | yes            | constraint; not `_status: published` | no   | no                       |
| delete       | yes            | no                                   | no   | no                       |
| readVersions | yes            | no                                   | no   | no                       |

Syndication grants nothing through the API: a school manager does not read the district's
posts, shared or not. A syndication value a school manager sends is dropped by field access.

### Syndication — the one cross-tenant read (`03` §6.4 invariant 3)

`listPosts(ctx)` queries `posts` with access overridden:

```
and: [ syndicationConstraint(ctx.tenant.id), _status = published, visibility = public ]
syndicationConstraint(T) = or: [ tenant = T,
                                 syndication.scope = district-wide,
                                 and: [ syndication.scope = selected, syndication.syndicatedTo in [T] ] ]
```

sorted `-publishedDate, -id`, limit clamped to 1–100, rows through `toPost` (unusable rows
dropped). A post switched back to `this-tenant` keeps its `syndicatedTo` list in the row; only
`selected` reads it.

### Tests

| File                                         | Covers                                                                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/access/posts.test.ts`            | every access function, per role                                                                                       |
| `tests/unit/access/post-hooks.test.ts`       | slug numbering / refusal, date stamp                                                                                  |
| `tests/unit/syndication.test.ts`             | the constraint's shape                                                                                                |
| `tests/unit/post-mapper.test.ts`             | `toPost`                                                                                                              |
| `tests/unit/lib/audit.test.ts`               | posts entries                                                                                                         |
| `tests/unit/slug.test.ts`                    | `nextFreeSlug`                                                                                                        |
| `tests/integration/tenant-isolation.test.ts` | `posts` — invariants 1–5 incl. 3 through `listPosts`, the hook layer with access skipped, district-only fields, slugs |
| `tests/integration/graphql.test.ts`          | `posts over GraphQL`                                                                                                  |
| `tests/e2e/admin-planes-axe.spec.ts`         | school: the post form; district: posts list, the post form with chosen sites                                          |

### Not here yet

- `FeedBlock`, the post template and its route, revalidation with the syndication fan-out
  (`tagsForDocument`'s `syndicatedTo`).
- `posts.routine` auto-approval.
- `heroImage` (see `03` §2). (`category` is replaced by boards and tags — §4.)
- A migration mapper stub.

---

## 3. Posts through approval — the school task, the queue, the emails

### Files

| File                                    | Holds                                                                                                                                                                                                             |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/endpoints/approve.ts`  | (was `approve-page.ts`) `ReviewedCollection`, `latestVersion(payload, collection, id)`, `latestVersionToken`, `approveDocument(req, collection, id, seen)`, `makeApproveEndpoint(collection)`, `APPROVE_MESSAGES` |
| `src/admin/Approvals/anchor.ts`         | `approvalAnchor(collection, id)` → `approval-{collection}-{id}`                                                                                                                                                   |
| `src/admin/SchoolPlane/NewPostView.tsx` | `/admin/new-post` — forwards to the announcements screen with the headline showing (§17)                                                                                                                          |
| `src/admin/SchoolPlane/NewPostForm.tsx` | headline (+ board when several) → `POST /api/posts?draft=true` → the post form; shown on the announcements screen (§17)                                                                                           |
| `tests/e2e/announcements.spec.ts`       | the task to the queue; new-post axe; an announcement approved from the queue                                                                                                                                      |

Changed:

| File                                                                             | Change                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/Pages.ts`                                                       | `endpoints: [makeApproveEndpoint('pages')]`; notify gets `collection: 'pages'`                                                                                                                                                                                |
| `src/collections/Posts.ts`                                                       | `endpoints: [makeApproveEndpoint('posts')]`; `makeNotifyReviewOutcome({ collection: 'posts', pathFor: noPath })` after audit; `body` not required; `postNeedsWordsHook` before `stampPublishedDateHook`; `publishedDate` hidden when `sendsForApproval(user)` |
| `src/collections/hooks/post-hooks.ts`                                            | `postNeedsWords`, `postNeedsWordsHook`                                                                                                                                                                                                                        |
| `src/collections/hooks/notify-review-outcome.ts`                                 | `NotifyDeps.collection`; `pathFor` may return null; `noPath`                                                                                                                                                                                                  |
| `src/lib/review-emails.ts`                                                       | `OutcomeEmailInput.noun` (`page` default / `announcement`); `pageUrl: string \| null`                                                                                                                                                                         |
| `src/lib/district-digest.ts`, `src/jobs/district-digest.ts`                      | `WaitingPage.kind`; both collections read and merged by `submittedAt`; counts say "submission(s)"                                                                                                                                                             |
| `src/admin/Approvals/page-diff.ts`                                               | `diffPost`; shared `diffFields`                                                                                                                                                                                                                               |
| `src/admin/Approvals/queue-data.ts`                                              | `QueueItem.collection`, `.noun`; `loadQueue` over pages + posts (`countWaiting` removed, §18)                                                                                                                                                                 |
| `src/admin/Approvals/ApprovalItem.tsx`, `ApprovalsView.tsx`, `WaitingBanner.tsx` | URLs per collection; "New announcement" / "Announcement" badge; "Open the announcement"; "submission(s)"                                                                                                                                                      |
| `src/admin/SendForApproval/review-status.ts`                                     | `NEEDS_WORDS`, `sendRefusal(collection, body)`                                                                                                                                                                                                                |
| `src/admin/SendForApproval/SendForApprovalButton.tsx`                            | queue link uses `approvalAnchor`; `sendRefusal` checked before submit (`toast.error`)                                                                                                                                                                         |
| `src/admin/SchoolPlane/school-plane.ts`                                          | "Post an announcement" first in `SCHOOL_TASKS`; `checkNewPost`; `explainPostCreateError`; `schoolEditPath`                                                                                                                                                    |
| `src/admin/SchoolPlane/school-data.ts`, `SchoolHome.tsx`                         | recent submissions over pages + posts, newest first, 20; rows carry `collection`                                                                                                                                                                              |
| `src/payload.config.ts`                                                          | view `newPost` at `/new-post`                                                                                                                                                                                                                                 |

### Approve

`POST /api/{pages|posts}/:id/approve` with `{ versionId, updatedAt }` → `approveDocument`: district
admin only; `latestVersion` of THAT collection; `checkApproval`; `payload.update` of that
collection as the reviewer with the version's content and `_status: 'published'`. A token read
from one collection never matches the other's versions.

Messages: `forbidden` "Only district staff can approve changes."; `not-waiting` "This is no
longer waiting…"; `changed` "This was changed after you opened it…"; `not-found` "This no longer exists."

### Queue

`loadQueue` reads each collection's `reviewState = submitted` (as the reviewer, `draft: true`,
50 each), merges by `submittedAt` ascending, keeps 50. Pages diff with `diffPage` (parent titles
resolved from pages only); posts with `diffPost`: Headline, Address (the slug alone — no public
path yet), Summary, Who can see it, then the body. Approved announcement outcome: "Published.
“{title}” is approved for {school}."

### Words required to send

| Write                                                                | `postNeedsWords` |
| -------------------------------------------------------------------- | ---------------- |
| `reviewState: submitted` over a stored state that is not `submitted` | needs words      |
| `_status: published`                                                 | needs words      |
| anything else (create, autosave, a save on a waiting post)           | passes           |

Words = `toRichText(body ?? stored body).length > 0`. Refusal: `ValidationError` on `body` with
`NEEDS_WORDS`. The button checks the same (`sendRefusal`) before submitting, because a refused
submit made before the Lexical editor mounts leaves it `contenteditable="false"` until reload
(Payload 3.87; reproduced in e2e), and the production build replaces the server message.

### Emails

| Collection | Approved                                          | Changes requested                                                 |
| ---------- | ------------------------------------------------- | ----------------------------------------------------------------- |
| pages      | "Your page is live: {title}" + public URL         | as before                                                         |
| posts      | "Your announcement is approved: {title}", no link | "…your announcement “{title}”…" + `/admin/collections/posts/{id}` |

Digest lines: `{title} (announcement) — {school} — {wait}` for posts.

### Not here yet

- `FeedBlock`, the post template and route, revalidation with syndication fan-out — and with
  them a public address for the approval email and the diff's Address row.
- Editing an announcement after it is published: there is no school task for it; a school
  manager reaches it only from "Your recent submissions" while it is pending.
- "Published" in recent submissions (reads the audit trail).

---

## 4. Folders, boards and tags (Jason, 2026-10-28)

### Files

| File                             | Holds                                                                                           |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/collections/PostFolders.ts` | `post-folders` — tenant-scoped; `name`; `retitleBoards` (afterChange)                           |
| `src/collections/PostBoards.ts`  | `post-boards` — tenant-scoped; `folder`, `name`, hidden `title`; `placeInFolder` (beforeChange) |
| `src/collections/PostTags.ts`    | `post-tags` — district-wide; `name` (unique)                                                    |
| `src/access/post-structure.ts`   | `schoolListReadAccess` (folders, boards), `staffReadAccess` (tags)                              |

Changed:

| File                                                | Change                                                                                                                                                          |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/Posts.ts`                          | `board` (relationship, required, `filterOptions` same tenant); `tags` (hasMany, not sortable); `boardIsThisSchools` last in beforeValidate                      |
| `src/collections/hooks/post-hooks.ts`               | `boardIsThisSchools`, `boardTitle`                                                                                                                              |
| `src/content/syndication.ts`                        | `FeedFilter`, `feedConstraint(tenantId, { boards, tags })`                                                                                                      |
| `src/content/posts.ts`                              | `listPosts(ctx, { limit, order, boards, tags })` → `feedConstraint`; `order` `date` (featured, then newest), `title` (A–Z, `-id` tie) or `list` (§4 List order) |
| `src/content/types.ts`, `post-mapper.ts`            | `Post.boardId`, `Post.tagIds`                                                                                                                                   |
| `src/admin/Approvals/page-diff.ts`, `queue-data.ts` | Board and Tags rows; names read from `post-boards.title` / `post-tags.name`                                                                                     |
| `src/admin/SchoolPlane/*`                           | `checkNewPost({ title, boards, board })`; the form asks "Which board is this for?" when there are several and sends `tenant` + `board`                          |
| `src/admin/A11yPatch/repairs.ts`                    | names Payload's list "someone is editing" lock from its tooltip                                                                                                 |
| `src/payload.config.ts`                             | the three collections; `post-folders` and `post-boards` in the multi-tenant plugin                                                                              |
| `scripts/seed.ts`                                   | per site, when it has no boards: a folder named after it + a "News" board; tags Elementary, Middle, High when absent                                            |
| `tests/helpers/payload.ts`                          | `Fixtures.boardDistrict/boardA/boardB`; `boardFor(f, tenant)`                                                                                                   |

### Access

|                                             | District admin | School manager                      | Sync | Anonymous |
| ------------------------------------------- | -------------- | ----------------------------------- | ---- | --------- |
| folders, boards — read                      | all            | `{ tenant: { in: their schools } }` | no   | no        |
| tags — read                                 | yes            | yes                                 | no   | no        |
| any of the three — create / update / delete | yes            | no                                  | no   | no        |

### Rules

- A board's folder is of the board's site (`placeInFolder`, `ValidationError` on `folder`).
  `title` = `boardTitle(folder.name, name)` = "Folder → Board"; renaming a folder rewrites its
  boards' titles.
- A post's board is of the post's site: Payload validates `filterOptions` on the server for
  every writer, and `boardIsThisSchools` refuses it again with "Choose one of this school's boards."
- `feedConstraint(T, { boards, tags })` = `and: [syndicationConstraint(T), published, public,
board in boards?, tags in tags?]`. Empty lists are no filter.

### List order (Jason, 2026-12-03)

| File                                            | Holds                                                                                                                                                        |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/list-order.ts`                         | `inListOrder(posts, orders)`, `moveInList(ids, id, 'up'\|'down')`, `savedPostOrder(value)` — pure                                                            |
| `src/collections/PostBoards.ts`                 | hidden `postOrder` (json, post ids, top first); `revalidateOnReorder` (afterChange → `revalidateAllSites`); endpoint                                         |
| `src/collections/endpoints/board-order.ts`      | `POST /api/post-boards/:id/move` `{ post, direction }` → `movePostInList(req, board, post, direction)`; `boardPostsInListOrder(payload, board, saved, req?)` |
| `src/admin/Announcements/AnnouncementsView.tsx` | a board's posts in list order (ids sliced 25 a page, then read as the viewer); "Order" column for the district; All Posts with no board (§8)                 |
| `src/admin/Announcements/MoveInList.tsx`        | Move up / Move down (`aria-disabled` at the ends); focus returns to the pressed button after `router.refresh()`                                              |

- The order is the BOARD's, never a post's: posts are versioned and reviewed, a board is not.
- `inListOrder`: posts the board's order does not name (new, moved in) first, newest first; then
  by place in their OWN board's order; several boards interleave by place; ties newest first.
- `movePostInList`: district only (`forbidden`), board and post on it or `not-found`; saves the
  board's WHOLE list (drafts included) with the one post swapped, as the district through the
  board's update access.
- `listPosts(ctx, { order: 'list' })`: every matching id + board + date, the boards' `postOrder`,
  `inListOrder`, first `limit`, then those posts in full. Featured posts take their place.
- The feed block's Order has "List order (as arranged on the Posts screen)" (`order: 'list'`).

Tests: `tests/unit/lib/list-order.test.ts`; `tests/integration/board-order.test.ts`;
`tests/e2e/board-order.spec.ts`.

### New announcement

| Boards the user may post to | The form                                                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| none                        | "Your school has no boards for announcements yet. Ask the district web team to set one up."                                |
| one                         | not asked                                                                                                                  |
| several                     | "Which board is this for?" — radios labelled "Folder → Board" (with "School · " in front for a manager of several schools) |

The school is the chosen board's.

### Tests

`tests/unit/access/post-structure.test.ts`; `post-hooks.test.ts` (`boardIsThisSchools`,
`boardTitle`); `syndication.test.ts` (`feedConstraint`); `post-mapper.test.ts`;
`page-diff.test.ts` (Board, Tags); `school-plane.test.ts` (`checkNewPost`); `a11y-patch.test.ts`
(the lock); `tenant-isolation.test.ts` "announcement folders, boards and tags"; `graphql.test.ts`;
`announcements.spec.ts` (two boards); `admin-planes-axe.spec.ts` (boards, folders, tags lists; a
board; the post form with board and tag chips).

---

## 5. Announcements on the public site (Jason, 2026-10-28)

`/news/{slug}` on the announcement's HOME site; `/news` lists a site's own announcements and
those shared with it. A shared one links to its home site — one address per announcement.

### Files

| File                                                                   | Holds                                                                                                                                                     |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/(frontend)/sites/[hostname]/[locale]/site.tsx`                | `resolveSite(params)` → `Site \| null`; `SiteFrame` (header, `<main data-cache-tag>`, footer; reads navigation)                                           |
| `src/app/(frontend)/sites/[hostname]/[locale]/news/page.tsx`           | `/news` — `listPosts(ctx, { limit: 50 })` → `toNewsItems` → `NewsList` (h2 headlines); tags `tenant:{id} collection:posts`                                |
| `src/app/(frontend)/sites/[hostname]/[locale]/news/[...slug]/page.tsx` | `/news/{slug}` (since 2026-12-02 a slug may have "/" parts) — `getPostBySlug`; h1, `PublishedDate`, `RichText`, "All news"; tags `tenant:{id} posts:{id}` |
| `src/lib/post-url.ts`                                                  | `NEWS_PATH`, `postPath(slug)`, `postHref(post, { siteTenantId, locale, serverUrl })`, `formatPostDate(iso, locale)`, `toNewsItems`, `NewsItem`            |
| `src/components/NewsList/`                                             | list of `NewsItem`; headline per item at `level`; `empty` sentence                                                                                        |
| `src/components/PublishedDate/`                                        | `<p><time dateTime>label</time></p>`                                                                                                                      |
| `tests/e2e/news-pages.spec.ts`                                         | list → article; 404s; district post on a school's list within seconds; axe both themes                                                                    |

Changed:

| File                                             | Change                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------ |
| `[[...segments]]/page.tsx`                       | uses `resolveSite` + `SiteFrame`                                                     |
| `sitemap/route.ts`                               | adds `NEWS_PATH` and `listPostPaths`                                                 |
| `src/content/posts.ts`                           | `getPostBySlug(ctx, slug)`, `listPostPaths(ctx)`; `listPosts` fills `homeHostname`   |
| `src/content/types.ts`, `post-mapper.ts`         | `Post.homeHostname` (mapper: null)                                                   |
| `src/lib/slug.ts`, `src/collections/Pages.ts`    | `isReservedTopLevelSlug` — `news` refused for a page with no parent                  |
| `src/collections/hooks/revalidate-on-publish.ts` | `targetsFor` dep; `syndicationTargets(doc, previous, all)`; `allTenantIds`           |
| `src/collections/Posts.ts`                       | revalidate on publish with `syndicationTargets`; notify `pathFor` = `postPath(slug)` |
| `src/lib/review-emails.ts`                       | announcement approval links to it when `pageUrl` is given                            |
| `src/admin/Approvals/page-diff.ts`               | Address shows `/news/{slug}`                                                         |

### Links

| Shown on                   | Post's home | `postHref`                                                                            |
| -------------------------- | ----------- | ------------------------------------------------------------------------------------- |
| its home site              | this site   | `localizedPath('/news/{slug}', locale)`                                               |
| another site               | elsewhere   | `publicUrlFor(NEXT_PUBLIC_SERVER_URL, homeHostname, '/news/{slug}')` (default locale) |
| another site, home unknown | —           | null (headline unlinked)                                                              |

### Reads

| Function                   | Where                                                         |
| -------------------------- | ------------------------------------------------------------- |
| `getPostBySlug(ctx, slug)` | `tenant = ctx.tenant`, published, public, `slug`              |
| `listPostPaths(ctx)`       | `tenant = ctx.tenant`, published, public → `/news/{slug}`     |
| `listPosts(ctx, filter)`   | `feedConstraint` (§4) + one `tenants` read for home hostnames |

### Revalidation

On a publish, `revalidatePath('/sites/{hostname}', 'layout')` for each of
`syndicationTargets(doc, previousDoc, allTenantIds)`: owner; every tenant for `district-wide`;
`syndicatedTo` for `selected`; the same for `previousDoc` (a site it was taken off). A draft
write revalidates nothing.

### Not here yet

- Pagination or an archive past 50 on `/news`.

---

## 6. `FeedBlock` and the resolve pass (Jason, 2026-10-28)

### Files

| File                                    | Holds                                                                                                                                           |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/content/resolve-blocks.ts`         | `resolvePageBlocks(ctx, blocks, { serverUrl })` → `ResolvedPageBlock[]`                                                                         |
| `src/blocks/NewsFeed/`                  | `NewsFeed` — renders a `ResolvedFeedBlock`; story                                                                                               |
| `src/lib/cross-tenant-relationships.ts` | `crossTenantRelationships(config)` — last in `plugins`                                                                                          |
| `tests/e2e/news-feed.spec.ts`           | a feed on School B's page: shared district news, link home, refresh on publish, hidden when empty, by title + time + unlinked + no summary, axe |

Changed:

| File                                             | Change                                                                                                                                                                                                                               |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/content/types.ts`                           | `FeedBlock` (stored), `ResolvedFeedBlock`, `PageBlock` + feed, `ResolvedPageBlock`                                                                                                                                                   |
| `src/content/blocks.ts`                          | `toFeed`: boards (≥1, else dropped), tags, heading, `limit` 1–10 (default 5), `order` (`date` unless `title`), `show` (`feedShow`: unset = default, title + link only; none on → title; no title → no link)                          |
| `src/collections/blocks/index.ts`                | `feedBlock` (slug `feed`, "News feed"): heading, boards (required, not sortable, `custom.crossTenant`), tags (not sortable), limit, `order` radio, `show` group (title, link [shown while title on], date, time, summary, thumbnail) |
| `src/blocks/BlockList.tsx`                       | `blocks: ResolvedPageBlock[]`; `case 'feed'`; drops a feed with no items                                                                                                                                                             |
| `[[...segments]]/page.tsx`                       | `resolvePageBlocks(ctx, page.layout, { serverUrl })` before `BlockList`                                                                                                                                                              |
| `src/collections/PostBoards.ts`, `post-hooks.ts` | `label` = `boardLabel(site name, title)` = "Site · Folder → Board"; `useAsTitle: 'label'`                                                                                                                                            |
| `src/admin/A11yPatch/repairs.ts`                 | names `.collapsible__drag` "Reorder", `.array-actions__button` "Row actions", `.clipboard-action__popup .popup-button` "Copy or paste"                                                                                               |
| `src/app/(payload)/admin-overrides.css`          | `.blocks-field__drawer-toggler:not(:disabled) .btn` color                                                                                                                                                                            |
| `src/payload.config.ts`                          | `crossTenantRelationships` after `multiTenantPlugin`                                                                                                                                                                                 |

### The two passes

| Stage               | Input         | Output                                                                                                 | Pure             |
| ------------------- | ------------- | ------------------------------------------------------------------------------------------------------ | ---------------- |
| `toPageBlocks`      | `layout` rows | `PageBlock[]` — a feed is its settings                                                                 | yes              |
| `resolvePageBlocks` | `PageBlock[]` | `ResolvedPageBlock[]` — a feed is `{ heading, items: NewsItem[], moreHref }`; an empty feed is dropped | no (reads posts) |

Feed → `listPosts(ctx, { boards, tags, limit, order })` → `toNewsItems(posts, { siteTenantId, locale, serverUrl }, show)`; `moreHref` = `localizedPath('/news', locale)`. `toNewsItems` nulls what `show` turns off (title, href, date via `formatPostDate(iso, locale, { date, time })`, summary, thumbnail); with no title a thumbnail keeps its library alt. `NewsList` draws no heading for a null title.

### Rendering

`NewsFeed`: with a heading, a `Section` named by it at the block level and headlines one level
below; without, headlines at the block level. Then "More news". Nothing for no items.

### Cross-site boards

`multiTenantPlugin` wraps every relationship to `post-boards` with the document's-site filter
(picker and validation). `crossTenantRelationships` restores `custom.filterOptions` (or none) on
fields with `custom.crossTenant === true` — only the feed's `boards`. A post's `board` keeps the
plugin's filter and `boardIsThisSchools`.

### Tests

`blocks.test.ts` (feed mapper), `components/blocks.test.tsx` (NewsFeed), `cross-tenant-relationships.test.ts`,
`post-hooks.test.ts` (`boardLabel`), `a11y-patch.test.ts` (row controls), `content-layer.test.ts`
(`resolvePageBlocks`), `tenant-isolation.test.ts` (a feed may pick the district's board; a post
may not; a school manager cannot add a feed), `news-feed.spec.ts`, `admin-planes-axe.spec.ts`
("a page with a news feed").

---

## 7. `posts.routine` — the first auto-approval that acts (Jason, 2026-10-28)

### Files

| File                                    | Holds                                                                                                      |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `src/collections/hooks/auto-approve.ts` | `autoApprovePost` (afterChange, last on posts); `AUTO_APPROVAL`, `autoApprovalOf(req)`, `AutoApprovalMark` |
| `tests/e2e/posts-routine.spec.ts`       | a grant holder (School B) posts through the form → live; `/news`; the district's 30-day list; axe          |

Changed:

| File                                                                  | Change                                                                                                                                        |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/access/auto-approval.ts`                                         | `AUTO_APPROVAL_RULES.posts`; `POST_JUDGED_FIELDS`; `NEW_POST_BASELINE`; `changedFields(before, after, fields, defaults)`                      |
| `src/collections/hooks/publish-gate.ts`                               | a `_status: published` write (not `publishAt`) with `autoApprovalOf(req)` passes                                                              |
| `src/collections/hooks/review-state.ts`                               | with `autoApprovalOf(req)` and publishing: review fields cleared                                                                              |
| `src/collections/hooks/notify-review-outcome.ts`                      | with `autoApprovalOf(req)`: no email                                                                                                          |
| `src/collections/hooks/audit.ts`, `src/lib/audit.ts`                  | `AuditInput.autoApproval`; a publish with it → `auto-approve`, `autoApproved: true`, summary `Under the grant “{label}”`                      |
| `src/admin/SendForApproval/review-status.ts`, `ReviewStatusField.tsx` | `_status` input; published with nothing pending → "This is live on the website"                                                               |
| `src/admin/Grants/grants.ts`, `grant-data.ts`, `GrantsPanel.tsx`      | `autoApprovalRows`, `findRecentAutoApprovals` (as the viewer, `SPOT_CHECK_DAYS` = 30, newest first, 100), "Auto-approved in the last 30 days" |
| `starterDocs/04-authoring-model-approval-workflow.md`                 | §4.3 records the exception                                                                                                                    |

### The rule

|                 |                                                                                                     |
| --------------- | --------------------------------------------------------------------------------------------------- |
| scope           | `posts.routine`                                                                                     |
| `neverFields`   | `heroImage`, `visibility`, `syndication`, `publishedDate`, `requiresTranslationReview` — NOT `body` |
| `createAllowed` | true                                                                                                |
| `permits`       | `isCreate` or `slug` unchanged                                                                      |

### The flow

1. A school manager's write moves `reviewState` to `submitted` (the send). Its hooks run as
   before; `auditChange` writes `submit`.
2. `autoApprovePost` (last): no applicable posts scope → done. Else reads the main row
   (`draft: false`); `isCreate` = it is not published; `changedFields(live or NEW_POST_BASELINE,
doc, POST_JUDGED_FIELDS, NEW_POST_BASELINE)`; `decideAutoApproval`.
3. Approve → sets `req.context.autoApproval = { scope }`, `payload.update({ data: version content +
_status: published, draft: false, overrideAccess: true, req })` — same transaction — returns
   the published doc, then deletes the mark.
4. The nested publish's hooks: `publishGate` and `applyReviewState` pass on the mark;
   `postNeedsWords`, `stampPublishedDate` as usual; `auditChange` writes `auto-approve`;
   revalidation fans out; no email.

A failure in step 3 fails the send (Payload rolls the shared transaction back); nothing is
half-published.

### Tests

`tests/unit/access/auto-approval.test.ts` (`posts.routine`, `changedFields`, the body-only
exception guard); `publish-gate.test.ts`, `review-state-hook.test.ts`,
`notify-review-outcome.test.ts` (the mark); `tests/unit/lib/audit.test.ts`;
`send-for-approval.test.ts` (live status); `grants.test.ts` (`autoApprovalRows`);
`tests/integration/auto-approval.test.ts` (`posts.routine` block — mutation-checked: removing the
hook, the gate exception, or `visibility` from the never list each fails it); `posts-routine.spec.ts`.

---

## 8. Posts, boards and folders — the Posts panel (Jason, 2026-12-03; reworked 2026-12-07)

The Posts screen is POSTS ONLY (Jason, 2026-12-07). Menu → Posts opens the side panel on two
entries: **All Posts** (a link: the Posts screen with no board) and **Boards** (a button: the panel
becomes every folder and its boards, by site, empty folders included — `boardsBySite`). Either way
the panel docks beside the Posts screen (`onStay`). Opened while a board is on the screen, it starts
on Boards.

The old boards screen (`BoardsListView`, 2026-10-28) and folders list are gone: their list views
and both document views (`views.edit.root`) are `ToPostsScreen` (`src/admin/Boards/`), which
redirects to `/admin/collections/posts` — a board's own address to `?board=<id>`. Not
`admin.hidden`, which would 404 an old link. `post-boards` and `post-folders` are `covers` of the
Posts menu item, so "Everything else" does not list them (`everythingElse`).

| File                                            | Holds                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/admin/Nav/SiteFlyout.tsx`                  | levels `posts` (All Posts / Boards) and `boards` (→ `BoardsPanel`; "Posts" back button); `onChanged` clears the read lists so they are read again                                                                                                                                                                                                                                    |
| `src/admin/Nav/BoardsPanel.tsx`                 | district: "Add a folder" (site `<select>` + name → POST `post-folders`); a ⋯ per folder → dialog: Add a board (POST `post-boards`), Settings (name → PATCH), Delete; a ⋯ per board → Move to a new folder, Add a post (link to New post on it), Settings (name), Delete. School manager: board ⋯ = Add a post only; no folder ⋯. Native `<dialog>`s inside the panel (not portalled) |
| `src/admin/Announcements/AnnouncementsView.tsx` | no board: All Posts (`find` posts as the viewer, `-updatedAt`, 25 a page; Site (district), Board link, Status, Last changed, Delete). `?board=`: the board's posts in list order with Order (district). A board the viewer cannot read: "That board can't be opened". A post's `heroImage` thumbnail (library `thumbnail` size, `thumbnailSrc`) before its title, `alt=""`           |
| `src/admin/Announcements/announcements.ts`      | `checkNewFolder`, `checkBoardInFolder`, `checkBoardRename`, `checkBoardMove`, `checkFolderRename`, `thumbnailSrc` (pure)                                                                                                                                                                                                                                                             |
| `src/collections/hooks/board-delete.ts`         | `refuseDeletingBoardWithPosts`, `refuseDeletingFolderWithBoards` (beforeDelete; public `APIError` 409 "This board has N posts. Move or delete them first.")                                                                                                                                                                                                                          |
| `src/admin/Boards/ToPostsScreen.tsx`            | `ListToPostsScreen`, `DocumentToPostsScreen`                                                                                                                                                                                                                                                                                                                                         |
| `src/admin/Nav/action-menu.ts`                  | `MenuItem.covers`                                                                                                                                                                                                                                                                                                                                                                    |

- Delete a board: its posts are counted (REST, `limit=1`, `totalDocs`) when its Delete opens; with
  any, the dialog says it cannot be deleted and offers only Close. Delete a folder: refused the same
  way while it has boards (known from the list). The hooks refuse both on every route, access
  overridden or not. Deleting the board on the screen goes back to All Posts.
- Focus returns to the ⋯ that opened the dialog once it has closed; after a delete, to the panel's
  heading.
- Folder Settings changes the NAME only for now; changing its site (moving the folder, its boards
  and their posts — Jason chose "move everything") is a separate PR.

Tests: `tests/unit/admin/announcements.test.ts` (the checks, `thumbnailSrc`),
`site-flyout.test.ts` (empty folders kept), `action-menu.test.ts` (`covers`);
`tests/integration/board-delete.test.ts`; `tests/e2e/board-actions.spec.ts`,
`announcements.spec.ts`, `side-nav.spec.ts`, `post-image.spec.ts` (the thumbnail).

## 9. Page permalinks and menu links to a page (Jason, 2026-10-29)

Every page answers at `/dd2/pages/<id>`; menu links may store a page instead of an address. Both
resolve the page id to its current path, so a rename or a move breaks neither.

### Files

| File                                                                   | Does                                                                                     |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `src/lib/permalink.ts`                                                 | `PERMALINK_SEGMENT` (`dd2`), `permalinkPath(id)`, `parsePermalinkId(raw)`                |
| `src/lib/slug.ts`                                                      | `dd2` joins `RESERVED_TOP_LEVEL_SLUGS`                                                   |
| `src/content/page-tree.ts`                                             | pure `segmentsFor` / `pathIndex(rows)` — id → current path                               |
| `src/content/pages.ts`                                                 | `listPagePathIndex(ctx)`, `getPagePathById(ctx, id)`; `listPagePaths` uses `segmentsFor` |
| `src/app/(frontend)/sites/[hostname]/[locale]/dd2/pages/[id]/route.ts` | GET → 302 `Location: localizedPath(path, locale)`, or 404                                |
| `src/content/menus.ts`                                                 | `toNavigation(doc, paths)`; `linksToPages(doc)`                                          |
| `src/content/navigation.ts`                                            | reads `listPagePathIndex` only when a menu has a page link                               |
| `src/collections/Navigation.ts`                                        | link fields `linkType` (`page` \| `address`), `page`, `href`                             |
| `src/lib/page-link.ts`                                                 | `validatePageLink` — page required on a page link, and on the owner's site (§10)         |
| `src/admin/Permalink/PermalinkField.tsx`                               | `ui` field in the page sidebar showing `/dd2/pages/<id>`                                 |

### The flow

1. `/dd2/pages/12` on `a.localhost` → proxy rewrites to `/sites/a.localhost/en/dd2/pages/12` → `route.ts`.
2. `parsePermalinkId` refuses anything but a positive integer with no leading zero → 404.
3. `resolveSite` (unknown host or locale → 404) → `getPagePathById` → `listPagePathIndex`:
   one query for the tenant's published, public pages (`slug`, `parent`), then `pathIndex`.
4. No path (missing, draft, staff-only, other site, unreachable) → 404; else 302 to the path,
   locale-prefixed. `revalidate = 3600`; any page publish purges the site layout-deep.

Menus: a row with `linkType: 'page'` takes `paths.get(pageId)` and ignores `href`; no path →
dropped. A row with no `linkType` (saved before the field) is an address. New links default
to `page`.

### Tests

- `tests/unit/lib/permalink.test.ts`, `tests/unit/page-tree.test.ts`,
  `tests/unit/lib/page-link.test.ts`, `tests/unit/menus.test.ts` (page links)
- `tests/integration/content-layer.test.ts` — `getPagePathById` (move, draft, staff, other
  site), `getNavigation` page links, cross-site menu link refused on write
- `tests/e2e/page-permalinks.spec.ts` — 302 before and after rename + move; 404s; sidebar
  field + axe in both themes

## 10. Buttons, cards and links in the words that point at a page (Jason, 2026-10-29)

The call-to-action button, each card, and the editor's "internal link" can store a page instead
of an address, and render with the path the page has today — the same path index as §9.

### Files

| File                                     | Does                                                                                                                         |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/fields/link.ts`         | `linkFields({ owner, optional, hrefDescription })` — `linkType`, `page`, `href`; used by menus, the call to action and cards |
| `src/lib/page-link.ts`                   | `validatePageLink` — page required on a page link, and on the owner's site (was `menu-page-link.ts`)                         |
| `src/lib/editor.ts`                      | `LinkFeature({ enabledCollections: ['pages'], maxDepth: 0 })`                                                                |
| `src/content/page-tree.ts`               | `PagePaths`, `NO_PAGE_PATHS`, `pageIdOf`, `pathOfPage`                                                                       |
| `src/content/rich-text.ts`               | `toRichText(state, paths?)` — `linkType: 'internal'` + `doc.relationTo: 'pages'` → path                                      |
| `src/content/blocks.ts`                  | `toPageBlocks(layout, paths?)` — call to action, cards, and the words in text and accordion blocks                           |
| `src/content/pages.ts`                   | `getPageByPath` reads `listPagePathIndex`; `listPagePaths` builds the map from its own rows                                  |
| `src/content/post-mapper.ts`, `posts.ts` | `toPost(row, paths?)`; `getPostBySlug` passes the home site's paths                                                          |

### Rules

- `linkType: 'page'` → `paths.get(pageId)`; a stored `href`/`url` beside it is ignored.
- No current path (draft, staff-only, deleted, other site): the call to action is dropped, a
  card keeps its title without a link, a link in the words keeps its words.
- `linkType: 'none'` (cards only, the default) → no link. No `linkType` → an address.
- Callers that only measure or diff the words (`review-status.ts`, `page-diff.ts`) pass no paths.
- The editor's page picker is not filtered by site; a link to another site's page renders as
  words.

### Tests

- `tests/unit/rich-text.test.ts`, `tests/unit/blocks.test.ts` (links to a page),
  `tests/unit/lib/page-link.test.ts`
- `tests/integration/content-layer.test.ts` — body + button on a page (by path and build
  list), cross-site button refused, announcement body
- `tests/e2e/page-permalinks.spec.ts` — button and words follow a renamed page
- `tests/e2e/admin-planes-axe.spec.ts` — a page with a button and cards linking to pages

## 11. Hide from navigation and from search engines (Jason, 2026-10-29)

Two district-only checkboxes, now on the Page settings Page tab (§30) with a third, `hideFromSiteSearch` (Finalsite's "hide from navigation elements" and
"hide from external search engines").

### Files

| File                                                   | Does                                                                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `src/collections/Pages.ts`                             | `hideFromNavigation`, `hideFromSearchEngines` — `districtOnlyField` access; hidden from the school plane by `condition` |
| `src/content/pages.ts`                                 | `inNavigation(doc)` filters `childrenOf` and `listPagePaths`' child lists; `Page.hideFromSearchEngines`                 |
| `src/lib/seo.ts`                                       | `robots.index = indexable && !page.hideFromSearchEngines`; `follow = indexable`                                         |
| `src/app/(frontend)/sites/[hostname]/sitemap/route.ts` | leaves out pages hidden from search engines                                                                             |

### Rules

- Hidden from navigation: out of `Page.children` (so `ChildPageNav` and section menus); still
  served at its path, still in `listPagePaths`, the sitemap and permalinks; hand-added menu links
  unaffected. Null (rows before the field) counts as shown.
- Hidden from search engines: served; `<meta name="robots" content="noindex, follow">`; not in
  the sitemap. On a closed site both halves stay off.
- Hide from the site's own search: not built — Phase 6 search.

### Tests

- `tests/unit/seo.test.ts` (robots), `tests/integration/content-layer.test.ts` (children, build
  list, served, flag), `tests/integration/tenant-isolation.test.ts` (school manager cannot set
  either), `tests/e2e/page-options.spec.ts` (noindex + sitemap on School B)

## 12. Linked pages — internal redirect (Jason, 2026-10-29)

A district-only Page setting (§13): visiting the page sends the visitor to a page on the same site
or a district page. Never an outside address. "Reuse content" is the next PR.

### Files

| File                                                                    | Does                                                                                                                                                                                                  |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/Pages.ts`                                              | `linkMode` (`none` \| `redirect`), `linkTo` (`site` \| `district`), `linkTarget`, `districtLinkTarget` (`custom.crossTenant`, filter `tenant.type = district`); district-only; `linkMode` list column |
| `src/lib/linked-page.ts`                                                | `validateLinkTarget`, `redirectHref(target, currentHost, locale, port?)`, `isLocalHost`                                                                                                               |
| `src/collections/hooks/linked-page.ts`                                  | `validateLinkMode` — looks up the target, reads omitted fields from the stored page                                                                                                                   |
| `src/content/pages.ts`                                                  | `resolveRedirects` → `Page.redirect` (`{ path, hostname }` \| null); `isLive` drops dead-end linked pages from the resolver, children and `listPagePaths`                                             |
| `src/app/(frontend)/sites/[hostname]/[locale]/[[...segments]]/page.tsx` | `redirect()` (307); `localPort` reads `host` only between `*.localhost` sites; no metadata                                                                                                            |
| `src/app/(frontend)/sites/[hostname]/sitemap/route.ts`                  | leaves out linked pages                                                                                                                                                                               |
| `src/collections/hooks/revalidate-on-publish.ts`                        | `pageRevalidationTargets` — own site + sites of pages linked to it                                                                                                                                    |
| `src/admin/LinkedPage/`                                                 | `LinkedIcon`, `LinkedPageCell` ("Linked" + chain mark); also on "Update a page"                                                                                                                       |

### Rules

- Target required; not the page itself; "this site" = same tenant; "district" = a district
  page; not itself a linked page (no chains or loops).
- Target not live (draft, staff-only, deleted): the linked page 404s and leaves the section menus
  and the build list.
- A target's publish revalidates every site with a page linked to it.

### Tests

- `tests/unit/lib/linked-page.test.ts`
- `tests/integration/content-layer.test.ts` (both targets, build list, dead end, refusals),
  `tests/integration/linked-page-revalidation.test.ts`, `tests/integration/tenant-isolation.test.ts`
- `tests/e2e/linked-pages.spec.ts` — 307s, sitemap, rename follows, 404, the "Linked" mark + axe
  on both planes in both themes

## 13. The district page toolbar and Page settings (Jason, 2026-10-29)

His Finalsite workflow: the page's contents, and along the bottom History, Clone, Delete,
Unpublish and a gear opening Page settings. District only, saved pages only; school managers'
forms are unchanged. Save and Publish stay in Payload's header.

### Files

| File                                             | Does                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/PageToolbar/PageToolbar.tsx`          | `ui` field `pageToolbar` (last in main): History link → `/versions`; Clone → `POST /api/pages/:id/duplicate`; Delete → `ConfirmationModal` + `DELETE`; Unpublish → `ConfirmationModal` + `PATCH { _status: 'draft' }`; the gear                                                                     |
| `src/admin/PageToolbar/PageSettingsHeader.tsx`   | `pageSettingsHeader` (first in main): heading, Close, the "needs a title/address" alert; `PageSettingsFooter` (last in sidebar): Done                                                                                                                                                               |
| `src/admin/PageToolbar/page-settings.ts`         | `SETTING_CLASS`, `SETTING_PATHS`, `REQUIRED_SETTINGS`, `missingRequired`, events                                                                                                                                                                                                                    |
| `src/admin/PageToolbar/page-settings.css`        | global: hides `.dd2-page-setting` when `.document-fields:has(#page-toolbar)`; `[data-page-settings='open']` turns `.document-fields` into the dialog showing only them                                                                                                                              |
| `src/collections/Pages.ts`                       | `admin.className: SETTING_CLASS` on title, slug, pageType, parent, visibility, meta, publishAt, linkMode, linkTo, linkTarget, districtLinkTarget, hideFromNavigation, hideFromSearchEngines (+ `PermalinkField`); `beforeDuplicate` on title (`(copy)`), slug (`freeSlugForCopy`), publishAt (null) |
| `src/collections/hooks/revalidate-on-publish.ts` | `stillLive` dep + `liveStillPublished(collection)` — an unpublish revalidates (pages, posts)                                                                                                                                                                                                        |

### The dialog

- Opening sets `data-page-settings`, `role="dialog"`, `aria-modal`, `aria-labelledby` on
  `.document-fields`, makes every element outside it `inert`, focuses the heading.
- Close, Done and Escape close it and return focus to the gear — unless title or slug is empty
  (`missingRequired`): it stays, alerts, and focuses the field.
- A setting with `valid === false` in form state opens it.
- Payload renders a group's fields as they near the view (`RenderIfInViewport`), so the search
  fields appear as the dialog is scrolled.

### Tests

- `tests/unit/admin/page-settings.test.ts`, `tests/unit/access/revalidate-on-publish.test.ts`
  (unpublish), `tests/integration/page-clone.test.ts`,
  `tests/integration/linked-page-revalidation.test.ts` (`liveStillPublished`)
- `tests/e2e/page-toolbar.spec.ts` — closed/open + axe in both themes, Escape and focus, the
  address change, the required-title guard, History, Clone, Delete, Unpublish (404 at once), the
  school form unchanged; `tests/e2e/support/page-settings.ts` (`openPageSettings`)

## 14. Linked pages — reuse content (Jason, 2026-10-29)

`linkMode: 'reuse'`: the page shows a DISTRICT page's title and content at its own address.
District picker only (`districtLinkTarget`); district-only, in Page settings (§13).

### Files

| File                                                                    | Does                                                                                                                                                                                      |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/linked-page.ts`                                                | `validateLinkTarget` for `reuse` (district page, not itself, not linked); `withLocalPort`                                                                                                 |
| `src/content/pages.ts`                                                  | `resolveLinks` (was `resolveRedirects`) → `{ redirect }` or `{ reuse: from, source, paths }`; `toDomain` takes the source's title, body, layout, SEO text; `menuTitle`; `Page.reusedFrom` |
| `src/content/rehome-links.ts`                                           | `mapRichTextLinks`, `mapBlockLinks`; `rehomeRichText`/`rehomeBlocks` give paths the district origin                                                                                       |
| `src/lib/seo.ts`                                                        | canonical + language alternates → the district original when `reusedFrom`; OG `url` stays the school's                                                                                    |
| `src/app/(frontend)/sites/[hostname]/[locale]/[[...segments]]/page.tsx` | renders the reused page; between `*.localhost` sites adds the visitor's port to its district links                                                                                        |
| `src/app/(frontend)/sites/[hostname]/sitemap/route.ts`                  | leaves out reuse pages                                                                                                                                                                    |

### Rules

- Source: a published, public district page that is not itself linked; else the reuse page 404s
  and leaves menus and the build list.
- The school page keeps its address, place in the tree, children, visibility and hide options;
  title, words, sections and search text are the district page's. Menus name it by the district
  title.
- Links in the reused content that are paths become district addresses; full addresses,
  `mailto:` and `tel:` are unchanged. Data blocks (feeds) resolve for the school's site.
- A source's publish revalidates every site reusing it (`pageRevalidationTargets`, §12).

### Tests

- `tests/unit/lib/linked-page.test.ts` (reuse, `withLocalPort`), `tests/unit/rehome-links.test.ts`,
  `tests/unit/seo.test.ts` (canonical)
- `tests/integration/content-layer.test.ts` — reuse by path and build list, menu title, dead
  source, school-page source refused
- `tests/e2e/linked-pages.spec.ts` — the school page shows the district's heading and words,
  links to the district site, canonical, not in the sitemap, follows an edit; Page settings with
  reuse chosen + axe in both themes

## 15. Board-first announcements for the district (Jason, 2026-10-29)

> **Superseded by §17** (2026-11-04): the "New announcement" link now opens the announcements
> screen on that board with the headline showing; `new-post-route.ts` is gone and `boardById`
> takes `(payload, user, id)`. Kept below as the record of what shipped in #61.

Finalsite is board-first: open a board, then create a post on it. The boards screen (§8) gives each
board a "New announcement" link to `/admin/new-post?board=<id>`; the school's new-post screen (§3)
serves the district with the board fixed.

| File                                                           | Holds                                                                                                                                                                                                 |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/SchoolPlane/new-post-route.ts`                      | `newPostRoute(user, board)` (pure): school manager → `school`; district admin with one numeric `board` → `district`; district admin without → redirect `BOARDS_PATH`; anyone else → redirect `/admin` |
| `src/admin/SchoolPlane/school-data.ts`                         | `boardById(req, id)` — the board read as the user; `label` "Site · Folder → Board"                                                                                                                    |
| `src/admin/SchoolPlane/NewPostView.tsx`                        | district: board unreadable → `BOARDS_PATH`; "Back to announcement boards"; `#new-post-board` "On the board {label}"; `NewPostForm` with that one board (no choice shown)                              |
| `src/admin/Boards/BoardsListView.tsx` (removed 2026-12-03, §8) | per board: its link, and "New announcement" — accessible name "New announcement on {site} · {folder} → {board}" (visually hidden tail)                                                                |

### Flow

`NewPostForm` creates the draft through REST as the user with `tenant` from the board, so
Payload's site question (multi-tenant `assign-tenant` modal) never opens; then the post's own form,
where the district publishes as usual.

### Tests

- `tests/unit/admin/school-plane.test.ts` — `newPostRoute`
- `tests/e2e/boards-view.spec.ts` — board → headline → the post's form on that board, draft, no site
  question; `/admin/new-post` with no board → the boards screen
- `tests/e2e/admin-planes-axe.spec.ts` — "post an announcement on a board", both themes

## 16. A school manager's school, and creating from a list (Jason, 2026-11-04)

A school manager sees their school named, never a tenant control, and gets a create button on the
two lists they work in. The district's admin is unchanged.

| File                                        | Holds                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/SchoolPlane/school-plane.ts`     | `listTaskFor(collection)` (pure): `pages` → "Add a page" `/admin/new-page`, from `SCHOOL_TASKS`; else null (`posts` has its own screen, §17). `schoolNamesLabel(names)`                                                                                                                                             |
| `src/admin/SchoolPlane/school-data.ts`      | `schoolsOf(payload, user)` — the user's tenants by name; `listMySchools(req)` delegates to it                                                                                                                                                                                                                       |
| `src/admin/SchoolPlane/SchoolNameNav.tsx`   | `admin.components.beforeNavLinks`: school manager → `#nav-school` "Your school {name}"; else nothing                                                                                                                                                                                                                |
| `src/admin/SchoolPlane/YourSchoolField.tsx` | `users.yourSchool` (ui field, school manager only): `#your-school` "Your school {name}" on `/admin/account`                                                                                                                                                                                                         |
| `src/admin/SchoolPlane/ListTaskButton.tsx`  | `beforeListTable` on `pages` (`clientProps.collection`): school manager → `#list-task` linking to `listTaskFor`; else nothing                                                                                                                                                                                       |
| `src/collections/Tenants.ts`, `Users.ts`    | `admin.hidden` unless district admin — out of the manager's menu; read access unchanged                                                                                                                                                                                                                             |
| `src/collections/Users.ts`                  | `tenants` declared with the plugin's `tenantsArrayField` (`includeDefaultField: false` in `payload.config.ts`), schema unchanged; it, `roles`, `entraObjectId`, `autoApprove`, `isBreakGlass` and `lastLoginAt` share `notForSchoolManagers` (`admin.condition`): a manager sees email, name, password, Your school |

### Why a button and not Payload's Create New

`postsCreateAccess` / `pagesCreateAccess` need the incoming `tenant`; Payload's permission check
for Create New sends no data, so it is false for a school manager. The access functions are left
as they are; the list leads to the task screen instead.

### Tests

- `tests/unit/admin/school-plane.test.ts` — `listTaskFor`, `schoolNamesLabel`
- `tests/e2e/school-plane.spec.ts` — the menu names School A with no Tenants/Users; the account
  page shows "Your school" with no tenants or roles field; each list's button reaches its task;
  the district keeps Tenants, Users, Create New and no task button
- `tests/e2e/admin-planes-axe.spec.ts` — the manager's pages list, posts list and account, both themes

## 17. The announcements screen (Jason, 2026-11-04)

> **Reworked 2026-12-02** — renamed **Posts**; "Create post" opens its own New post screen; New
> board; Delete. See `docs/phases/06-media-documents-search.md` §19. The rules below still hold
> except where that section says otherwise.

Finalsite's Posts module, at "News and announcements" (`/admin/collections/posts`), for both
planes: each site's folders, a folder's boards, a board's posts newest first, and "Create post" at
the top right. Payload's flat posts list is replaced (`views.list.Component`).

| File                                                           | Holds                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/Announcements/announcements.ts`                     | pure: `boardFromQuery` (one numeric `board` or null), `boardHref` `…/posts?board=<id>`, `createPostHref` `…/posts?board=<id>&new=1`, `wantsNewPost` (`new=1`), `findBoard(tree, id)` → site/folder/board, `soleBoard(tree)`, `announcementStatus(doc, 'district' \| 'school')`                                       |
| `src/admin/Announcements/AnnouncementsView.tsx`                | reads tenants, folders, boards and the board's posts AS THE VIEWER (`overrideAccess: false`; posts `draft: true`, 25 a page, `page`); `boardTree`; selected = `?board` or the viewer's sole board; `#board-heading`, `#create-post`; `new=1` → `#new-post` with `NewPostForm` on that board (`boardById`) and Cancel |
| `src/admin/Announcements/Announcements.module.css`             | tree beside the board ≥60rem, stacked below; Payload theme variables                                                                                                                                                                                                                                                 |
| `src/admin/SchoolPlane/NewPostView.tsx`                        | `/admin/new-post[?board]` → `createPostHref(board)` or `/admin/collections/posts?new=1`                                                                                                                                                                                                                              |
| `src/admin/SchoolPlane/NewPostForm.tsx`                        | `focusOnOpen` puts the cursor in the headline                                                                                                                                                                                                                                                                        |
| `src/admin/SchoolPlane/school-data.ts`                         | `boardById(payload, user, id)`; `listMyBoards` removed                                                                                                                                                                                                                                                               |
| `src/admin/Boards/BoardsListView.tsx` (removed 2026-12-03, §8) | "New announcement" → `createPostHref(board)`                                                                                                                                                                                                                                                                         |

### Rules

- The district sees every site, folders or not, and "Manage folders and boards"; a school manager
  sees only sites they have folders on, and lands on their board when they have exactly one.
- A board not in the viewer's tree (another school's, or removed) → "That board can't be opened":
  no posts, no Create post, no headline.
- Status words: district Published / Draft / Waiting for approval / Sent back; school On the
  website / Not sent yet / Sent for approval / Needs changes. A waiting change outranks published.

### Why the headline, not Payload's create form

Payload's create view checks create access with no `tenant`, which `postsCreateAccess` refuses a
school manager by design; and with `drafts.validate` it cannot autosave until the required `slug`
exists. The headline creates the draft on the board as the user, so the words autosave from the
first keystroke.

### Tests

- `tests/unit/admin/announcements.test.ts` — every pure function above
- `tests/e2e/announcements.spec.ts` — district: sites, board chosen (`aria-current`), the post's row
  and status, Create post focuses the headline, Cancel; school: their board in their words, no
  School B; School B's board by address opens nothing; two boards → "Choose a board" → Athletics →
  Scores → the post is filed there
- `tests/e2e/boards-view.spec.ts`, `school-plane.spec.ts` — the boards screen and the school list
  lead here
- `tests/e2e/admin-planes-axe.spec.ts` — the screen with a board open and with none, district and
  school, both themes
- `tests/e2e/support/fixture-posts.ts` — fixtures file on School A's "News" by name

## 18. The district dashboard (Jason, 2026-11-04)

`04` §3.1, laid out as Jason chose: ① Approvals ② Needs freshening ③ Recent activity, then the
auto-approval panel, then Payload's cards under "Everything else". Sync status, live alerts and
the work queues join as their modules land.

**Needs attention (2026-11-12):** above the panels, one Payload `Banner` per thing to act on, each
banner a link to where it is fixed, the section drawn only when there is something: overdue
approvals (`warning`, to `/admin/approvals`; said here instead of in the Approvals panel), then
each feed calendar whose last copy failed (`error`, to the calendar), by site and calendar. A feed
failure otherwise shows only on that calendar's own form.

**Approval cards (2026-11-12):** in the Approvals panel, one Payload `Card` per kind — "2 pages
waiting", "No announcements waiting" — always both. Each card's link (Card lays it over the
whole card, named by `buttonAriaLabel`) opens the queue at that kind: `/admin/approvals?kind=pages`
or `?kind=posts`, which says "Showing pages only." with "Show everything waiting". Any other
`kind` is the whole queue.

**Activity pills (2026-11-12):** each Recent activity row carries what happened as a Payload
`Pill` beside the site's name — Published / Approved / Auto-approved (`success`), Sent / Sent back
(`warning`), Deleted (`error`), Scheduled / Expired / Restored (`light-gray`). The sentence says
it in full, so the pill is `aria-hidden` and color is never the only cue. Wrapped in `<div>`s:
Pill renders a `<div>`.

**Freshness table (2026-11-12):** Needs freshening is one Payload `Table` (condensed) — Site · What ·
Last changed — of stale sites ("The whole site") and stale key pages ("Home page: <title>", linked),
a site with nothing published first, then oldest first whichever kind it is. Table is built for
list views, so each column names a stand-in text field and is handed its rendered cells in row
order (`column()` in `DistrictDashboard.tsx`). Scrolls inside the panel on a narrow screen.

| File                                        | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/dashboard.ts`                      | pure: `needsAttention({ overdue, feedFailures })` → `{ type, text, href }[]`; `approvalCards(waiting)` → `{ id, title, href, label }[]`; `activityRow` → also `tag: { label, style }`; `staleSites` → also `at`; `freshnessRows(sites, pages, tz)` → `{ id, site, what, href, when }[]`; `approvalSummary(waiting, now, tz)` (count, oldest via `describeWait`, overdue); `STALE_DAYS` 90; `staleSites(sites, last, now, tz)` (none published first, then oldest); `keyPageKind` (top-level `home`, `contact`, `calendar`); `staleKeyPages`; `CONTENT_ACTIONS`; `activityRow(event, now, tz)` |
| `src/admin/Dashboard/dashboard-data.ts`     | reads AS THE USER: `findWaiting` (each tagged with its `collection`), `findSites`, `findLastPublished` (one windowed read per collection, then newest per quiet site), `findKeyPages`, `findRecentActivity` (content actions, newest 10), `findFeedFailures` (feed calendars with a non-empty `feedError`, with site names)                                                                                                                                                                                                                                                                   |
| `src/admin/Dashboard/DistrictDashboard.tsx` | `beforeDashboard`, district only: `#district-dashboard` h1, `#attention-panel` (only when needed; `<ul>` of `Banner`s, underlined), `#approvals-panel` (with `#approval-card-pages`, `#approval-card-posts`), `#freshness-panel`, `#activity-panel`; `EverythingElseHeading` `#everything-else`                                                                                                                                                                                                                                                                                               |
| `src/admin/Approvals/queue-filter.ts`       | pure: `queueKindFrom(searchParams)`, `filterQueue(items, kind)`, `queueSummary(count, kind)`, `kindWords`; used by `ApprovalsView`                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/lib/queue-age.ts`                      | `localDay`, `DAY` now exported                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `src/payload.config.ts`                     | `beforeDashboard`: `DistrictDashboard`, `GrantsPanel`, `EverythingElseHeading`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

`WaitingBanner.tsx` and `countWaiting` are removed: the Approvals panel replaces them.

### Rules

- "Published" = the main row with `_status: published`; its `updatedAt` is when it last went live.
- Stale = older than 90 days (exactly 90 is not). A site with nothing published is listed first.
- Activity: submit, request-changes, approve, auto-approve, publish, restore, delete. No sign-ins
  or account changes (Jason, 2026-11-04). A deleted item has no link.

### Tests

- `tests/unit/lib/dashboard.test.ts` — every pure function
- `tests/integration/dashboard.test.ts` — the reads in Postgres: top-level home only, drafts
  ignored, content actions only; a school manager sees their own site, no activity, no other
  site's last change; a failed feed is found with its site and problem, a working one is not, a
  school manager reads only their own site's
- `tests/e2e/district-dashboard.spec.ts` — panel order, a sent page counted and in the activity
  with its link, no sign-ins; a failed feed (`.invalid`, run through the jobs endpoint) is a
  banner linking to its calendar, axe in both themes; a sent page's card opens the pages-only
  queue (status line, "Showing pages only.", no announcements) and "Show everything waiting" goes
  back, axe on both screens in both themes; a sent page's activity row has a hidden "Sent" pill; a new empty site is a table row — "The whole site", "Nothing published yet" — above any dated row, axe in both themes; `tests/unit/admin/queue-filter.test.ts`; `approval-queue.spec.ts` — the panel links to the queue;
  `admin-planes-axe.spec.ts` — the whole dashboard, both themes

## 19. Announcement dates: Start, Expires, Featured until (Jason, 2026-11-04)

District only. Set in the approval queue as an announcement is approved, or on the district's post
form. No end date. Expires = unpublished entirely.

| File                                                        | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/post-dates.ts`                                     | pure: `checkPostDates(input, now)` → `{ dates, schedules }` or per-field errors (past Start → null; Expires after go-live; Featured until future and ≤ Expires); `isFeatured`                                                                                                                                                                                                                                                        |
| `src/collections/Posts.ts`                                  | `publishAt`, `expiresAt`, `featuredUntil` (date, day + time, sidebar; read/create/update `districtOnlyField`; hidden from schools); `reviewState` option `scheduled`; `beforeChange: [postDatesHook, publishGate, …]`; endpoint `postScheduleEndpoint`                                                                                                                                                                               |
| `src/collections/hooks/scheduled-dates.ts`                  | `postDatesHook`: checks only CHANGED dates; publish + future Start on a never-live post → draft + `scheduled`, on a live post → ValidationError; republish clears a passed Expires. `SCHEDULED_RUN` / `scheduledRunOf(req)` — the job's `publish` / `expire` mark                                                                                                                                                                    |
| `src/access/review-state.ts`                                | state `scheduled`; district `requested: 'scheduled'` needs `schedules` (a future Start), not from `changes-requested`, keeps the submitter; a school's save drops it to `editing`                                                                                                                                                                                                                                                    |
| `src/access/posts.ts`                                       | `isPublishingWrite` counts a `publishAt`, as pages                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/collections/hooks/publish-gate.ts`                     | a Start counts only when the write CHANGES it (Payload merges the stored doc into every write); the job's `publish` mark passes                                                                                                                                                                                                                                                                                                      |
| `src/collections/hooks/review-state.ts`                     | passes `schedules`; job `publish` clears review fields, `expire` changes nothing                                                                                                                                                                                                                                                                                                                                                     |
| `src/collections/endpoints/approve.ts`                      | posts: body may carry the dates → `checkPostDates` (400 + `errors`); `approveDocument(…, dates)` — schedules → `draft: true` save with `reviewState: 'scheduled'`; else publish with the dates. `publishable` exported                                                                                                                                                                                                               |
| `src/collections/endpoints/schedule.ts`                     | `runSchedule(req, now)`: scheduled + Start ≤ now → publish the latest version if still `scheduled`; published + Expires ≤ now → `_status: draft`; Featured until passed in the last 10 min → `revalidatePost`. `POST /api/schedule/run` (root endpoint) (district, or `x-dd2-schedule-key` = HMAC of `PAYLOAD_SECRET`). `scheduleTask` every 5 min calls it on `DD2_INTERNAL_URL` or `127.0.0.1:$PORT`; on failure sweeps in-process |
| `src/collections/hooks/revalidate-on-publish.ts`            | `revalidatePost` (moved from `Posts.ts`, named for the job)                                                                                                                                                                                                                                                                                                                                                                          |
| `src/content/posts.ts`                                      | `listPosts`: featured (`featuredUntil > now`) first, then the rest; each newest first                                                                                                                                                                                                                                                                                                                                                |
| `src/admin/Approvals/ApprovalDates.tsx`, `ApprovalItem.tsx` | posts: "Set dates" `<details>`, three `ScheduleTimeInput` pickers (Day + five-minute Time list); checked client-side with `checkPostDates`, then `stepErrors` (between steps → `STEP_REFUSAL`); a future Start makes "Approve and schedule"; outcome "Approved. … goes live on …"                                                                                                                                                    |
| `src/lib/audit.ts`, `src/lib/dashboard.ts`                  | actions `schedule` ("Goes live …") and `expire`; the job's publish summary "At its scheduled time"; activity sentences                                                                                                                                                                                                                                                                                                               |
| `src/lib/review-emails.ts`                                  | outcome `scheduled` (approved, goes live on …); `scheduled` → published = `approved`                                                                                                                                                                                                                                                                                                                                                 |
| `src/admin/Announcements/announcements.ts`, `SchoolPlane/*` | `scheduled`: district "Scheduled", school "Approved, goes live later"; school recent submissions include it (posts only)                                                                                                                                                                                                                                                                                                             |

### Why an endpoint for the job

`revalidatePath` works only in Route Handlers and Server Functions; a job outside a request cannot
refresh the public pages, which otherwise revalidate hourly. The task calls the endpoint so the
sweep runs inside a request.

### Tests

- `tests/unit/lib/post-dates.test.ts`; `review-state.test.ts`, `posts.test.ts`, `publish-gate.test.ts`
  (a changed vs carried Start); `audit.test.ts`, `dashboard.test.ts`, `review-emails.test.ts`,
  `announcements.test.ts`, `school-plane.test.ts`
- `tests/integration/schedule.test.ts` — approve-for-later stays off the site and leaves the
  queue; goes live only at its time; a school's edit after approval is not published by waiting;
  schools cannot set or read the dates; the district form schedules a new post and refuses a Start
  on a live one; Expires unpublishes and is audited; republishing clears a passed Expires
- `tests/integration/content-layer.test.ts` — featured first, then back in date order
- `tests/e2e/post-dates.spec.ts` — "Approve and schedule"; a wrong date beside its field + axe,
  both themes; the district form has the dates, a school's has none; the endpoint refuses others

## 20. A page's Start, acted on (Jason, 2026-11-04)

Pages had a `publishAt` in Page settings that nothing acted on. It now works the way an
announcement's Start does (§19).

| File                                       | Holds                                                                                                                                                                                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/hooks/scheduled-dates.ts` | `makeDatesHook(fields, noun)`; `postDatesHook` (three dates), `pageDatesHook` (Start only)                                                                                                                                              |
| `src/collections/Pages.ts`                 | `beforeChange: [pageDatesHook, publishGate, …]`; `publishAt` labelled Start, day + time, read/create/update district-only, hidden from schools; `reviewState` option `scheduled`; `beforeDuplicate` → null on `reviewState` (posts too) |
| `src/collections/endpoints/schedule.ts`    | `runSchedule` publishes scheduled pages and posts (results as `collection/id`); expiry and featured stay posts-only. `scheduleEndpoint` is a ROOT endpoint: `POST /api/schedule/run`; task slug `publishSchedule`                       |
| `src/lib/review-emails.ts`                 | `scheduled` email per noun: a page's reads "your changes … They go live on …"                                                                                                                                                           |
| `src/admin/SchoolPlane/school-data.ts`     | recent submissions include `scheduled` for pages and posts                                                                                                                                                                              |

Rules as §19: publishing with a Start to come schedules a page that is not live; a live page with a
new Start is refused; a school's edit drops the schedule; a clone is never scheduled.

### Tests

- `tests/integration/schedule.test.ts` — a page published with a Start to come stays a draft and goes
  live at its time; a school can still edit it and cannot read the Start, and its edit is not
  published; a Start on a live page is refused
- `tests/integration/page-clone.test.ts` — a clone of a scheduled page is not scheduled
- `tests/unit/lib/review-emails.test.ts` — the page wording
- `tests/e2e/post-dates.spec.ts` — Start in Page settings; none on a school's page form;
  `review-state-fields.spec.ts` counts four states

## 21. Two page types, and Columns (Jason, 2026-11-04)

Page types are `standard` ("Page", school-editable words) and `composed` (district blocks). The
five fixed types are gone. Data arrives as components the district places: Columns now; Calendar
and Directory with their modules; Shared content (COPE) next.

| File                                                            | Holds                                                                                                                                                                                           |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/content/types.ts`                                          | `PageType = 'standard' \| 'composed'`; `FIXED_PAGE_TYPES = ['standard']`; `ColumnsBlock` / `ResolvedColumnsBlock`; `ResolvedPageBlock` excludes the stored `ColumnsBlock`                       |
| `src/collections/Pages.ts`                                      | `pageType` options Page / Composed (district only)                                                                                                                                              |
| `scripts/collapse-page-types.sql`                               | one-off: old types → `standard` on `pages` and `_pages_v`. Plain SQL — run with `psql` BEFORE Payload starts, which pushes the narrowed enum                                                    |
| `src/admin/SchoolPlane/school-plane.ts`, `NewPageForm.tsx`      | no kind question: `checkNewPage` is title + school; the form creates `pageType: 'standard'`                                                                                                     |
| `src/lib/dashboard.ts`, `src/admin/Dashboard/dashboard-data.ts` | key page = each site's top-level `home` only                                                                                                                                                    |
| `src/admin/Approvals/page-diff.ts`                              | type labels Page / Composed                                                                                                                                                                     |
| `src/collections/blocks/index.ts`                               | `columnsBlock`: optional `heading`; `columns` array 2–3 of { optional `heading`, `content`: blocks = the library minus columns }. Nested rows live in the same `pages_blocks_*` tables, by path |
| `src/content/blocks.ts`                                         | `toColumns`: ≤3 columns, each `toPageBlocks(content)` without columns; an empty column kept; all empty → dropped                                                                                |
| `src/content/resolve-blocks.ts`                                 | `columns`: each column's blocks resolved recursively (a feed in a column fills)                                                                                                                 |
| `src/blocks/Columns/levels.ts`                                  | `columnLevels(base, { blockHeading, columnHeading })` → block / column / content levels, clamped at h6                                                                                          |
| `src/blocks/Columns/Columns.tsx`, `.module.css`, `.stories.tsx` | grid: 1 column; ≥48rem 2 across; ≥64rem 3 across for three; `renderBlocks` prop = `BlockList` (no circular import)                                                                              |
| `src/blocks/BlockList.tsx`                                      | `case 'columns'` → `Columns` with `renderBlocks={(blocks, level) => <BlockList …/>}`                                                                                                            |

### Tests

- `tests/unit/blocks.test.ts` — columns mapping; `tests/unit/components/columns-levels.test.ts`
- `tests/unit/admin/school-plane.test.ts`, `tests/unit/lib/dashboard.test.ts`, `page-diff`,
  `pages`, `publish-gate` — the two types
- `tests/integration/content-layer.test.ts` — a feed inside a column resolves;
  `tests/integration/dashboard.test.ts` — the front page is the key page
- `tests/e2e/columns.spec.ts` — h2 / h3 per column / h4 inside; side by side at 1280, stacked in
  reading order at 375 with no sideways scroll; axe. `admin-planes-axe` — the page form with
  columns, both themes. `school-plane`, `phase-4-exit` — Add a page asks no kind
- Storybook `Blocks/Columns` — four stories through `BlockList`, the component gate LTR + RTL

## 22. Schools compose with the simple components (Jason, 2026-11-04 — "level B")

A school manager edits, adds, removes and reorders the SIMPLE components — Text, Button, Cards,
Accordion, Divider — on their own school's pages, around the district's components, and sends the
change for approval. The district's components (Columns, News feed, Embed, Section menu, and any
block added later until it is named) stay exactly as the district set them. Inside the district's
Columns the same rules apply again: a school writes in a column; the columns themselves do not
change. Converting every page to composed is the next PR.

| File                                    | Holds                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/access/school-layout.ts`           | PURE. `SCHOOL_BLOCKS`; `checkSchoolLayout(stored, incoming)` → `{ ok }` or `{ ok: false, reason }` — the district's components, by `id`, same order, unchanged (`sameComponent`, key-order and null-insensitive); Columns: frame unchanged, each column's `content` recursively. Unknown block = district's. `schoolPalette(current)` = simple + kinds already present |
| `src/collections/hooks/publish-gate.ts` | `schoolLayoutGate` (replaces `composedPagesAreDistrictOnly`): no user → trusted server code, passes; district → passes; school manager → `checkSchoolLayout(originalDoc.layout, data.layout ?? originalDoc.layout)`, refusal = `ValidationError` on `layout` with the reason; any other user → `Forbidden` if it sends a non-empty `layout`                            |
| `src/access/pages.ts`                   | the `isComposedWrite` check gone from create and update access; `canComposePages` (district) now means "may place any component"                                                                                                                                                                                                                                       |
| `src/collections/Pages.ts`              | `beforeChange: [pageDatesHook, publishGate, schoolLayoutGate, applyReviewState]`; `layout` field access `composesField` (district or school manager); `filterOptions` → `schoolPalette(siblingData.layout)` for a user who `sendsForApproval`                                                                                                                          |
| `src/collections/blocks/index.ts`       | `columnsBlock.columns[].content` `filterOptions` → `schoolPalette(siblingData.content)` for the same users                                                                                                                                                                                                                                                             |
| `src/admin/Approvals/page-diff.ts`      | `diffLayout(live, proposed)` → `{ changes: SectionChange[], unchanged }`; a change is added / removed / changed / moved, with `kind` (form words), `summary` (shortened), `where` ("In column 2 of …"), and line `words` for changed Text. Moved = outside the longest run kept in order. `diffPage` sets `sections` when any changed                                  |
| `src/admin/Approvals/PageDiffView.tsx`  | "Changes to the sections of the page (N sections unchanged)": one line per change, e.g. "Added Text: …"                                                                                                                                                                                                                                                                |

Why `filterOptions` includes the kinds already present: Payload refuses to save a block its picker
does not allow, so without them a school could not save a page that carries a news feed. Offering
the kind does not let a school add one — the hook refuses that.

### Tests

- `tests/unit/access/school-layout.test.ts` — add / edit / remove / reorder simple components
  pass; adding, removing, editing or moving a district component is refused; Columns frame vs
  column contents; unknown block types deny; `schoolPalette`
- `tests/unit/access/publish-gate.test.ts`, `tests/unit/access/pages.test.ts` — the gate per role;
  composed writes no longer refused by access
- `tests/unit/admin/layout-diff.test.ts` — `diffLayout`: added, removed, changed Text as lines,
  changed other, one moved section only, changes inside columns, shortening, malformed input
- `tests/integration/tenant-isolation.test.ts` — over the real API: a school creates a composed page
  from simple components; cannot place a news feed, columns or an embed; cannot remove or change
  the district's component on its own page; still cannot compose another school's page
- `tests/e2e/school-composition.spec.ts` — a school's picker offers Text and not Columns / Video /
  Section menu; adds a Text section and sends it; the stored draft is `submitted` with
  `richText, feed, richText`; the page form axe, both themes; the queue reads "Added Text: …" and
  "(2 sections unchanged)". `tests/e2e/support/fixture-pages.ts` `deletePage` releases Payload's
  document lock (`payload-locked-documents`) before deleting, since an open edit form leaves one

## 23. Every page composed — the expand step (Jason, 2026-11-04)

**Superseded by §24:** the contract step deleted every file below that exists only for the switch.

A page's words are a Text section now, on every page. This is the EXPAND half of retiring `body`
and the `standard` page type: nothing new is written to either, existing pages are converted
once, and the renderer still reads both. The CONTRACT half — dropping the `body` column and the
`standard` value — is a later PR, after `compose:pages` has run on every database.

| File                                     | Holds                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/compose-page.ts`                | PURE. `hasWords(body)` — any non-blank text, or a placed leaf (not a line break); `composeBody(body, layout)` → `{ changed, layout }`: a Text section (`richText`, no id) holding the body, ON TOP of the sections; no words → unchanged                                                                    |
| `src/collections/hooks/compose-body.ts`  | `composeBodyOnWrite`, FIRST `beforeValidate` on pages: words sent in `body`, else the stored ones, become a Text section on top of the sections sent (else stored); `body` → null; `pageType` → `composed` on every write. `body: null` sent = emptied, nothing moves. Catches restores, clones, API writes |
| `src/lib/compose-existing-pages.ts`      | `composeExistingPages(payload, { ids? })` → `{ converted }`. Lists the MAIN table (a versions `find` reads `id` as the version's). Per page: live and needing it → republished converted; then a newer draft (waiting, or never published) → written again converted, on top. A converted page is skipped   |
|                                          | `COMPOSING_PAGES` / `composingPagesOf(req)`: the mark on those writes (no user). `publishGate` lets a marked user-less publish through; `applyReviewState` keeps the review fields the write carries; `notify-review-outcome` sends nothing. Audit records them as System                                   |
| `scripts/compose-pages.ts`               | `pnpm run compose:pages` — runs it over every page; logs the ids                                                                                                                                                                                                                                            |
| `src/collections/Pages.ts`               | `body` and `pageType` `admin.hidden`; `pageType` default `composed`; `layout` shown on every page (no condition), labelled "Add Section"; Columns' `content` too                                                                                                                                            |
| `src/admin/SchoolPlane/NewPageForm.tsx`  | creates `pageType: 'composed'`, no sections (an empty Text would fail its required Words)                                                                                                                                                                                                                   |
| `src/admin/PageToolbar/page-settings.ts` | `pageType` out of the settings                                                                                                                                                                                                                                                                              |
| `src/admin/Approvals/page-diff.ts`       | no "Page type" row                                                                                                                                                                                                                                                                                          |
| `src/lib/seo.ts`                         | description fallback: SEO description → `body`'s first paragraph → the first TOP-LEVEL Text section's first paragraph → the site's                                                                                                                                                                          |
| `scripts/seed.ts`                        | seeded pages are one Text section, `body: null` sent (so an unconverted database does not get the words twice)                                                                                                                                                                                              |

Order on an existing database: `pnpm run compose:pages`, then anything else (seed, deploy).

### Tests

- `tests/unit/lib/compose-page.test.ts` — on top, ids and order kept, empty bodies, headings,
  malformed layout
- `tests/unit/access/compose-body-hook.test.ts` — sent words, stored words, sent layout wins,
  emptied body, converted page untouched
- `tests/unit/access/publish-gate.test.ts` — the mark: user-less passes, unmarked refused, a school
  manager with the mark refused
- `tests/unit/seo.test.ts` — the first Text section; `body` first; not inside columns
- `tests/unit/admin/page-diff.test.ts` — no page-type row
- `tests/integration/compose-existing-pages.test.ts` — over real drafts and versions, legacy rows
  written through `payload.db` under the hooks: live stays live; a school's waiting change keeps
  its words, state and submitter and emails nobody; never-published stays a draft; words above
  existing sections; no words → only the type; a second run changes nothing
- `tests/integration/content-layer.test.ts` — page links and reuse rehoming read from the Text
  section
- e2e — `support/fixture-pages.ts` `wordsSection()`; fixture, toolbar and linked pages carry one;
  `paste-normalizer.spec.ts` adds a Text section to a new page before pasting

## 24. Every page composed — the contract step (Jason, 2026-11-04)

Pages have no `body` and no `pageType`. A page is its `layout`: its words are Text sections among
its components. Announcements keep their `body`. §23's switch is gone: `compose-page.ts`,
`compose-existing-pages.ts`, `composeBodyOnWrite`, `scripts/compose-pages.ts` and the
`composingPages` mark in `publishGate`, `applyReviewState` and `notify-review-outcome`.

| File                                                                    | Holds                                                                                                                                                                                 |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/retire-page-body.sql`                                          | one-off, plain SQL, idempotent: drops `pages.body`, `pages.page_type`, `_pages_v.version_body`, `_pages_v.version_page_type`, their indexes and enum types. Run BEFORE Payload starts |
| `src/collections/Pages.ts`                                              | no `body`, no `pageType` field; `beforeValidate: [deriveSlugFromTitle, uniqueSlugWithinParent, rootPageCannotBeParent]`                                                               |
| `src/content/types.ts`, `src/content/pages.ts`, `src/content/index.ts`  | `Page` has no `body` / `pageType`; `PageType` gone; the mapper reads `layout` only (rehomed for reuse)                                                                                |
| `src/app/(frontend)/sites/[hostname]/[locale]/[[...segments]]/page.tsx` | title, then `BlockList` — no `RichText` body                                                                                                                                          |
| `src/lib/seo.ts`                                                        | `PageMetadataInput.page.body` optional (an announcement's); description: SEO → body (announcements) → first top-level Text section → the site's                                       |
| `src/admin/Approvals/page-diff.ts`                                      | `diffPage`: fields + sections; its `body` is always null. The block-by-block body diff is `diffPost`'s                                                                                |
| `src/access/auto-approval.ts`                                           | pages `neverFields`: `layout`, `parent`, `visibility`, `meta`                                                                                                                         |
| `src/access/pages.ts`                                                   | `IncomingData` without `pageType`                                                                                                                                                     |

Lost on purpose: the words of page VERSIONS saved before §23, which only lived in
`version_body`. A restore of one brings back its title, settings and sections, not those words.

### Tests

- `tests/unit/access/pages.test.ts` — create / update access without a page type
- `tests/unit/admin/page-diff.test.ts` — a page diff has no body; the block-by-block tests are
  `diffPost`'s
- `tests/unit/seo.test.ts` — a page describes itself from its first Text section
- `tests/integration/content-layer.test.ts` — page links and reuse rehoming inside a Text section
- e2e — `linked-pages.spec.ts` reuses a district page whose words are a Text section

## 25. Live Preview (Jason, 2026-11-10)

The page as it will look, beside its form, following the editor's typing on each autosave.
Payload's built-in Live Preview panel frames a DD2 route; the route reads the draft as the person
signed in. Chosen over a drag-and-drop canvas after Puck failed axe and keyboard use (spike,
2026-11-10).

| File                                                  | Holds                                                                                                                                                                                                                                                                                     |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/Pages.ts`                            | `admin.livePreview`: `url` → `/admin-preview/pages/<id>` (null until saved); breakpoints Phone 375×667, Tablet 768×1024, Desktop 1280×800                                                                                                                                                 |
| `src/content/preview.ts`                              | `getPreviewer(headers)` → opaque `Previewer` (`payload.auth` on the session cookie) or null; `getPagePreview(id, previewer)` → `{ hostname, title, layout }` from `findByID(draft: true, depth: 1, user, overrideAccess: false)`, or null (no user, non-numeric id, no access, no tenant) |
| `src/app/(preview)/admin-preview/layout.tsx`          | own root layout: `lang="en"`, `dir="ltr"`, skip link, `globals.css`; metadata title "Page preview", robots noindex/nofollow                                                                                                                                                               |
| `src/app/(preview)/admin-preview/pages/[id]/page.tsx` | `force-dynamic`. previewer → preview → `resolveSite({ hostname, locale: 'en' })` → `getTheme` tokens on a wrapper → `resolvePageBlocks` → `SiteFrame` + title `h1` + `BlockList`; anything missing → `notFound()`                                                                         |
| `src/admin/LivePreview/RefreshOnSave.tsx`             | client: Payload's `RefreshRouteOnSave` → `router.refresh()` on every save message. The one Payload import the preview needs, on the admin side                                                                                                                                            |
| `eslint.config.mjs`                                   | the content boundary covers `src/app/(preview)/**`                                                                                                                                                                                                                                        |
| `src/admin/A11yPatch/repairs.ts`, `A11yPatch.tsx`     | `#live-preview-iframe` title "Page preview"; size inputs "Preview width"/"Preview height"; `button.live-preview-toggler` `aria-pressed` FOLLOWS its `--active` class. The observer also watches `class` attributes (never ones the repairs set)                                           |

`/admin-preview` stays on the admin host: the proxy's general matcher skips paths starting
`admin`, so the session cookie reaches it. Package: `@payloadcms/live-preview-react` (3.93.0 since 2026-11-11),
pinned with Payload.

### Tests

- `tests/integration/page-preview.test.ts` — the draft, not the live version; a manager's own
  school; another school's page → null; nobody → null; unknown or malformed id → null
- `tests/unit/admin/a11y-patch.test.ts` — frame title, size labels, toggle state both ways
- `tests/unit/proxy.test.ts` — `/admin-preview/…` is not matched; `/about/admin-preview` is
- `tests/e2e/live-preview.spec.ts` — a school manager opens it by keyboard (`aria-pressed`), sees
  the page in School A's header with its words, types and sees the preview follow; whole-screen
  axe with it open, both themes; another school's preview and no sign-in → 404, the district → 200

## 26. Calendars and events (Jason, 2026-10-28 and 2026-11-11)

Site-owned calendars, events with the fields of a Finalsite calendar event, and the calendar
block that shows them as a list or a month grid. Clicking an event reveals its notes.

### Files

| File                                                             | Holds                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/Calendars.ts`                                   | `calendars`: `name`, `isMain` (platform-only), `label` ("Site · Calendar"). Read `schoolListReadAccess`; writes `districtOnly`. `labelCalendar` (beforeChange), `keepMainCalendar` (beforeDelete)                                                        |
| `src/collections/Events.ts`                                      | `events`: `title`, `calendar`, `start`, `end`, `allDay`, `location`, `repeat` (radio, `REPEAT_OPTIONS`), `repeatUntil` (shown when it repeats), `notes` (rich text), the four review fields. Drafts + autosave. Hidden from school managers in the admin |
| `src/collections/hooks/event-hooks.ts`                           | `makeMainCalendar` (on `tenants` afterChange create), `keepMainCalendar`, `labelCalendar`, `mainCalendarOf`, `eventCalendarIsThisSites` (none → the site's own; another site's → ValidationError on `calendar`), `eventDatesHook`                        |
| `src/access/events.ts`                                           | posts' rules with `_status` the only publishing write and `PUBLIC_EVENT_CONSTRAINT = { _status: published }`                                                                                                                                             |
| `src/lib/recurrence.ts`                                          | `REPEAT_OPTIONS`, `occurrences(timing, range, timeZone, cap)`, `toRRule`, `localDateOf`, `zonedTime`, `addDays`. Wall-clock repeats in the district zone; monthly/yearly skip a month without the date; no last date → once                              |
| `src/lib/event-dates.ts`                                         | `checkEventDates` → per-field messages: end before start (dates only when all day), repeat without / before its last date, unknown repeat                                                                                                                |
| `src/lib/event-format.ts`                                        | `toEventOccurrences(events, range, { locale, timeZone, limit })` → `EventOccurrence[]`, sorted day → all-day first → time → title; `dateLabel`/`timeLabel` from `Intl` (`formatRange`)                                                                   |
| `src/lib/month-grid.ts`, `src/lib/calendar-view.ts`              | `monthsFrom`, `monthRange`, `monthGrid` (Sunday first, null outside the month), `spreadByDay`; `weekdayNames`, `toGridMonths` (days hold occurrence KEYS)                                                                                                |
| `src/content/event-mapper.ts`, `src/content/events.ts`           | `toCalendarEvent`; `listEvents({ calendars, range })` (published, by calendar, `overrideAccess`), `listEventOccurrences(ctx, query)`                                                                                                                     |
| `src/collections/blocks/index.ts`                                | `calendarBlock`: `heading`, `calendars` (hasMany, `custom.crossTenant`, not sortable), `display` (list / grid radio), `limit` 1–50 (list only). In the library and inside Columns; district-only (not in `SCHOOL_BLOCKS`)                                |
| `src/content/blocks.ts`, `src/content/resolve-blocks.ts`         | `toCalendar` (no calendars → dropped); `resolveCalendar`: list = today → +365 days, `limit`, empty → dropped; grid = 12 months from this one, always kept. `Options.today` for tests                                                                     |
| `src/blocks/Calendar/`                                           | `Calendar` (server): list = `<ol>`, an event with notes is a `<details>` whose summary holds title, date, place; grid = `MonthSwitcher` + per-month `<table>` + narrow-screen list (container query, `< 30rem`) + one native `<dialog>` per occurrence   |
| `src/blocks/Calendar/MonthSwitcher.tsx`, `EventDialogButton.tsx` | the public site's first client components: month index state; `showModal()` on click                                                                                                                                                                     |
| `src/collections/hooks/revalidate-on-publish.ts`                 | `revalidateEvent`: every tenant, `stillLive` for unpublish                                                                                                                                                                                               |
| `src/admin/A11yPatch/repairs.ts`                                 | a date's clear button → "Clear <field label>"                                                                                                                                                                                                            |
| `scripts/main-calendars.ts`, `scripts/seed.ts`                   | `ensureMainCalendars` for sites made before calendars: `pnpm calendars:backfill` (dd2_dev; production once, at the deploy that brings events) and the seed                                                                                               |

`ReviewedCollection` includes `events` (approve endpoint, `NOUN`), and the audit trail records
them (`REVIEWED.events = 'Event'`). The queue does not list them yet (`queue-data.ts` `REVIEWED`).

### Filter and print (Jason, 2026-11-18; built 2026-11-19)

| File                                      | Holds                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/calendar-filter.ts`              | `visibleItems(items, shown, limit?)` — the chosen calendars' items, capped after the filter; `firstPerCalendar(items, limit)` — each calendar's first N                                                                                                                                                                                                                                                                          |
| `src/lib/event-format.ts`                 | each `EventOccurrence` carries its `calendarId`                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/content/resolve-blocks.ts`           | `resolveCalendar`: `calendars` (id + name, block order, from `listCalendarRefs`); a list keeps `firstPerCalendar(…, limit)` and hands `limit` on, so whichever calendars are on, the first N of them show                                                                                                                                                                                                                        |
| `src/blocks/Calendar/CalendarFilter.tsx`  | client: `CalendarFilterRoot` (the choice, in memory — all on at first; marks the block `data-calendar-printing` while printing, then `window.print()`, cleared on `afterprint`), `CalendarToolbar` (icon buttons, named in words: a funnel "Filter calendars" when 2+, a printer "Print this calendar"; a polite "Showing 1 of 2 calendars"; the native `<dialog>` with a checkbox per calendar, Show all, Done), `FilteredList` |
| `src/blocks/Calendar/Calendar.tsx`        | the list, each day's events and the narrow-screen list are `FilteredList`s of server-rendered `<li>`s tagged with their calendar; "No events from the chosen calendars." when a list is filtered empty                                                                                                                                                                                                                           |
| `src/blocks/Calendar/Calendar.module.css` | `@media print`: while marked, everything that neither holds nor sits inside the block is `display: none` (`:has`); the toolbar, month buttons and subscribe links go; the month prints as its table; today keeps its gray cell (today is the whole cell in `--color-surface-raised`, Jason 2026-11-19, not a fill behind its number)                                                                                             |

Subscribe (Jason, 2026-11-19): ONE calendar icon per block, following the filter (`subscribeTarget`)
— one calendar on is its own feed on its own site; several are their one feed on the page's site,
`/calendars/3-7-12.ics` (`feedSegment`/`feedIds`: ascending, distinct, ≤ 20; `src/proxy.ts`
`CALENDAR_FEED`; the route's `getCombinedCalendarFeed`, any site's calendars, 404 on an unknown
id). It opens a dialog (`SubscribeDialog`, `subscribeOptions`): Apple Calendar (`webcal:`), Google
Calendar (`render?cid=`), Outlook.com and Outlook (Microsoft 365) (`addfromweb?url=&name=`), and the
standard iCal address with Copy. The old row of per-calendar subscribe links is gone. The grid's
today is its whole cell in `--color-surface-raised` (days outside the month are unfilled), and an
event title wraps only between words, a too-long word ending in "…".

Choosing the block's calendars (Jason, 2026-11-19): `src/admin/CalendarPicker/CalendarsField.tsx`
replaces Payload's multi-select on `calendarBlock.calendars` — a checkbox per calendar, grouped by
site (`calendarsBySite`: the district first, then schools A–Z; each site's own calendar first;
imported ones marked), ticked in at the end (`toggleCalendar`). Stores the same relationship ids.

Each block has its own choice. Imported (feed) calendars filter like local ones. Printing from
the browser's own menu prints the whole page, as before.

Tests: `tests/unit/lib/calendar-filter.test.ts`, `event-format.test.ts` (calendarId);
`tests/integration/events.test.ts` (calendars named, each calendar's next N);
`tests/e2e/calendar.spec.ts` ("a calendar of several calendars": the dialog, all on, one off,
that block only, none on, Show all, axe; Print marks the block and prints only it, filtered);
the `ListOfSeveralCalendars` story in the component axe gate.

### Not here yet

(The school's task: §27 — events skip approval. iCal links: §28. Event pages: skipped, Jason
2026-11-11. Feed calendars: §29.)

### Tests

- `tests/unit/lib/recurrence.test.ts`, `event-dates.test.ts`, `event-format.test.ts`,
  `month-grid.test.ts`, `calendar-view.test.ts`; `tests/unit/event-mapper.test.ts`;
  `tests/unit/access/events.test.ts`; `tests/unit/blocks.test.ts` (calendar mapper);
  `tests/unit/admin/a11y-patch.test.ts` (date clear button)
- `tests/integration/events.test.ts` — main calendar made, labelled, undeletable, not claimable,
  backfilled once;
  no calendar → the site's own; date refusals; the trail; the resolve pass (list from today,
  empty list dropped, 12-month grid, empty grid kept)
- `tests/integration/tenant-isolation.test.ts` — events and calendars across invariants 1–5
- `tests/e2e/calendar.spec.ts` — list reveals notes; grid opens a dialog, Escape returns focus;
  axe with notes and dialog open, both themes
- `tests/e2e/admin-planes-axe.spec.ts` — calendars list, events list, a repeating event's form

## 27. "Add an event" — no approval (Jason, 2026-11-11)

Events do not go through approval. A school manager adds an event, finishes it on its form and
puts it on the calendar with one button; they change and remove their own school's events the
same way. The district sees each in the activity log — no queue, no email, not in the digest.
Lifts CLAUDE.md rules 3 and 8 for events only (recorded there).

| File                                                         | Holds                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/access/events.ts`                                       | read / update / delete: district `true`, school manager `{ tenant: { in: their schools } }`, sync and no-school `false`; create: the target school must be theirs; publishing is not special. `readVersions` district only                                                                                 |
| `src/collections/Events.ts`                                  | not hidden from managers; `ListTaskButton` before the list; `PublishButton` → `EventSaveButton`; `SchoolSaveDraftButton`; beforeChange `[eventDatesHook]` only — no `publishGate`, no `applyReviewState`, no review fields, no approve endpoint, no outcome email. `auditChange` / `auditDelete` stay      |
| `src/admin/Events/EventSaveButton.tsx`                       | Payload's `PublishButton`, labelled "Save to the calendar" for a school manager                                                                                                                                                                                                                            |
| `src/admin/SchoolPlane/school-plane.ts`                      | `SCHOOL_TASKS` gains "Add an event" → `/admin/new-event` (second); `listTaskFor('events')`; `checkNewEvent` (name, `YYYY-MM-DD` day, optional `HH:MM` → district instant via `zonedTime`; no time = all day; calendar asked only when several); `explainEventCreateError`; `schoolEditPath` takes `events` |
| `src/admin/SchoolPlane/NewEventView.tsx`, `NewEventForm.tsx` | `/admin/new-event` (`newEvent` view): school plane only (the district goes to Payload's create). Native `type="date"` / `type="time"`; creates a draft as the user via REST, then opens the event's form                                                                                                   |
| `src/admin/SchoolPlane/school-data.ts`                       | `listMyCalendars(req)` — as the user; "Site · Calendar" label only with several schools                                                                                                                                                                                                                    |
| `scripts/drop-event-review-fields.sql`                       | drops the review columns, indexes and enums #73 gave events. Run on dd2_dev before Payload next starts                                                                                                                                                                                                     |

The audit trail records a school's save as `publish` and a removal as `delete`, with the manager
as the actor — which is what the dashboard's activity feed shows. `users.autoApprove` no longer offers
`events.schedule` (removed; `scripts/drop-events-schedule-grant.sql` for an existing database).

### Tests

- `tests/unit/access/events.test.ts` — managers publish and delete within their schools only
- `tests/unit/admin/school-plane.test.ts` — task list, `listTaskFor`, `checkNewEvent`, `explainEventCreateError`
- `tests/integration/tenant-isolation.test.ts` — "events skip approval": own school by create and
  update; never another school, singly or in bulk; delete own, never another's; publish and delete
  on the trail as the manager; a page is still refused
- `tests/integration/events.test.ts` — `listMyCalendars`
- `tests/e2e/events-school.spec.ts` — task → form → "Save to the calendar" → published; all day;
  list button; delete; axe on the new-event screen with errors
- `tests/e2e/admin-planes-axe.spec.ts` — school plane: add an event, events list, event form

## 28. A calendar's iCal feed and subscribe links (Jason, 2026-11-11)

Each calendar is a feed calendar apps subscribe to, at `/calendars/<id>.ics` on its own site; the
calendar block links to it. No per-event pages (Jason, 2026-11-11: skipped).

| File                                                              | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/ical.ts`                                                 | `toICalendar({ name, events, domain, now, timeZone })` → RFC 5545 text: CRLF, folded at 75 octets (never inside a character), VTIMEZONE for America/New_York; one VEVENT per event — `UID:event-<id>@<host>`, timed `DTSTART;TZID=…` wall-clock (+ `DTEND` when there is an end), all day `VALUE=DATE` with the end the day AFTER the last, `RRULE` from `toRRule`, SUMMARY / LOCATION / DESCRIPTION (notes via `plainTextOf`). `escapeText`, `foldLine`, `calendarFeedPath`, `subscribeUrl` (`webcal:`, built like `publicUrlFor`) |
| `src/proxy.ts`                                                    | `/calendars/<digits>.ics` → `/sites/<host>/calendar-feed/<id>` (beside `[locale]`); anything else is a page path                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `src/app/(frontend)/sites/[hostname]/calendar-feed/[id]/route.ts` | `revalidate = 3600`; unknown host, non-digit id, another site's calendar → 404; `text/calendar; charset=utf-8`                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/content/events.ts`                                           | `getCalendarFeed(tenant, id, today)` → `{ name, events }` or null (calendar must be the tenant's; published; a year back, ten years ahead); `listCalendarRefs(ids)` → `{ id, name, hostname }` in the given order                                                                                                                                                                                                                                                                                                                   |
| `src/content/resolve-blocks.ts`, `src/content/types.ts`           | `ResolvedCalendarBlock.subscribe: { name, href }[]` — one per calendar shown                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `src/blocks/Calendar/Calendar.tsx`                                | "Subscribe to <name>" links (`Link`) after the list or grid                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

### Tests

- `tests/unit/lib/ical.test.ts` — calendar envelope, VTIMEZONE, timed / no end / all day / repeat /
  notes, escaping, folding (multi-byte), plain text, the subscribe address
- `tests/unit/proxy.test.ts` — the feed rewrite; near misses are page paths
- `tests/integration/events.test.ts` — feed has published events only; another site's calendar →
  null; the block's subscribe links
- `tests/e2e/calendar.spec.ts` — the link's `webcal:` href; the feed is `text/calendar` with the
  event; another site 404s

## 29. Feed calendars (Jason, 2026-11-11)

A calendar whose events are copied from an outside calendar's iCal address — a Google calendar's
public address, an athletics scheduler — hourly, and within minutes of a new or changed address.
Every repeat is expanded, with its exceptions, into dated events; the last good copy is kept when
the source fails; copied events are read-only to everyone and skip approval like all events.
Parsed with Mozilla's `ical.js` 2.2.1 (exact pin; decided 2026-11-11).

| File                                   | Holds                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/Calendars.ts`         | `source` (radio `local` / `feed`), `feedUrl` (validated by `checkFeedUrl` when a feed), `feedSyncedAt` and `feedError` (read-only, platform-written). afterChange `[queueFeedSync, dropFeedEvents]`                                                                                                                                                                   |
| `src/collections/Events.ts`            | `feedUid`, `feedFingerprint` — hidden, API-unwritable (field access `false`). audit and revalidate hooks wrapped in `unlessFeedSync`                                                                                                                                                                                                                                  |
| `src/collections/hooks/event-hooks.ts` | `FEED_SYNC` context mark, `isFeedSync`, `unlessFeedSync`; `queueFeedSync` (queues `calendarFeeds` with `{ calendar }` when the source becomes feed, the address changes, or it was never copied); `dropFeedEvents` (feed → local deletes the copied events); `eventCalendarIsThisSites` refuses a hand-added event on a feed calendar                                 |
| `src/access/events.ts`                 | update / delete: `{ feedUid: { exists: false } }` for the district, and with the tenant constraint for a manager                                                                                                                                                                                                                                                      |
| `src/lib/ical-parse.ts`                | `parseFeed(body, { range, timeZone, cap })` → `FeedEvent[]`: VTIMEZONEs registered, RECURRENCE-ID exceptions related, CANCELLED skipped, floating / unknown zones read in the district's zone, all-day ends converted to the last day; `uid` = `<UID>\|<original start>`; `NotACalendarError` for a body that is not iCal                                             |
| `src/lib/feed-sync.ts`                 | `checkFeedUrl` (https or webcal→https; no credentials; no localhost / private IP literal), `isPublicAddress` (IPv4 private, CGNAT, link-local, multicast; IPv6 loopback, ULA, link-local, mapped), `fingerprintOf`, `planFeedSync` (create / update / remove by `feedUid`; events without one untouched), `feedEventData` (published; description → Notes paragraphs) |
| `src/jobs/calendar-feeds.ts`           | `fetchPublicFeed` (every hop: `checkFeedUrl` + DNS `lookup` all-public; `redirect: 'manual'`, ≤ 3 redirects; 15 s; 5 MB), `syncCalendarFeed` (never throws: a failure records `feedError` and changes no event), `runCalendarFeeds`, `calendarFeedsTask` (cron `15 * * * *`, optional `calendar` input)                                                               |
| `tests/fixtures/ical/`                 | a real Google feed (US holidays) and a Google-format one with the hard cases                                                                                                                                                                                                                                                                                          |

The sync writes with `overrideAccess` and the `FEED_SYNC` mark: no activity entries, no per-event
revalidation — the public pages show changes on their hourly refresh.

### Tests

- `tests/unit/lib/ical-parse.test.ts` — the real Google feed; repeats, EXDATE, a moved instance,
  DST, UTC, cancelled, multi-day; range and cap; not-iCal throws
- `tests/unit/lib/feed-sync.test.ts` — address checks, public addresses, the sync plan, the row
- `tests/unit/jobs/fetch-feed.test.ts` — DNS to a private address, mixed answers, a redirect into
  the network, redirect limit, status words, size limit, http refused (DNS and fetch mocked)
- `tests/unit/access/events.test.ts` — feed events read-only
- `tests/integration/calendar-feeds.test.ts` — queued on save; bad addresses refused; copy,
  re-copy, change, removal; failure keeps the last copy; read-only; no hand-added events; no
  forged `feedUid`; no activity entries; hourly run; back to local
- `tests/e2e/admin-planes-axe.spec.ts` — a feed calendar's form

## 30. Page settings in tabs (Jason, 2026-11-11)

The Page settings dialog (§13) shows one tab at a time: **Page · Linking · SEO · Access**. The
fields are still Payload's own, where they always were; a school manager's form is unchanged.

| Tab     | Settings                                                                                                                            |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Page    | `title`, `slug`, `parent`, `hideFromNavigation`, `hideFromSiteSearch` (new), `hideFromSearchEngines`                                |
| Linking | `linkMode` (checkbox "This page is linked" → pills Internal redirect / Reuse content), `linkTo`, `linkTarget`, `districtLinkTarget` |
| SEO     | `meta.title`, `meta.description`                                                                                                    |
| Access  | `visibility` (Anyone / Staff only)                                                                                                  |

Out of the dialog: `publishAt` (chosen when publishing since §31 — it sat beside Publish until
publish), the permanent link (on no tab, so shown nowhere for the district).

### Files

| File                                           | Does                                                                                                                                                                                                      |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/PageToolbar/page-settings.ts`       | `SETTING_TABS` (id, label, paths); `SETTING_PATHS` derived; `tabFor`, `tabClass`, `settingClass`, `firstRefusedTab`, `tabAfterKey`; `TAB_EVENT`, `PANEL_ID`, `tabId`                                      |
| `src/admin/PageToolbar/PageSettingsHeader.tsx` | the `tablist`: roving `tabIndex`, arrows (reversed under `dir="rtl"`), Home/End; `show(tab)` sets `data-settings-tab` on `.document-fields` and the panel's `aria-labelledby` synchronously               |
| `src/admin/PageToolbar/PageToolbar.tsx`        | opening marks `.document-fields__fields` `role="tabpanel"` + `PANEL_ID`; `refusedTab` (`firstRefusedTab` over invalid setting paths) opens the dialog on that tab; a missing title shows Page             |
| `src/admin/PageToolbar/page-settings.css`      | per tab: hides `.dd2-page-setting` not carrying `.dd2-settings-tab-<tab>` (header and footer exempt); `min-block-size` on the panel                                                                       |
| `src/admin/LinkedPage/LinkModeField.tsx`       | custom `Field` for `linkMode`: checkbox = `linkMode !== 'none'` (ticking → `redirect`); native radios as pills; keeps the server's refusal (`role="alert"`, `aria-invalid`) until a linking value changes |
| `src/collections/Pages.ts`                     | `className: settingClass(<tab>)` on each setting; link and hide settings moved from the sidebar to the main column (district-only, so one panel holds every setting); `hideFromSiteSearch`                |
| `src/content/pages.ts`, `src/content/types.ts` | `Page.hideFromSiteSearch` — carried now; the site search that honours it is Phase 6's                                                                                                                     |

### Tests

- `tests/unit/admin/page-settings.test.ts` — tab order, every setting on one tab, `firstRefusedTab`,
  `tabAfterKey` (LTR and RTL)
- `tests/integration/content-layer.test.ts` — `hideFromSiteSearch`, separate from search engines
- `tests/integration/tenant-isolation.test.ts` — a school manager cannot set `hideFromSiteSearch`
- `tests/e2e/page-toolbar.spec.ts` — each tab's fields only, axe on every tab in both themes,
  arrow keys and one tab stop, a refused link opens the Linking tab with its reason (axe), the
  title refusal (axe); `tests/e2e/support/page-settings.ts` (`showSettingsTab`)
- `tests/e2e/linked-pages.spec.ts`, `page-permalinks.spec.ts`, `post-dates.spec.ts` — updated for
  the Linking tab, the permanent link out of the dialog, the Start beside Publish

## 31. A page's Start, chosen when publishing (Jason, 2026-11-11; one button 2026-11-12)

The district's Publish on a page is **one button** whose dialog asks **When should it go live?** —
**Now** or **At a set time** — on a page not yet on the site **and on a change to one that is**.
"Now" is a publish. "At a set time" is a **draft save** marked `scheduled` with the Start
(`scheduleFor`): a draft save never touches the page on the site, so a live page stays as it was,
and the schedule job (§21) publishes the newest scheduled version at its time. The district's own
later edits join the scheduled change (their saves keep `scheduled` while the Start is to come); a
school's edit drops it (`review-state.ts`). Cancelling keeps the edit as an unscheduled draft.

| Page                          | Header button                               | Dialog opens on                                                      |
| ----------------------------- | ------------------------------------------- | -------------------------------------------------------------------- |
| not on the site               | Publish                                     | Now ("Publish now"); At a set time → "Schedule"                      |
| on the site                   | Publish changes (disabled with nothing new) | Now; At a set time → "Schedule" — the site keeps the page until then |
| scheduled, not on the site    | Scheduled for <time>                        | At a set time with its time ("Save the new time"); Now; Cancel       |
| on the site, change scheduled | Changes scheduled for <time>                | the same                                                             |
| waiting for approval          | Review in the approval queue (unchanged)    | —                                                                    |

School managers keep "Send for approval".

### Whether a page is live

`scheduled-dates.ts` refuses a future Start on a live page or post. "Live" is read from the
**record** (`findByID` with `draft: false`), not from `originalDoc`: Payload passes the newest
_version_ as `originalDoc`, and on a live document with an autosaved edit that is a draft. Read from
it, the refusal was skipped, the publish was stored as a draft, and the live page came down (a 404) until its Start (found 2026-11-12). An unpublished page reads as not live and can be scheduled.

### Files

| File                                                  | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/admin/PagePublish/page-publish.ts`               | `publishStateFor` `{ live, scheduled }`; `headerLabel`; `initialWhen`; `dialogHeading`; `laterHint`; `primaryLabel`; `publishRequest(when, value, now)` → overrides + `draft`; `PUBLISH_NOW` `{ _status: 'published', publishAt: null }`; `scheduleFor(iso)` `{ _status: 'draft', publishAt, reviewState: 'scheduled' }` (sent `draft=true`); `CANCEL_SCHEDULE` `{ _status: 'draft', publishAt: null, reviewState: null }`; `scheduleRefusal`; `toLocalInputValue` |
| `src/admin/PagePublish/PagePublishControl.tsx`        | the one button (`#action-publish`) and a native `<dialog>` with native radios and a `ScheduleTimeInput` (Day `type=date` + Time `<select>` of 5-minute steps; `scheduleRefusal` also refuses a time between steps); not a `<form>` (it sits inside Payload's); submits through `useForm().submit` like Payload's Publish                                                                                                                                           |
| `src/admin/SendForApproval/SendForApprovalButton.tsx` | `DistrictPublish`: `PagePublishControl` on pages, Payload's `PublishButton` on posts                                                                                                                                                                                                                                                                                                                                                                               |
| `src/access/review-state.ts`                          | cancel: a district request for `reviewState: null` on `scheduled` → nothing pending, or back to `submitted` when a school sent it                                                                                                                                                                                                                                                                                                                                  |
| `src/collections/Pages.ts`                            | `publishAt` `admin.hidden` (still in form state); review option "Scheduled to go live"                                                                                                                                                                                                                                                                                                                                                                             |
| `src/collections/hooks/scheduled-dates.ts`            | `isLive` reads the record; a live page's refusal no longer says "Clear Start"                                                                                                                                                                                                                                                                                                                                                                                      |

### Tests

- `tests/unit/admin/page-publish.test.ts` — the dialog's rules; `tests/unit/access/review-state.test.ts` (cancel)
- `tests/integration/schedule.test.ts` — cancel, Publish now on a scheduled page, reschedule, a
  school cannot cancel; a Start on a live page **or post with a newer draft** is refused and it
  stays up; an unpublished page can be scheduled; a live page's change scheduled as a draft keeps
  the page up until the sweep publishes it, the district's later edits join it, cancelling keeps
  the page up, a school's edit drops it
- `tests/e2e/page-publish.spec.ts` — the one button: dialog on Now, At a set time with a refusal
  for a past time, schedule and cancel, with axe in both themes; Publish now; Escape and focus; Now
  on a scheduled page; a live page's change scheduled and cancelled while the site keeps the page,
  with axe in both themes; the school plane. `page-toolbar.spec.ts` publishes through the dialog

## 32. Approving from the page or announcement itself (Jason, 2026-11-12)

A district admin who opens a page or announcement that is waiting for approval sees the queue's
review at the top of the form: who sent it and how long ago, the diff panel, an announcement's
optional dates, **Approve and publish** (or **Approve and schedule**), **Request changes**, and
**Review in the approval queue**. There is no need to go back to the queue to publish it.

It IS the queue's item. The same read (`loadQueueItem`, which shares `buildItems` with
`loadQueue`), the same component (`ApprovalItem`), and the same approve endpoint and version token.
So there is one approval path and one version check. If the school saved again since the form
loaded, approve refuses it ("Reload the page").

| File                                                  | Does                                                                                                                                                                     |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/admin/Approvals/queue-data.ts`                   | `loadQueueItem(req, collection, id)`: null unless a district admin and the document is `submitted`; `buildItems` is the diff/names/token step `loadQueue` uses too       |
| `src/admin/Approvals/document-review-field.ts`        | `documentReviewField`, a `ui` field, condition: district admin and `reviewState === 'submitted'`; second in `pages` and `posts`                                          |
| `src/admin/Approvals/DocumentReview.tsx`              | the field's server component: `#document-review`, a lead line, then `DocumentApproval`                                                                                   |
| `src/admin/Approvals/DocumentApproval.tsx`            | client: `ApprovalItem` with `place="document"`. On a decision: toast; on a publish, `setHasPublishedDoc(true)` and so on (as Payload's Publish); `router.refresh()`      |
| `src/admin/Approvals/ApprovalItem.tsx`                | `place` (`queue` / `document`): on the document, no anchor id, "Review in the approval queue" instead of "Open the …", "Reload the page"; `onDecided(decision, outcome)` |
| `src/admin/SendForApproval/SendForApprovalButton.tsx` | the header's "Review in the approval queue" is now a SECONDARY button: Approve is in the panel                                                                           |

### Tests

- `tests/integration/queue-item.test.ts`: the item for a waiting page with the token approve
  checks; nothing for a page not waiting, for a school manager, or for a missing page
- `tests/e2e/document-review.spec.ts`:
  - the panel on a waiting page, its queue links (panel and header), and axe in both themes
  - Approve: published, the panel gone, the header now "Publish changes"
  - Request changes with a note: `changes-requested`
  - an announcement's dates behind "Set dates"
  - no panel on a page not waiting, and none for the school that sent it

## 33. The dashboard icon at the top of the side navigation (Jason, 2026-11-12)

An icon link home, the first thing in the side navigation on both planes. `/admin` is each plane's
home: the district dashboard, or a school manager's home screen. Jason's choices: an icon that
signifies dashboard, at the top, district and school alike.

| File                                 | Does                                                                                                                                                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/admin/Nav/DashboardNavLink.tsx` | `#nav-dashboard`, a link to `/admin` with `aria-label="Dashboard"` and `title`; Payload's `GridViewIcon` inside an `aria-hidden` span; `aria-current="page"` on `/admin` |
| `src/admin/Nav/Nav.module.css`       | a 2.5rem square (`flex: none`, or Payload's full-height flex column shrinks it), a visible focus ring, and a filled look when current                                    |
| `src/payload.config.ts`              | `admin.components.beforeNav`, NOT `beforeNavLinks`: the multi-tenant plugin appends "Filter by Tenant" to `beforeNav`, so only there does the icon come first            |

The icon sits just before Payload's `<nav>` element, as the tenant filter does. Payload's own logo
at the top left of every screen already links to `/admin` too, and stays visible when the side
navigation is closed.

### Tests

- `tests/e2e/dashboard-nav.spec.ts`, for both planes: named "Dashboard"; before the tenant filter
  and every menu link (school: above "Your school"); leads home and is marked current there; axe in
  both themes. Payload saves "nav open" per user on the server and other specs flip it, so the spec
  opens the nav until a trial click on the icon succeeds.

## 34. An optional comment on Publish, Schedule and Send for approval (Jason, 2026-11-12)

Anyone publishing, scheduling or sending a page or announcement may add a comment. It is kept on
that action's activity-log entry, which is where the history, the queue and the emails read it.
Announcements get the pages' Publish dialog, so their Start is chosen there too.

| Who      | Where                                                                                                                                              |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| District | the Publish dialog (pages and announcements): **Comment**, with Now or At a set time; in the queue and the review panel, **Comment** above Approve |
| School   | **Note for the district**, a box beside **Send for approval** in the header. Sending is still one click; the box clears once sent                  |

**How it travels.** `changeComment` is a VIRTUAL field on `pages` and `posts`
(`src/collections/fields/change-comment.ts`), so it is never stored on the document and never
rides into the next autosave. Its `beforeChange` hook leaves it on `req.context`, keyed
`{ collection, id }`, so another document written in the same request never picks it up.
`auditChange` reads it with `changeCommentFor` onto the entry's new `comment` column. A request's
note is its comment. Approve takes `comment` in its body and sends it as `changeComment`.

**Where it shows.**

| Place        | Shows                                                                                                                                                 |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Queue        | "Note from <school>" above the diff, from the newest `submit` entry (`sentComments`, `src/collections/sent-comments.ts`); empty if that send had none |
| Daily digest | the school's comment quoted on the item's line                                                                                                        |
| Outcome mail | "Comment from the district:" in the approved or scheduled mail                                                                                        |

| File                                                     | Does                                                                                                |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `src/collections/fields/change-comment.ts`               | `changeCommentField` (virtual, hidden, max 2000), `changeCommentFor(req, collection, id)`           |
| `src/collections/sent-comments.ts`                       | `sentComments(req, items)`: `collection/id` → the newest submit's comment                           |
| `src/collections/AuditEvents.ts`                         | `comment` (textarea, read-only)                                                                     |
| `src/lib/audit.ts`                                       | `AuditInput.comment`; `AuditEntry.comment`; request-changes → its note                              |
| `src/lib/review-emails.ts`, `src/lib/district-digest.ts` | the comment in the outcome mail; the school's comment on a digest line                              |
| `src/admin/PagePublish/`                                 | `publishRequest(…, comment)`; `dialogHeading` and `laterHint` take a noun; the dialog's comment box |
| `src/admin/SendForApproval/SendForApprovalButton.tsx`    | the school's note box; `DistrictPublish` gives posts the dialog                                     |
| `src/collections/Posts.ts`                               | `publishAt` hidden: chosen in the dialog                                                            |
| `src/admin/Approvals/`                                   | `QueueItem.comment`; the school's note above the diff; the approve comment                          |

### Tests

- Unit: `audit.test.ts`, `review-emails.test.ts`, `district-digest.test.ts`, `page-publish.test.ts`
- Integration:
  - `change-comments.test.ts`: submit, publish and approve entries carry the comment; it is never
    stored; the queue item has the school's
  - `review-emails.test.ts`: approve's email quotes it
  - `district-digest.test.ts`: the digest quotes it
- E2E:
  - `publish-comments.spec.ts`:
    - the dialog's comment is kept (axe, both themes)
    - an announcement gets the dialog
    - the queue shows the school's note, and approve takes a comment
    - the school's note goes with the send and clears (axe, both themes)
  - `post-dates.spec.ts`: a post's Start is in the dialog

## 35. History: the publishes of the last year (Jason, 2026-11-12)

A page's or announcement's **History** lists the times it was published in the last year, newest
first. Each row says how it went live (Published, Approved and published, Published at its
scheduled time, Published by auto-approval, Restored an earlier version), when and who, the
publisher's comment and, for an approval, **the school's note**. **Open this version** goes to
Payload's own screen for that version, where Restore lives (published versions only, district
only: §14 of `04`). It replaces Payload's list of every version, which buried the publishes under
autosaves. The tab is called History and shows no count, because Payload's counts every version.

**Every version is kept.** `maxPerDoc: 0` on `pages` and `posts` (Jason: "keep as much page/post
history as possible"). Autosave updates its newest version instead of adding one per keystroke,
so versions grow by editing session.

**Built from the activity log.** Each publish's entry records the version it made
(`audit-events.versionId`: the newest version, read in `auditChange` after a write leaves the
document published). The rows come from the publish entries, plus the sends and schedules that
lend them their notes: a school's note goes to the publish it led to and is then spent, and a
publish at its scheduled time carries the comment it was scheduled with.

| File                                   | Does                                                                                                                                     |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/History/publish-history.ts` | pure: `HISTORY_DAYS` (365); `publishHistory(entries, { collection, id, now })` → `{ id, label, who, when, comment, schoolNote, href }[]` |
| `src/admin/History/history-data.ts`    | `loadPublishHistory(req, collection, id)`: null unless a district admin; reads the doc's entries for the last 395 days                   |
| `src/admin/History/HistoryView.tsx`    | `#publish-history`, the `versions` edit view of `pages` and `posts`                                                                      |
| `src/admin/History/NoPill.tsx`         | the tab's count, removed                                                                                                                 |
| `src/collections/hooks/audit.ts`       | `newestVersionId`: on a write that leaves a page or post published                                                                       |
| `src/lib/audit.ts`                     | `AuditEntry.versionId`: set for publish, approve, auto-approve and restore only                                                          |

### Tests

- Unit:
  - `publish-history.test.ts`: publishes only, newest first; the labels; the year; who, when, the
    comment and the link; a note given to its own publish only; a scheduled publish's comment
  - `audit.test.ts`: `versionId` on publishes only
- Integration (`publish-history.test.ts`):
  - publish, approve and scheduled publish each name the version they made; a send names none
  - the first published version survives 55 later saves
  - `loadPublishHistory` for the district, and null for a school
- E2E (`publish-history.spec.ts`):
  - two publishes, newest first, with their comments; opens the version, where Restore is; axe in
    both themes
  - the empty state
  - an announcement's History tab
  - a school sees nothing
- E2E: `page-history.spec.ts` (the tab is History) and `page-toolbar.spec.ts` (History opens the
  list)

## 36. Live Preview's device tabs (Jason, 2026-11-12)

Live Preview's toolbar shows **Mobile · Tablet · Desktop · Responsive** as tabs and opens on
**Desktop**. This replaces Payload's breakpoint dropdown, which hid the choice behind a click and
always opened on Responsive. Payload's width and height boxes, zoom, and open-in-a-new-tab stay.

Payload's preview toolbar has no slot. So `previewDevices`, a `ui` field on `pages`, draws nothing
where it sits. It reads and sets Payload's `breakpoint` through `useLivePreviewContext()`, and
PORTALS its buttons into a host it adds at the start of `.live-preview-toolbar-controls`. A
`MutationObserver` finds the toolbar again whenever the preview reopens. It moves Payload's opening
Responsive to Desktop once; after that the person's choice stands, Responsive included. The tabs
are a group of toggle buttons (`aria-pressed`, "Preview size"), not ARIA tabs, because they size
the one preview and own no panels.

**Fitted to the pane.** A device wider than the pane (Desktop, and usually Tablet) is shrunk until
it shows whole: on opening, on every tab, and as the pane resizes (`ResizeObserver`). It uses CSS
`zoom` on Payload's device frame (`.live-preview-window__main > div > div`, from
`--dd2-preview-fit`), so the page is still laid out at the device's width. Payload's own zoom is
NOT used: it keeps the device box at its size and lays the page out wider inside it. If the person
sets Payload's zoom away from 100%, the fit steps aside.

| File                                    | Does                                                                                                                            |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/LivePreview/device-tabs.ts`  | pure: `PREVIEW_BREAKPOINTS` (Mobile 375×667, Tablet 768×1024, Desktop 1280×800), `DEVICE_TABS`, `DEFAULT_DEVICE`, `firstDevice` |
| `src/admin/LivePreview/DeviceTabs.tsx`  | the portaled group; `#preview-device-tabs`                                                                                      |
| `src/admin/LivePreview/device-tabs.css` | hides `.live-preview-toolbar-controls__breakpoint`; the tabs' look (chosen: filled and bold)                                    |
| `src/collections/Pages.ts`              | `livePreview.breakpoints` from `PREVIEW_BREAKPOINTS`; the `previewDevices` field                                                |

### Tests

- `tests/unit/admin/device-tabs.test.ts`: the order, the names, the sizes, opening on Desktop once,
  `fitZoom`, `deviceWidth`
- `tests/e2e/live-preview.spec.ts`:
  - the four tabs; Payload's dropdown hidden
  - opens on Desktop (width 1280); Mobile, Tablet and Desktop set 375, 768 and 1280; Responsive
    is pressed
  - at Desktop and Tablet the frame fits inside the pane and the page is laid out at 1280 and 768
  - the existing whole-screen axe with the preview open covers the tabs in both themes

## 37. Alert banners (Jason, 2026-11-12)

The district posts **alert banners**, closures, delays and emergencies. They show above a site's header. Only the district can post them, and they bypass approval: every save goes live at once. School managers cannot see the collection, and its API refuses them (`districtOnly` on read, create, update and delete).

**What it says.** Either a **template** or **Write my own message**.

- **Template:** the district picks one, fills its blanks, and the template sets the severity.
- **Own message:** needs the words, a severity, and an extra confirmation (`confirmCustom`, `04` §3.4).

`beforeChange` works out `text`, which is what visitors read, on every save. It refuses a missing template, an empty blank (naming the blank), and an own message missing its words, severity or confirmation.

There are five starter templates, in English. Their wording is a draft for the district to confirm. Verified translations come in Phase 7 (`08` §7.2).

| Template                     | Severity  | Blanks         |
| ---------------------------- | --------- | -------------- |
| School closure               | emergency | Day, Reason    |
| Delayed opening              | warning   | Day, How late  |
| Early dismissal              | warning   | Day, Time      |
| Lockdown or shelter in place | emergency | School         |
| Weather advisory             | info      | What to expect |

**Where and when.** `alertApplies(rule, site, page, now)` decides each alert's placement.

| Setting | Choices                                                                                                                    |
| ------- | -------------------------------------------------------------------------------------------------------------------------- |
| Sites   | All sites (the district's included) · By level (any school that serves a ticked level; never the district) · Chosen sites  |
| Pages   | Every page (screens that are not pages, such as the news list, included) · Home pages only (`path === '/'`) · Chosen pages |
| Starts  | empty = now                                                                                                                |
| Ends    | empty = until it is removed                                                                                                |

A school's levels are a new tenant group, **Grades served**: Elementary, Middle and High checkboxes. A K–8 school ticks two. The district's site has no such group.

**On the site.** `site.tsx` reads `getAlerts(ctx, alertPage)` alongside the navigation. The catch-all page passes `{ id, isHome }`; any other screen passes `null`. `getAlerts` reads the alerts that are current now and the site's levels, as the platform, then applies `alertApplies`. It returns `SiteAlert`s sorted emergencies first, then warnings, then info, newest first within each. They are read at render and revalidate time with the page, never per visitor.

`AlertBar` is a `<section aria-label="Alerts">` placed before the header. It is not a live region. Each banner starts with its kind in words: **Emergency:**, **Warning:** or **Notice:**. It can end with a link, `Link variant="inverse"`, labelled "More information" unless the alert says otherwise.

A visitor can close info and warning banners (`DismissibleAlert`, with a "Close: Warning" button) but never an emergency. A closed banner is remembered in `sessionStorage` under `dd2-alert-closed:<id>:<version>`. `version` is the alert's `updatedAt`, so a banner whose words change comes back. If storage is refused, the banner simply stays.

**Refreshing.** An alert can sit on any page of any site, so any change refreshes every site's layout (`revalidateAllSites`):

- saving or deleting an alert (`afterChange`, `afterDelete`);
- a start or end passing, which writes nothing, so the schedule job's step 4 (`runSchedule`) finds alerts whose start or end fell within the last ten minutes and refreshes every site once.

**Starts** and **Ends** list times in the schedule's five-minute steps (`timeIntervals: SCHEDULE_STEP_MINUTES`), so an alert appears or goes away within seconds of its time.

**Activity log.** `forAlert` in `src/lib/audit.ts` records each save as a **publish** and each removal as a **delete**. The entry is titled by what visitors read and belongs to no one school, since one alert may reach many. The dashboard calls them "alert".

**Colors — Bold Plus (Jason, 2026-12-14, option B).** Every alert sits on ONE dark bar (`--color-alert-bar`, white `--color-text-inverse` text, the inverse focus ring), lined up with the header by `--page-gutter`; a line in `--color-border-strong` separates two or more. The kind is a pill label on a fill of its own: `--color-alert-label-info` (gold) / `-warning` (orange) / `-emergency` (red), each with its `-text` token. The colon after the word is for screen readers only. The close button draws lucide `X`. `src/lib/contrast.ts` checks the bar text, the ring on the bar and each label at token level.

### Files

| File                                                    | Does                                                                                                                                                                                   |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/alerts.ts`                                     | pure: `ALERT_TEMPLATES`, `ALERT_VARIABLES`, `missingVariables`, `alertText`, `templateSeverity`, `alertApplies`, `isDismissible`, `sortAlerts`                                         |
| `src/collections/Alerts.ts`                             | the collection (`alerts`, admin group "Site", hidden from school managers); the fields above; `beforeChange` (text, refusals); audit and `revalidateAllSites` after a change or delete |
| `src/content/alerts.ts`                                 | `getAlerts(ctx, page, now)` → `SiteAlert[]`                                                                                                                                            |
| `src/content/types.ts`                                  | `SiteAlert` `{ id, severity, text, link, dismissible, version }`; `AlertPageRef`                                                                                                       |
| `src/components/AlertBar/`                              | `AlertBar` (the region, `SEVERITY_WORDS`), `DismissibleAlert` (close and remember), stories                                                                                            |
| `src/components/Link/`                                  | `variant="inverse"`: surface color, underlined, inverse focus ring                                                                                                                     |
| `src/app/(frontend)/sites/[hostname]/[locale]/site.tsx` | the `alertPage` prop; `AlertBar` before the header                                                                                                                                     |
| `src/collections/Tenants.ts`                            | `gradesServed` group (schools only)                                                                                                                                                    |
| `src/collections/hooks/revalidate-on-publish.ts`        | `revalidateAllSites(req, why)`: every tenant's layout; never fails the write; skipped outside a Next request                                                                           |
| `src/collections/endpoints/schedule.ts`                 | step 4: alerts whose start or end fell within the last ten minutes → `revalidateAllSites` once; `refreshed` lists `alerts/<id>`                                                        |
| `src/lib/audit.ts`, `src/lib/dashboard.ts`              | `forAlert`; the "alert" noun                                                                                                                                                           |
| `src/lib/contrast.ts`                                   | banner text and focus-ring pairs per severity                                                                                                                                          |

### Tests

- `tests/unit/lib/alerts.test.ts`: the five templates and their severities; filling blanks; the
  shared Day hint; naming empty blanks; `alertApplies` for when (start/end, open-ended), which
  sites (all, by level never the district, chosen) and which pages (every including page-less
  screens, home, chosen); emergencies cannot be closed; the sort order
- `tests/unit/lib/audit.test.ts`: an alert's save and removal in the activity log
- `tests/integration/alerts.test.ts`: the district can post and a school manager or signed-out
  visitor cannot; a template's empty blank is named; an own message needs its words, a severity and
  the confirmation; `getAlerts` by level, chosen sites with home pages only, between start and end,
  and the banner's fields
- `tests/integration/schedule.test.ts`: the sweep refreshes the sites for an alert just started or
  just ended, and not for one that started long ago or starts later
- `tests/e2e/alerts.spec.ts`: a closure from its template on home pages only (shown above the
  header, no close button, absent from other pages), with axe in both themes; a warning a visitor
  closes stays closed on the next page, with axe; Starts and Ends list exactly 288 times; a school
  manager neither sees the menu item nor reaches the API (403)
- `src/components/AlertBar/AlertBar.stories.tsx` and the Link `Inverse` story: in the component
  axe gate, LTR and RTL

## 38. Staff directories, part A: staff, school groups and sub-groups (Jason, 2026-11-13)

Staff data comes from **CSI**, not PowerSchool. Until we have access, it's built against mock data. CSI gives a **name** (one field), an **email**, a **title** (shown as it comes; "Admin/teacher" stays as written) and **one location**. CSI holds no student data. Part A is the two collections and who may write what. The sync is part B, the staff block part C, and the PowerSchool → CSI doc corrections part D.

**Every staff member comes from CSI.** None is added in the dashboard. Only the sync creates a person and writes the CSI fields, which are read-only to everyone else.

**Groups go two levels deep.**

- **A school's group** is its CSI location (`csiLocationId`). The sync creates and names it. Everyone at the location is in it, so it has no members list. The district can't rename or delete it.
- **A sub-group** sits inside a school's group, for example "SHS › Nurses", Counselors, Teachers, Media Specialist. The district creates, names and deletes it, and ticks who is in it from that school's staff. The sync never touches it. A sub-group can't contain another sub-group.

A staff list on a page will show one group or sub-group (part C).

**Only the district.** School managers neither see the collections nor reach their API. Neither collection is tenant-scoped: a group is a location, not a site. `src/access/people.ts`:

| Who                        | people                                                      | CSI fields (name, title, email, school, active, csiId, syncedAt) | Sort as | groups                                                                          |
| -------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------- |
| district                   | read, update, delete; **no create**                         | read-only                                                        | yes     | read; create, name, fill and delete sub-groups (`{ parent: { exists: true } }`) |
| sync (`system-sync`)       | read, create, update; **no delete** (a departure is hidden) | yes                                                              | no      | creates and names a school's group; never sub-groups or their members           |
| school manager, signed out | none                                                        | none                                                             | none    | none                                                                            |

Payload drops a write to a field the writer may not touch, rather than refusing the whole save.

**Group checks.** The `beforeChange` hook on `staff-groups` uses `subGroupProblems` from `src/lib/staff-groups.ts`.

- A group with a `csiLocationId` is a school's group. Only the sync can set that field, so a district write that claims one is stripped. A school's group refuses members: "Everyone at the school is in its group. Tick people in a sub-group."
- Anything else is a sub-group. It needs a school ("Choose the school this group belongs to.") that is a school's group, not another sub-group ("Groups go one level deep."). Its members must be at that school, and anyone who isn't is named ("Bo Diaz isn't at SHS.").
- `label` is stored on every save and used as the title: "SHS" or "SHS › Nurses".

**The checklist.** `MembersField` replaces Payload's multi-select for `members`, whose chips fail axe (`nested-interactive`). It is a `<fieldset>` titled "Who's in this group" listing the chosen school's active staff A–Z by `sortKey`, with a "Find by name" filter (`membersShown`: every word, ignoring case and accents) and an "N of M ticked" count (`role="status"`). Ticking adds a person and unticking removes them (`toggleMember`). It stores the relationship as Payload's own field would.

**A–Z.** `sortName(name, override)` in `src/lib/people.ts` puts the last word of the name first and skips a suffix (Jr., Sr., II–V). It reads "Last, First" as written, and folds accents and case. The district's **Sort as** wins when set. `beforeChange` stores the result as `sortKey` (indexed, hidden), which lists sort by.

**Mock data.** `scripts/seed.ts` creates "SHS (mock)" (`MOCK-SHS`) and eight mock staff on example.org, each only when absent. They stand in until there is CSI access and part B can sync from a mock source.

### Files

| File                                                   | Does                                                                                                                                                                                    |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/access/people.ts`                                 | `peopleReadAccess`, `peopleWriteAccess`, `peopleCreateAccess` (sync), `peopleDeleteAccess`, `syncOnlyField`, `cmsOwnedField`, `groupNameCreate`, `groupNameUpdate`, `groupDeleteAccess` |
| `src/lib/people.ts`                                    | pure: `lastName`, `sortName`                                                                                                                                                            |
| `src/lib/staff-groups.ts`                              | pure: `subGroupProblems`, `groupLabel`                                                                                                                                                  |
| `src/collections/People.ts`                            | `people` ("Staff", admin group "Staff directory"): `name`, `title`, `email`, `group` ("School"), `active`, `sortName`, `sortKey`, `csiId` (unique), `syncedAt`                          |
| `src/collections/StaffGroups.ts`                       | `staff-groups`: `name`, `parent` ("School"; set at create, never moved), `members`, `label`, `csiLocationId` (unique); the hook above                                                   |
| `src/admin/StaffGroups/MembersField.tsx`, `members.ts` | the checklist; pure `membersShown`, `toggleMember`                                                                                                                                      |
| `src/payload.config.ts`                                | both registered; NOT in the multi-tenant plugin                                                                                                                                         |
| `scripts/seed.ts`                                      | the mock school and staff                                                                                                                                                               |

### Tests

- `tests/unit/access/people.test.ts`: the table above, role by role
- `tests/unit/lib/people.test.ts`: last word, suffixes, "Last, First", one word, empty; two
  Smiths sort by first name; the override; accents
- `tests/unit/lib/staff-groups.test.ts`: a valid sub-group; no school; one level; someone from
  another school named; labels
- `tests/unit/admin/staff-group-members.test.ts`: the filter; tick and untick
- `tests/integration/people.test.ts`:
  - the sync creates staff; the district can't, and can't change their CSI fields
  - the sync can't delete; schools and anyone signed out are refused
  - the sort name: the district's override wins, the sync can't set it
  - a school's group can't be renamed, deleted or given members by the district, and can't be
    made by the district even by claiming a CSI location
  - a sub-group is made, filled, renamed and deleted; someone from another school is refused by
    name; one level; the sync can't touch it
- `tests/e2e/people.spec.ts`:
  - the district sees the CSI staff read-only, with no "Create new"
  - the district makes a sub-group in the mock school: the checklist before and after choosing a
    school, A–Z, the filter, tick and save, then untick and save
  - a school manager has no menu items and gets 403 from both APIs
- `tests/e2e/admin-planes-axe.spec.ts`: the staff list, a staff member's form, a sub-group's form
  with its checklist, and the staff groups list, in both themes; forms wait for the repaired
  document tabs

## 39. Staff directories, part B: the CSI sync (Jason, 2026-11-13)

The pipeline is: source rows → `mapCsiRows` → `planStaffSync` → `assertStaffOnly` → written **as the sync**. The sync writes through the local API as `system-sync` with `overrideAccess: false`, so the collections' own rules (§38) bound what it can touch. It creates staff and school groups and writes CSI's fields. It never writes a sort name, a sub-group or who is in one, and it never deletes.

**Source.** A `StaffSource` is `{ name, fetchRows() }` returning raw rows in whatever shape CSI sends. The transport is decided later (Jason). `CSI_SOURCE=mock` uses `mockStaffSource` (`src/sync/csi-mock.ts`): one school, "SHS (mock)" (`MOCK-SHS`), with eight plainly fake staff. When `CSI_SOURCE` is unset there is no source, and the sync does nothing. **The row shape is assumed** (`tests/fixtures/csi/README.md`): `employeeId`, `name`, `email`, `title`, `locationId`, `locationName`. When a real export is captured, only `mapCsiRows` changes.

**No student data** (CLAUDE.md rule 4; `11` §4). CSI holds none, and staff and students share one email domain, so the domain proves nothing. The layers that apply:

1. **Source scope:** the source reads staff only.
2. **Student-marker filter** (`mapCsiRows`): a row whose title, role or type says student or pupil, or that has any non-empty key matching student, grade, guardian, parent, birth, dob, homeroom or enroll, is **dropped and counted**. The counts name no one.
3. **Field allowlist:** a record is built from the six fields only; anything else in a row is never read.
4. **Schema:** `people` has nowhere for student data to land.
5. **`assertStaffOnly`:** checked again just before writing, independently of the mapper. If anything student-like gets that far, the whole run stops and nothing is written.

A real export with a staff field that matches a student key (for example a "grade taught") would drop real staff. The departure guard below would then refuse the run rather than hide them.

**Plan** (`planStaffSync`, pure):

- **Matching:** by CSI ID. Only changed fields are written, and an unchanged feed writes nothing.
- **Departures:** someone missing from the feed is set `active: false`. Someone back is set `active: true`. Nobody is deleted.
- **Schools:** a new location gets its school's group, and a renamed location renames it.
- **Last-known-good:** an empty feed, or one that would hide more than 5 people and more than a quarter of active staff, is **refused whole** with a reason in words.

Records are written one at a time. A failing one is counted in `errors`, and the run goes on. `syncedAt` is set on each record written. Log lines carry CSI IDs, never names.

**Moving school.** The sync changes a person's school but never sub-group membership. A sub-group's hook therefore refuses only people being **added** from another school. Anyone already in it who has since moved is dropped quietly on its next save (`keepAtSchool`).

**Running it.**

- **Nightly:** the `csiStaffSync` task runs at 02:00 (`0 2 * * *`) on Payload's jobs queue. It doesn't retry; the next night is the retry.
- **Sync now:** `POST /api/staff-sync/run`, district only (403 otherwise). It returns the summary, or 409 with "No CSI connection is set up yet."
- **Seed:** `scripts/seed.ts` runs the sync from the mock source.

**No "Sync now" button in the dashboard** (Jason, 2026-11-13: skip it). The endpoint stays for the district's own use. A run history (the ops dashboard, `11` §10) is not built. Public pages refresh with the staff block (part C).

### Files

| File                                      | Does                                                                                                                   |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `src/lib/csi/map.ts`                      | pure: `CSI_STAFF_FIELDS`, `mapCsiRows` → `{ records, dropped: { student, incomplete, duplicate } }`, `assertStaffOnly` |
| `src/lib/csi/plan.ts`                     | pure: `planStaffSync` → `{ ok, schools, create, update, hide }` or `{ ok: false, reason }`                             |
| `src/lib/staff-groups.ts`                 | `keepAtSchool`                                                                                                         |
| `src/sync/staff-sync.ts`                  | `StaffSource`; `runStaffSync(payload, source, now)` → summary                                                          |
| `src/sync/csi-mock.ts`                    | `MOCK_CSI_ROWS`, `mockStaffSource`, `staffSourceFromEnv`                                                               |
| `src/collections/endpoints/staff-sync.ts` | `staffSyncEndpoint`, `staffSyncTask`                                                                                   |
| `src/collections/StaffGroups.ts`          | the hook: only additions refused; moved members pruned                                                                 |
| `.env.example`                            | `CSI_SOURCE`                                                                                                           |

### Tests

- `tests/fixtures/csi/staff-with-students.json`: four staff, five planted student rows (by
  title, grade, guardian, role, date of birth), three incomplete rows and a duplicate; extra
  fields (a home address, a salary)
- `tests/unit/lib/csi-map.test.ts`: the four staff kept, trimmed and lowercased; only allowlisted
  fields; every student row dropped and counted, naming no one; incomplete and duplicate rows;
  `assertStaffOnly`
- `tests/unit/lib/csi-plan.test.ts`: create; no-op; only changes; a move; hide, no re-hide,
  re-show; new and renamed schools; empty feed; mass departure refused; a handful allowed
- `tests/integration/staff-sync.test.ts`:
  - **the student fixture leaves no student record and no student detail anywhere** (release-blocking)
  - a first sync makes schools and staff
  - an unchanged feed rewrites nothing
  - a change keeps the district's sort name and sub-group
  - hide and re-show; rename and move
  - a moved member drops out of the old sub-group on its next save
  - CSI unreachable, an empty feed and a mass departure each change nothing
  - "Sync now": the district runs it, no source gives 409, others get 403

## 40. Staff directories, part C: the staff list block (Jason, 2026-11-13)

A **Staff list** (`staffList`) shows **one group or sub-group**: a school's group lists everyone at the school, and a sub-group lists the people ticked in it. There is no title filter; AMS's Administrators, Counselors and Teachers views become sub-groups. **District only** (Jason): it is not in `SCHOOL_BLOCKS`, so `checkSchoolLayout` refuses it from a school on every route. It is offered on a page and inside Columns.

**Settings → data → render.**

1. **Settings:** `toStaffList` (`src/content/blocks.ts`) maps `{ heading, group, maxColumns }` to a `StaffListBlock`. A block with no group is dropped. **People side by side, at most** (`maxColumns`, a radio of 1–4, default 3; Jason 2026-11-13: "a maximum of n columns, whether there is one staff member or 500") reaches the list as `data-max-columns`. The grid gives each card at least 16rem or 1/N of the row, whichever is wider, so a wide screen stops at N and a narrow one shows fewer. **Wider than the text when it must** (Jason, 2026-11-13): the page's reading column (`--measure`, 68ch) holds only two 16rem cards. At 3 or 4 the whole block (heading and cards) widens, centred, to 56rem or `--measure-wide` (72rem). It stays at least `--space-xl` from the screen's edges and is never narrower than the column (`.block` in `StaffList.module.css`). Inside a Columns block's column (`data-column`) it never widens. **Show each email as** (`emailDisplay`, Jason 2026-12-14, shared with School leaders as `emailDisplayField`): the full address (default), a link on the person's name, or an email icon (lucide `Mail`, 44px target). Every form is named "Email <name>" for a screen reader.
2. **Data:** `resolvePageBlocks` calls `listStaff(group)` (`src/content/people.ts`, read as the platform):
   - a school's group gives its active staff;
   - a sub-group gives its members who are active and still at its school;
   - both are sorted by `sortKey`;
   - only `{ id, name, title, email }` leaves the content layer.

   No staff means the block is dropped.

3. **Render:** `StaffList` puts a heading, if set, on a named `Section` at the block's level. People are list items, not headings, so the outline gains no levels. `StaffDirectory` (client) renders each person's name, title as CSI gives it, and an email link: `mailto:` with an icon and the visible word "Email", named for the person ("Email Jane Smith") through `VisuallyHidden`. With **10 or more** people, a "Find a staff member" search box filters by every word typed, in the name or title, ignoring case and accents (`staffShown`). An `aria-live` count shows "N of M people". The whole list is server-rendered, so it works without JavaScript. Visitor-facing words are props, ready for Phase 7.

**Refreshing.** A staff list can sit on any page of any site, so a change refreshes every site (`revalidateAllSites`), as alerts do.

- A district edit, such as a sort name or a sub-group change or deletion, refreshes through `revalidateStaffChange` / `revalidateStaffDelete` on both collections.
- The sync's writes are marked (`STAFF_SYNC` in `req.context`) and skipped. "Sync now" refreshes once at the end when anything changed.
- The nightly run is outside a request, so its changes show on the pages' hourly refresh.

### Files

| File                                                                | Does                                                                                      |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `src/collections/blocks/index.ts`                                   | `staffListBlock` (`heading`, `group` → `staff-groups`); in the page's blocks and Columns' |
| `src/content/types.ts`                                              | `StaffListBlock`, `StaffMember`, `ResolvedStaffListBlock`; both block unions              |
| `src/content/blocks.ts`                                             | `toStaffList`                                                                             |
| `src/content/people.ts`                                             | `listStaff(groupId)`                                                                      |
| `src/content/resolve-blocks.ts`                                     | the `staffList` case                                                                      |
| `src/blocks/StaffList/`                                             | `StaffList`, `StaffDirectory`, `staff-filter.ts` (`staffShown`), CSS, stories             |
| `src/blocks/BlockList.tsx`                                          | renders it                                                                                |
| `src/collections/hooks/revalidate-staff.ts`                         | the two refresh hooks                                                                     |
| `src/sync/staff-sync.ts`, `src/collections/endpoints/staff-sync.ts` | `STAFF_SYNC`; one refresh after "Sync now"                                                |

### Tests

- `tests/unit/blocks.test.ts`: the mapper (heading and group; no group dropped; `maxColumns` 1–4,
  else 3); the library table
- `tests/unit/access/school-layout.test.ts`: a school cannot add one
- `tests/unit/blocks/staff-filter.test.ts`: the filter
- `tests/integration/staff-directory.test.ts`:
  - a school's group lists everyone there, A–Z, nobody hidden
  - a sub-group lists only its active members
  - only name, title and email leave the content layer
  - another school's staff never appear; an unknown group lists nobody
- `tests/e2e/staff-directory.spec.ts`: on a public page, the mock school A–Z, titles as given, an
  email link named for its person, no filter under ten, exactly 4, 3 and 2 across in the first row when set, the wide list at least
  24px from both screen edges with no sideways scroll,
  and a one-person sub-group, with axe in both themes
- `tests/e2e/admin-planes-axe.spec.ts`: a page holding a staff list, its Group picker, in both
  themes
- Storybook `Blocks/StaffList` (sub-group, no heading, a whole school with the filter, one, two and
  four across): the component axe gate, LTR and RTL

## 41. Phase 5 exit check and close-out (2026-11-13)

### Files

| File                                     | Holds                                                                                                                                                                                                                        |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/integration/phase-5-exit.test.ts` | The audit trail over the real stack for each Phase 5 type. Announcements: send, send back, resend, approve, delete. A school's own event: publish, delete. An alert: publish, delete.                                        |
| `tests/e2e/phase-5-exit.spec.ts`         | Two journeys no other spec walks end to end: an emergency alert from its template reaching a school's site (`alert-to-live`), and a school's announcement approved from the queue's diff and on its site (`approve-to-live`) |

Measured locally: **alert-to-live 472 ms** (`04` §9.7 asks for under 60 s) and
**approve-to-live 419 ms**.

### Exit criterion (`05`)

| Clause                                                              | Where it is proven                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every approval-path action is in the audit trail                    | Pages: `audit-trail.test.ts`. Announcements, events and alerts: `phase-5-exit.test.ts`. Auto-approval recorded as `auto-approve`: `auto-approval.test.ts`. Staff are not on the approval path: each sync run logs its summary (§39)                                                                                                                   |
| All four modules **author**                                         | Announcements: `announcements.spec.ts`, `school-plane.spec.ts`. Events: `events-school.spec.ts`, `calendar.spec.ts`. Alerts: `alerts.spec.ts`. Staff: from CSI, with sub-groups in `people.spec.ts`                                                                                                                                                   |
| … **syndicate**                                                     | Announcements: COPE, `news-pages.spec.ts`, `news-feed.spec.ts`. Events: a calendar block shows any site's calendars (`calendar.spec.ts`). Alerts: placed by sites, by level or chosen, and by pages (`alerts.test.ts`). Staff: any group on any site's page (`staff-directory.spec.ts`)                                                               |
| … **render**                                                        | `news-pages.spec.ts`, `news-feed.spec.ts`, `calendar.spec.ts`, `alerts.spec.ts`, `staff-directory.spec.ts`, each with axe in both themes                                                                                                                                                                                                              |
| … **revalidate**                                                    | Announcements: `news-pages.spec.ts` "@smoke … within seconds", and `approve-to-live` above. Alerts: `alert-to-live` above. Start and end passing: `schedule.test.ts`. Staff: district edits refresh every site; sync runs refresh once (§40)                                                                                                          |
| … **route through approval**                                        | **Announcements** go through it (`approve.test.ts`, `approval-queue.spec.ts`, `phase-5-exit.spec.ts`). **By Jason's decisions** the other three don't: events skip approval (2026-11-11; CLAUDE.md rule 3's exception, proven no wider than the school's own by the isolation suite), and alerts and staff are district only (2026-11-12, 2026-11-13) |
| District syndication reaches a school tenant                        | `news-pages.spec.ts` "@smoke a district announcement reaches a school's list within seconds", `news-feed.spec.ts`                                                                                                                                                                                                                                     |
| A CSI sync populates the schools' staff groups                      | `staff-sync.test.ts` "a first sync makes each school's group and puts its staff in it". The seed runs the sync (`MOCK-SHS`)                                                                                                                                                                                                                           |
| Student records are provably rejected                               | `staff-sync.test.ts` "NO STUDENT DATA (release-blocking)", `csi-map.test.ts`. The planted student rows leave no record and no detail anywhere                                                                                                                                                                                                         |
| A simulated CSI outage leaves the directory serving last-known-good | `staff-sync.test.ts` "CSI unreachable"; also an empty feed and a mass departure                                                                                                                                                                                                                                                                       |

### Definition of done (`05`)

| Item                                         | State                                                                                                                                                                                                                                                          |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types; unit, integration, e2e                | Green 2026-11-13: unit 1835, integration 482, e2e 323/323 (fresh database)                                                                                                                                                                                     |
| Zero critical/serious axe — public and admin | Component gate (LTR + RTL), including AlertBar, StaffList (1–4 across), the calendar and the news feed. Whole-screen admin axe, both themes, including the staff screens, a sub-group with its checklist, and pages holding a feed, a calendar or a staff list |
| RTL for new layout                           | Public blocks run through the RTL component gate. All CSS is logical properties only (stylelint), including the staff list's breakout                                                                                                                          |
| Isolation tests                              | Green. Extended to events (a school's own only), alerts, people and staff groups (district and sync only; the sync's limits)                                                                                                                                   |
| New surfaces against `07`                    | Automated axe; keyboard and labelled native controls (the staff checklist, the day-and-time picker). The screen-reader smoke test is a manual release check, not yet run                                                                                       |
| Content-access boundary lint                 | Green. Staff lists and alerts read through `src/content/`                                                                                                                                                                                                      |
| ADRs and docs                                | ADR-15 revised (CSI, `02` §12); `11` rewritten for CSI (#98); this document §1–§41; `CLAUDE.md` status                                                                                                                                                         |
| Add-on register (`01` §4.4)                  | Reviewed 2026-11-13: school page composition was requested and adopted at level B (Jason, 2026-11-04); nothing else requested; none dead                                                                                                                       |
| Migration mapper stub per slice              | **Deferred (Jason, 2026-11-13).** No Finalsite export has been captured, so a stub would map an invented shape (CLAUDE.md: capture a real payload first). Built with the template census (`10` §2). Staff need none (seeded from CSI)                          |
| Behind preview until acceptance              | Nothing is deployed; applies from the pilot (Phase 9)                                                                                                                                                                                                          |

### Carried forward

| Item                                                                                                     | Where it lands / who decides                                                                            |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Migration mappers** for announcements, events and alerts (`05` per slice; CLAUDE.md "built alongside") | With the template census / first Finalsite export capture (`10` §2) — **deferred by Jason, 2026-11-13** |
| **CSI transport** and the **real row shape** (`11` §2; `tests/fixtures/csi/README.md`)                   | When CSI access arrives                                                                                 |
| **Alert template wording** (an emergency message is policy)                                              | The district to confirm (`ALERT_TEMPLATES`)                                                             |
| `04` §9.7 "to all Tier 1 locales" and the `alertTemplates` collection with verified translations         | Phase 7 (`08` §7.2); English proven here                                                                |
| Alerts as a "short-TTL edge fragment" (`03` §2)                                                          | Built as revalidate-every-site (472 ms locally); the edge purge comes with the hosting work (`09` §4.2) |
| Sync status and run history on the district dashboard (`04` §3.1, `11` §10)                              | Not built; runs are logged. No "Sync now" button (Jason, 2026-11-13)                                    |
| Announcement `heroImage`, staff photos                                                                   | Phase 6 (media); staff photos only if CSI ever holds them                                               |
| Screen-reader smoke test of the new admin screens                                                        | Manual release check; Phase 8 AT audit                                                                  |
| Earlier phases' open items (`04` §19)                                                                    | Unchanged unless noted above                                                                            |
