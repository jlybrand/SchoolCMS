# 03 — Data Model & Access Control

Schema-as-code in Payload. This document is the source of truth for collections,
relationships, and the permission model. Field lists are the authoring contract, not
exhaustive.

**The most important section is §6.** With Payload, tenant isolation is enforced by access
functions rather than by the database (`02` §4.2). The adversarial test suite in §6.4 is
therefore load-bearing, not a formality.

## 1. Collection map

```mermaid
erDiagram
    TENANTS ||--o{ USERS : "assigned to"
    TENANTS ||--o{ PAGES : owns
    TENANTS ||--o{ POSTS : owns
    TENANTS ||--o{ EVENTS : owns
    TENANTS ||--o{ PEOPLE : owns
    TENANTS ||--o{ DOCUMENTS : owns
    TENANTS ||--o{ MEDIA : owns
    TENANTS ||--o{ ALERTS : owns
    TENANTS ||--o{ REDIRECTS : owns
    TENANTS ||--|| NAVIGATION : has
    TENANTS ||--|| SETTINGS : has
    PAGES ||--o{ BLOCKS : "contains (district only)"
    POSTS }o--o{ TENANTS : "syndicated to"
    EVENTS }o--o{ TENANTS : "syndicated to"
    DOCUMENTS }o--|| MEDIA : file
    PEOPLE }o--o| MEDIA : photo
    ALERTS }o--o| ALERT_TEMPLATES : "uses"
```

## 2. Collections

### `tenants`

The spine. One document per site (district + 27 schools).

- `name`, `slug`, `hostname` (unique, drives routing), `type` (`district` | `school`),
  `status` (`active` | `hidden`). _(`powerSchoolBuildingId` removed 2026-11-13: staff groups are CSI locations, not mapped to tenants — `11` §5.)_
- **Adding a tenant = creating a document.** DNS is already wildcarded. No deploy.

### `users`

Payload auth collection, backed by Entra ID (`02` §7).

- `email`, `name`, `entraObjectId` (unique — the durable identity), `roles`
  (`district-admin` | `school-manager` | `contributor`), `tenants` (relationship), `lastLoginAt`.
  _No `defaultTenant` (removed 2026-10-23):_ nothing read it, and beside `tenants` it read as the
  school assignment — a district admin set it, left `tenants` unchanged, and the manager kept
  their old school. `tenants` is the only school assignment.
- **`pageSections`** (Jason, 2026-12-18) — the pages a `contributor` looks after, each with everything
  under it. Read by `src/access/contributor.ts`; district-only to change, and audited (§6.1).
- **`postBoards`** (Jason, 2026-12-18) — the boards a `contributor` posts on. As `pageSections`.
- **`autoApprove`** — array of granted scopes (`posts.routine`; `events.schedule` removed 2026-11-11 — events skip approval), **empty
  by default**. Set only by a `district-admin`, per user, deliberately (`04` §4.3). Never
  defaulted by role, tenant, or collection. Changes to this field are audited.
- **No password is stored** for Entra-authenticated users. Roles and tenant assignments
  refresh from Entra group membership at login.
- The single break-glass local admin is an explicitly flagged document, MFA-protected and
  audited (`02` §7).

### `pages`

- `tenant`, `title`, `slug`, `layout` (its sections), `parent` (self-relation for hierarchy/nav),
  `visibility` (`public` | `staff`), `seo` (group — stored as `meta`, see below),
  `publishAt`, plus drafts/versions.
- The SEO group is `meta.title` and `meta.description`: optional, plain fields, surfaced to
  the rendering layer as `Page.seo`. Both fall back at render — the title to the page's, the
  description to the first paragraph of its first Text section — so a page nobody wrote them for is still
  described. A share image joins with `media` (Phase 6). `plugin-seo` was evaluated and not
  adopted (`02` §2); the group keeps its name and shape.
- `requiresTranslationReview` (bool) — gates locale publication for high-stakes content
  (`08` §7.1).
- **Permalink** (Jason, 2026-10-29) — every page answers at `/dd2/pages/<id>`, which redirects
  (302) to its current path, so a link survives a rename or a move (cf. Finalsite
  `/fs/pages/<id>`). `dd2` is a reserved top-level slug — the platform's namespace on every site.
  Menu links (`navigation`), call-to-action buttons, cards and links in the words may point at a
  page rather than an address and resolve to its current path at render; a page that is not
  published, public and on the link's own site is dropped. Web addresses stay available for
  outside resources.
- **Hide from navigation** and **hide from search engines** (Jason, 2026-10-29) — district-only
  checkboxes. The first leaves the page out of tree-built section menus (it is still served and
  in the sitemap); the second sets `noindex, follow` and leaves it out of the sitemap. Hiding from
  the site's own search arrives with search (Phase 6).
- **Page settings** (Jason, 2026-10-29) — on the district's plane the settings (title, address,
  place, type, visibility, search and sharing, scheduled publish, permalink, linked page, hide
  options) open from a gear in a page toolbar (History, Clone, Delete, Unpublish) at the foot of
  the page; school managers' forms are unchanged.
- **Linked page** (Jason, 2026-10-29) — district-only. *Internal redirect*: visiting the page sends
  the visitor (307) to a page on the same site or a district page — never an outside address,
  never itself, never another linked page; a target that is not live makes the page 404. Marked
  by a chain icon alone (named "Linked page" for assistive technology) in both planes' page lists. *Reuse content*: the page shows a
  district page's title and content at its own address (links in it lead to the district site;
  canonical is the district page; out of the school's sitemap; follows the district page's
  edits); a source that is not live makes the page 404.

**Every page is composed (Jason, 2026-11-04).** A page's words are Text sections in `layout`
(§3) among its other components; a school manager composes with the simple components, the
district with all of them. There is no page type and no `body` field: both were retired by
expand/contract (PR #69 converted every page, PR #70's `scripts/retire-page-body.sql` dropped
the columns).

The five fixed types this table once listed (`about`, `contact`, `staff`, `calendar`,
`documents`) were retired: none ever had fields of its own, a school manager does not create
staff pages, contact details are written freely, and staff directories, calendars and documents
are **components the district places** on a composed page (Calendar: grid / list / carousel;
Directory from the people database). Stored rows convert with `scripts/collapse-page-types.sql`.

Enforced by field-level access and admin conditions, not by UI convention. **Since 2026-11-04
(Jason) a `school-manager` composes too**, with the simple components only — see `01` §4.1 and
`src/access/school-layout.ts`; all pages become composed. **This is a single access
predicate** — enabling school-level composition later (`01` §4.1) changes that predicate
and adds editor guardrails; it does not require new collections, blocks, or templates.

### `posts` (news & announcements)

- `tenant`, `title`, `slug`, `excerpt`, `body` (constrained rich text), `category`,
  `heroImage` (relation to `media`, alt required), `publishedDate`, `visibility`.
- **`syndication`:** `scope` (`this-tenant` | `district-wide` | `selected`),
  `syndicatedTo` (relationship to `tenants`). Drives COPE feeds.
- _As built (2026-10-28):_ `heroImage` waits for `media` (Phase 6), as the pages share image
  does. _Built (2026-11-16, Phase 6 B2):_ a relation to `resources` (the one library), this
  site's images only, with the library's alt text; see `docs/phases/06` §4. `publishedDate` is display only and district-only; it is stamped on first publish and
  never holds a post back, since a date a school set that withheld a post would be a scheduled
  publish. `syndication` is district-only at field level, read included (`04` §2.7). `body` is
  required to send or publish, not to create, so a post can start from its headline.
- **Boards, folders and tags — decided by Jason, 2026-10-28; replaces `category`.**
  - `post-folders` (tenant-scoped, `name`) group a site's boards; a site may have several.
  - `post-boards` (tenant-scoped, `folder` of the same site, `name`; shown as "Folder → Board").
    Each post has exactly **one** `board`, of its own site.
  - `post-tags` — **one district-wide list**; a post may carry any of them. Never free-typed.
  - The **district** makes all three; a school manager reads their own site's folders and
    boards and the tag list, and picks a board and tags when posting.
  - **Reach is the post's own `syndication`** (the hybrid, chosen over board-level sharing). A
    feed shows the posts that reach its site, narrowed by boards and then by ANY of its tags; a
    filter never widens what a site can show.

### `events` (calendars, meetings, athletics)

**Built 2026-11-11 with the fields of a Finalsite calendar event (Jason: "the same fields as
Finalsite calendar events").**

- `tenant`, `calendar` (one, of the event's own site), `title`, `start`, `end` (optional),
  `allDay`, `location`, `repeat` (Finalsite's choices: daily, weekdays, MWF, TTh, weekly,
  monthly, yearly) with `repeatUntil` (required when it repeats), `notes`.
- **`notes`** — constrained rich text, shown when a reader clicks the event. It is where a pasted
  agenda lands, so it is the `agendaBody` this section used to name: the paste handler normalizes
  to the element allowlist (`07` §4). Finalsite's separate Description is not built — one field,
  not two that mean nearly the same.
- **`calendars`** replace `category`, as boards did for posts. Every calendar belongs to one site;
  each site gets its own, made with the site; the district makes the others ("District HS").
  **Athletics is a calendar, not a module** — no teams or rosters collection (`01` §5).
- **Feed calendars (2026-11-11).** A calendar's events are either added here or copied from an
  outside calendar's iCal address (`source`, `feedUrl`) — hourly, every repeat expanded, the last
  good copy kept on failure. Copied events carry `feedUid` and are read-only to everyone.
- **No `syndication`.** Reach is chosen by the calendar block, which may show any site's
  calendars (the district places it, as a news feed's boards).
- **No approval (Jason, 2026-11-11).** A school manager publishes, changes and removes their own
  school's events directly; no review fields. The district sees them in the activity log.
- `recurrence` is stored as the choice and its last date; `toRRule` writes it as an RRULE for the
  iCal feed. **iCal** subscribe links per calendar: built 2026-11-11 — `/calendars/<id>.ics` on the
  calendar's own site; no per-event pages (Jason: skipped).

### `people` (staff directories)

_(Revised 2026-11-13: staff come from **CSI**, not PowerSchool, and CSI holds only a name,
email, title and location — `11` §3. Built: `docs/phases/05` §38–§40.)_

- `name` (one field), `title` (as CSI gives it), `email`, `group` (the person's location — a
  school's group in `staff-groups`), `active`, `csiId` (unique), `syncedAt`; `sortName` (the
  district's "Sort as") and `sortKey` (the A–Z key, worked out on save).
- **Every record comes from CSI:** only the sync (`system-sync`) creates one or writes the CSI
  fields, which are read-only in the dashboard. The district edits only `sortName`. A departure
  is hidden (`active: false`), never deleted.
- **Not tenant-scoped, district only:** schools neither see nor reach staff data.
- No `department`, `phone`, `photo`, `bio` or `visibility`: CSI holds none of them.
- **No student fields exist on this collection** — there is nowhere for student data to
  land.

### `staff-groups`

- A **school's group** is a CSI location (`csiLocationId`): the sync makes and names it, and
  everyone at the location is in it.
- A **sub-group** (`parent` → a school's group; `members` → its staff) is the district's: made,
  named, filled and deleted in the dashboard. One level deep; members must be at its school.
- `label` ("SHS › Nurses") is worked out on save. Not tenant-scoped; district only.

### `resources` and `resource-folders` — the file library (replaces `media` and `documents`)

_(Revised 2026-11-13, Jason: **one** library, as Finalsite's Resources, in place of separate
`media` and `documents`. Built: `docs/phases/06` §1.)_

- **`resources`** — a Payload upload collection (local disk in development, R2 when
  configured): `tenant`, `title`, `description`, `tagsText` → `tags`, `folder`, `kind` (`image`
  | `document`, from the file's type), focal point, derivatives (`thumbnail` 400, `card` 800,
  `hero` 1600, webp).
  - **Images:** `alt` is required unless `isDecorative` — enforced by field validation **and** a
    `beforeValidate` hook, not only by the form (CLAUDE.md rule 7).
  - **Documents:** `remediationStatus` (`attested` | `not-attested`; Jason removed
    `not-applicable` on 2026-11-16) is
    required at upload; `attestedBy` / `attestedAt` are recorded when attested (`07` §5).
    `not-attested` documents are the district's work queue. **The platform records status; it
    does not remediate.**
  - Accepted: JPEG, PNG, GIF, WebP; PDF and Office documents. **No video** (YouTube only —
    Jason) and **no SVG** (it can carry script).
  - **Replacing a file** (Jason, 2026-11-16): a new file of the same kind in an existing entry,
    keeping its id; a replaced document is marked `not-attested` (`docs/phases/06` §11).
  - **Where it's used** (Jason, 2026-11-17): **worked out, not stored**. A file can be used only
    by its own site's pages and announcements, so its published uses are read from those when
    its page opens. No reference table to keep in step (`docs/phases/06` §12).
  - Not yet: `visibility` (`public` | `staff`) waits for Entra sign-in (Jason, 2026-11-13);
    `localeOf` joins with Phase 7 (`08` §9).
- **`resource-folders`** — `tenant`, `name`, `parent` (nests, same school only, never inside
  itself), `label` ("Forms › Enrollment").
- **Access:** the public reads every file; a school manager reads, uploads, changes and removes
  their own school's — **no approval** (Jason: a file is not on the site until an approved page
  uses it); the district works across every site. Every change is in the activity log.

### `alerts`

- `tenant` (or district for global), `template` (relation to `alertTemplates`, nullable),
  `variables` (JSON), `message` (free text, used when no template), `severity`
  (`info` | `warning` | `emergency`), `link`, `startAt`, `endAt`, `syndication`.
- Rendered as a short-TTL edge fragment so emergency updates propagate in seconds without a
  rebuild.

### `alertTemplates`

*(As built: not a collection. The templates are fixed in code (`src/lib/alerts.ts`) and an
alert's words are translated as any other words are — Jason, 2026-12-09; `08` §7.2.)*

- `key`, `severity`, `body` (with named `{{variables}}`), `variableSchema`.
- **Payload field localization is enabled on this collection** for Tier 1 locales (`08`
  §7.2). Each template is human-verified once, up front, so an emergency alert publishes in
  every Tier 1 language instantly without machine translation under pressure.

### `redirects`

- `tenant`, `from`, `to`, `type` (301/302). Seeded from the Finalsite URL map (`10`).

## 3. Blocks (district composition only)

`composed` pages hold an ordered `layout` block array. Blocks are available to
`district-admin` only.

### 3.1 The block register

Derived 2026-08-28 from a census of the Finalsite elements, modules, and layout elements DD2
uses today (§3.5). Batches are **dependency order, not priority** — a block cannot be built
before the collection it reads. 16 blocks; 8 have no unmet dependency.

**Batch 1 — no new collections; buildable against `pages` alone**

| Block          | Holds                                                                                                                                            |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `RichText`     | Constrained rich-text body (§2, `07` §4). Wraps the existing component; `baseLevel` threaded as a prop                                           |
| `CallToAction` | Heading, short text, one link styled as a button                                                                                                 |
| `Accordion`    | Array of heading + rich text; the block owns the heading level                                                                                   |
| `CardGrid`     | Cards of title, blurb, link. Text-only until `media` lands                                                                                       |
| `ChildPageNav` | Auto-lists children of the current page via `pages.parent`. Covers Finalsite's Navigation _element_ — distinct from the `navigation` global (§5). Stores only an optional heading: the list is `Page.children`, resolved by the content layer and threaded through `BlockList` (§3.2) |
| `Embed`        | Domain-allowlisted iframe (`02` §7, `07` §6). Required `title`. Carries YouTube video (§3.4). YouTube from 2026-08-28; **widened 2026-12-02 (Jason)** to Microsoft Forms, Google Forms, Docs, Slides and Maps, and Dorchester County's GIS school lookup — see §3.3. Never "any iframe". District-only. Stores a pasted link and a title; the rendered `src` is rebuilt from constants per provider (YouTube on the no-cookie host), never the editor's string |
| `Divider`      | Decorative separator, `aria-hidden`                                                                                                              |

**Batch 2 — requires `media`**

| Block       | Holds                                                                             |
| ----------- | --------------------------------------------------------------------------------- |
| `Hero`      | Image, and optional heading, subheading and button — "images will not always have a heading" (Jason). **Built 2026-11-13**, district only |
| `Image`     | Single image with optional caption; `alt` sourced from the library (never re-entered). **Built 2026-11-13**, in the school palette |
| `ImageText` | Image beside rich text, side selectable                                           |
| `Gallery`   | Grouped images                                                                    |

`CardGrid` gains its image field in this batch.

**`media` stays in Phase 6** (decided 2026-08-28). Batch 1 ships without images rather than
pulling `media` forward or accepting external image URLs as an interim — an image path that
bypasses `media` would also bypass alt-required-at-upload (rule 7).

**Batch 3 — requires Phase 5 collections**

| Block         | Requires                                                |
| ------------- | ------------------------------------------------------- |
| `FeedBlock`   | `posts` (built 2026-10-28); honours syndication scope (`02` §6) |
| `Calendar`    | `events` (built 2026-11-11): chosen calendars from any site, as a list (number of events) or a month grid; an event's notes open on click |
| `StaffList`   | `people` (built 2026-11-13): one group or sub-group, A–Z, 1–4 side by side |
| `AlertInline` | `alerts`                                                |

**Batch 4 — requires Phase 6 collections**

| Block          | Requires                                            |
| -------------- | --------------------------------------------------- |
| `DocumentList` | `resources` (built 2026-11-16): one folder of the site's library, A–Z; a not-attested document is listed with a note offering an accessible copy (`07` §5) |

### 3.2 The block contract

Every block ships with:

- An AA-conformant template with **block-owned heading levels** — a block cannot produce a
  heading-order violation regardless of placement. `baseLevel` is threaded as a prop; these
  are server components and server components have no context. **Nesting (`Columns`, Jason
  2026-11-04) keeps this:** a column threads `baseLevel` one step below its nearest heading
  (`columnLevels`), so a block inside a column is placed in the outline as it is on a page.
- Required accessibility fields where applicable (alt text, accessible names, `title` on
  embeds).
- **CSS logical properties only** — no `margin-left`, no `text-align: left`, anywhere. RTL
  support for Arabic depends on this from the first block (`08` §6).
- A Storybook entry and an axe test in the same PR (`06`).

**A block never fetches. Decided 2026-08-28.** `src/blocks/` may not import the Payload SDK
(rule 1), so a block renders its own row plus whatever the template threads down — today
`baseLevel` and, for `ChildPageNav`, the page's children.

`Page.children` sits on the **page**, beside `path` and `parentId`, because a page's position
in its own tree is a fact about the page rather than about any block that displays it —
breadcrumbs and a section menu want the same data. The content layer resolves it (one query in
`getPageByPath`; grouped in memory from the query `listPagePaths` already runs, so the
28-tenant build pays nothing). Only children with a **reachable URL** appear: drafts,
staff-only pages, and the front page's children are absent, because a menu entry that 404s is
worse than a missing one and would be cached (`02` §5).

Two consequences worth stating, since neither is obvious from the code:

- `ChildPageNav` is the **only** block whose emptiness the mapper cannot judge — its content is
  not in its own row — so the renderer drops it, and `BlockList` filters it before `Stack` can
  give a null block a gap on both sides. Everywhere else, emptiness is a mapper decision.
- It is the first **cross-document dependency in the render**: publishing a child changes the
  parent's page. The parent emits only its own `documentTag`, so whoever wires the revalidation
  hooks (`09` §4.2) has to purge the parent too.

This does **not** generalise to `FeedBlock`, `StaffList`, `DocumentList` or `Gallery`. Those
render an editor-**configured** query — a genuinely different problem.

**Decided by Jason, 2026-10-28, with `FeedBlock` (Phase 5): the resolve pass.** `toPageBlocks`
stays a pure function over JSON and maps a data block's *settings* (a feed: boards, tags, how
many), so the Phase 9 migration mappers can still run it with no CMS (`10` §5).
`resolvePageBlocks` (`src/content/resolve-blocks.ts`) then fills each data block with ready-to-
render items. `BlockList` accepts only `ResolvedPageBlock`s — a separate union from the stored
`PageBlock` — so a route that skips resolving does not compile. A data block with nothing to
show is dropped there (no heading over an empty box). Chosen over fetching in the mapper, a
route-level data bag, a link-only feed, and client-side loading; it is Finalsite's post element
(a saved board/tag/count query rendered on the server) with the query moved out of the component.
`StaffList`, `DocumentList` and `Gallery` join the same pass.

`plugin-multi-tenant` limits every relationship to a site-scoped collection to the document's own
site, with no per-field opt-out. A feed must pick other sites' boards (SHS's homepage showing
District News), so a field marked `custom.crossTenant` gets its own filter back from a config pass
that runs after the plugin (`src/lib/cross-tenant-relationships.ts`). Only the feed's boards are
marked; a feed narrows, and each announcement's own sharing still decides reach.

### 3.3 Open — require a decision before building

| Item                                                     | State                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Column layouts** (2/3/4-column, wide-left, wide-right) | **Built 2026-11-04 (Jason) as `Columns`: two or three columns, each holding any other block — nesting one level deep (no columns in columns).** The costs named here are met: heading levels are derived from where a block sits (`columnLevels` — a column heading one below the set's, its blocks one below that), so the editor still cannot skip a level; grid fills from the inline-start edge, so RTL reverses column order as it should; columns stack in reading order on narrow screens (Jason: stack on mobile, contents included). Wide-left/right and 4-column are not built |
| **`Tabs`**                                               | Same nesting cost, plus content hidden from in-page search, print, and site search. Leaning no                                                                                                                                                                                                                                                                                                                                                 |
| **`SocialFeed`** (Facebook, Instagram)                   | In scope by `01` §5 — embeds _in_ are permitted. But `07` §6 makes third-party embeds DD2's accessibility obligation, and these widgets conform poorly and change without notice. Separately, they load third-party tracking onto pages visited by minors — **a district policy question, not a feature decision**. Low-cost alternative: a link-out card rather than a live feed. YouTube is unaffected; it goes through `Embed`              |
| **`Container`** | Listed in Batch 1 on 2026-08-28 and **withdrawn the same day**: a section wrapper's whole purpose is to contain other blocks, and blocks do not nest (§3.2). Without nesting it is a styling field wearing a block's clothes, which §3.2 also rules out. It belongs with the column layouts above — resolve those first, and `Container` either follows or stays unnecessary. _(2026-11-04: column layouts resolved as `Columns`; `Container` still not built.)_ |
| **Widening the `Embed` allowlist** | YouTube only at launch (2026-08-28). **Widened 2026-12-02 (Jason):** Microsoft Forms, Google Forms, Docs, Slides and Maps, and Dorchester County's GIS school lookup (`maps.dorchestercounty.net`, ArcGIS Instant Apps "lookup"). Each is a named rule in `src/lib/embed-url.ts`, not a free-form frame source. **VPAT/ACRs (`07` §6) not yet recorded** — Jason chose to build first and record them before production: Microsoft (Forms), Google (Forms, Docs, Slides, Maps), Esri (ArcGIS Instant Apps, for the county app — the county's own configuration has none). Google's frames set Google cookies on pages visited by minors, unlike YouTube's no-cookie host — the same district policy question as `SocialFeed` below. Still held: the **athletics schedule provider** `01` §5 says DD2 already embeds — nobody has named which one, so it is a template-census finding (`10` §2) |
| **Whether MS Forms embedding is deferred** | **Resolved 2026-12-02 (Jason): not deferred.** Microsoft Forms embeds through `Embed`, as `01` §5 and ADR-12 say; only the native `FormBlock` is deferred (§3.4, wording narrowed) |
| **Manual ordering for `ChildPageNav`** | The menu is alphabetical by title, which is the only deterministic order available — `pages` has no ordering field. Adding one is an authoring-model decision (a `sort` field every editor then has to maintain, and a second place the site's structure is expressed) rather than a block decision. Leave it until a real section reads wrong alphabetically |
| **`SharedBlock`**                                        | A genuine gap. Finalsite's shared elements have no equivalent — COPE syndication (`02` §6) covers `posts`, `events`, and `alerts`, not arbitrary page sections. Needs a snippets collection plus a decision on whether editing a shared element re-triggers approval on every page referencing it. Not first batch                                                                                                                             |

### 3.4 Not building — recorded so it is not re-proposed

| Item                                            | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Video`                                         | Folded into `Embed` (2026-08-28). YouTube is effectively the only source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Captions attestation on `Embed`                 | Not added (2026-08-28). YouTube captions are configured on YouTube, so a CMS field would record a claim rather than enforce a state. `07` §6's captions requirement stands as **policy**, owned by whoever publishes the video — not as a schema constraint                                                                                                                                                                                                                                                                                                                                  |
| `FormBlock`                                     | Deferred add-on (§4). Only the native form builder — Microsoft Forms embeds through `Embed` (2026-12-02)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Calendar Tools (subscription/aggregation feeds) | **Corrected 2026-11-11 (Jason):** both directions are built. Out — each calendar is an iCal feed (`/calendars/<id>.ics`). In — a calendar may be a **feed calendar**, copied hourly from an outside iCal or Google address, read-only here (`docs/phases/05` §29) |
| **Constituent**                                 | DD2's use would be **public staff data only**, which is already `people` — seeded read-only from CSI (`11`) and rendered by `StaffList`. The module therefore has no distinct role here and is likely not needed at all (2026-08-28). The wider Finalsite feature set it belongs to — families, households, mailing lists, portal accounts — stays out regardless: no student data enters the platform (§6.4, `11` §4), and portal auth is a deferred add-on (§4). If a need surfaces beyond public staff data, that is a FERPA question for counsel before it is a feature question |

### 3.5 Provenance and what the register replaces

The register is derived from DD2's Finalsite element, module, and layout-element inventory,
**not** from its page layouts. Jason's decision of 2026-08-28: the new sites are designed
fresh and Finalsite layouts are not reproduced. This narrows the template census (`10` §2) —
its layout-recording half is dropped; its content inventory survives, since every real page
still needs a home in a fixed page type and a stranded content kind discovered at Phase 9 is
the expensive version of that finding. `01` §8's uniformity assumption becomes partly a
decision rather than a discovery: with a fresh design, all 28 schools can be declared to
share one page-type set, and the census need only surface a school whose content that
declaration would strand.

**Board** is not a module here. It decomposes into collections that already exist: agendas
to `events.agendaBody` (`10` §5), minutes and policies to `documents`, members to `people`.
Note the consequence — board material is PDF-heavy public-records content, so it loads with
`remediationStatus: not-attested` and is likely the largest single contributor to the `07` §5
remediation backlog whose ownership is still an open human decision (`00`).

**Post** and **Post Tools** are `posts` plus `syndication` (§2), already modelled.

## 4. Deferred collections (add-ons — see `01` §4)

Not built in v1, listed so their attachment points are explicit and nothing here forecloses
them:

| Add-on                  | Collections it would add                           | Attachment point in v1                                                                                                                      |
| ----------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Native forms            | `forms`, `submissions` (via `plugin-form-builder`) | Pages embed a form by URL today; a `FormBlock` slots into the existing block library. Retention/redaction policy is the genuinely new work. |
| School page composition | _(none)_                                           | **Adopted 2026-11-04** at level B: `src/access/school-layout.ts`, applied to `layout` by `schoolLayoutGate` (§2, `pages`).                   |
| Athletics module        | `teams`                                            | `events.category = 'athletics'` and `events.team` (nullable relation) already model the join.                                               |
| Portal audiences        | `portalUsers`, audience groups                     | `visibility: staff` on `pages` and `documents`.                                                                                             |
| PDF/UA batch validation | _(none)_                                           | `documents.remediationStatus` already records the field a validator would set.                                                              |

**No speculative schema is created for these.** A nullable relation or an enum value is a
seam; an unused collection is maintenance.

## 5. Globals (per tenant)

- `navigation` — primary/utility/footer menus.
- `settings` ("Site settings") — site name, social links, logos, thumbnails, site description, and the site's two **colors**. (Languages were here until
  2026-11-18; see below.) The colors had their own `theme` global until 2026-12-14 (Jason,
  2026-12-10: "site colors should be inside Site settings"); per-locale typography tokens are in
  the shared stylesheet (`src/styles/tokens/locale.css`, `08` §6), not per tenant.

- The **site task forms** (Jason, 2026-12-11; named 2026-12-16, `docs/site-task-forms.md`) — structured information a school keeps up to date
  itself, through approval: `school-leaders` (administrators), `report-cards` (the State Report Card
  address) and `contact-info` (phone, fax, email, address, office hours — in `settings` until
  2026-12-15) — and `meeting-papers`, a meeting's agenda and minutes, many to a school (its DATE and type are `meetings`, which a school posts without approval; the district's own types are `meeting-types`). Each is the ONE place its information is kept; pages read it. Unlike the two above, a
  school-manager reads and changes their own, and cannot publish it.

**How "per tenant" is expressed.** A Payload global is one document for the whole install, so
these are not Payload globals. Each is a tenant-scoped **collection** registered with
`plugin-multi-tenant` as `isGlobal: true`: the `tenant` field is unique, so the database holds
one row per tenant, and the admin opens that row directly instead of a list. `navigation` and
`settings` are district-only for every operation, reads included (§6.1); the public site reads them through
`src/content/*` with access overridden and an explicit tenant filter.

A site's **colors** (in `settings`) are two, and **any color is accepted for either** (Jason,
2026-11-18); only a value that is not a hex color is refused, at save and again at render. The
**main color** is the brand token — buttons, links, the skip link. What sits ON a brand fill is
derived from it (white or black text, a hover fill, the focus ring), so fills always pass (`07`
§3); as link text the color is the school's choice, and the settings form warns, live, when it is
under 4.5:1. The **second color** is an accent used for decorative rules only; it gains a
contrast pair the day a component puts text on it. Logo and favicon wait
for `media` (Phase 6) and hero style for the hero block; a type scale has no DD2 usage traced
to it and is not planned.

`navigation` is built: three flat menus of label / destination / new-tab. Destinations are a
string checked against an allowlist of four shapes — a site path, an `http(s)` address, `mailto:`
and `tel:` — by the field validator and again by the content mapper. Menus have no nesting; a
section's own pages are reached through `ChildPageNav` (§3.1).

`settings` is built — "Site settings" in the admin, the one place a site's details come from
(Jason, 2026-11-18):

- **Site name** — optional; replaces the tenant's name wherever the site names itself.
- **Contact** (its own record, `contact-info`, since 2026-12-15) — street address, city, state (two-letter code), zip (five digits or ZIP+4), phone,
  fax and email. Rendered in the footer: the address as "street" then "City, ST zip", phone and
  email as links, the fax as text (nothing dials a fax from a page). Each part is checked by its
  field validator and again by the content mapper, as menu destinations are.
- **Social media** — up to six accounts from a closed list of platforms, in the footer.
- **Primary and secondary logo, primary and secondary thumbnail** — images from the site's own
  library, so each one's alt text is the library's (rule 7). The primary logo heads the public
  header (beside the name, silent: the name names the link) and, for the district site, the
  admin's start screens. The primary thumbnail is the site's share image (`og:image`). The
  secondary logo and thumbnail are stored for uses not built yet (a favicon, a card picture).
- **Site description** — used only for a page with no description and no prose of its own.

**Languages are not a site setting** (Jason, 2026-11-18: they "should be handled differently").
Until that lands, **every site is English only**: `enabledLocales` is always `['en']`, so every
other locale prefix 404s and nothing advertises another language — no `hreflang` alternate, no
sitemap entry, no switcher. The locale routing itself is unchanged and ready. Which languages DD2
must offer remains a Title VI decision for counsel (`08` §10), recorded, not resolved here.

*(As built, Phase 7 PR 6 — Jason, 2026-12-09:)* languages are turned on for **every site at once**
on the district's **Languages** screen — the `languages` global (one record; district-only;
locked until a translation engine is connected; changes audited). `enabledLocales` is now English
plus the languages turned on, while an engine is connected; a language turned off redirects to the
English page.

**Expand, not yet contract.** The one-box `contact.address` and the per-site `enabledLocales`
checkboxes are hidden, not removed: a row saved before the split still shows its old address
until any part is filled, and nothing reads the checkboxes. Their columns are dropped once real
migrations exist (`docs/phases/06` §16).

## 6. Access-control model

Deny by default, function-based, tenant-scoped. Enforced in the API layer — the admin UI
merely reflects it.

### 6.1 Roles

| Role              | Scope              | Capabilities                                                                                                                                                                                                                                                |
| ----------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `district-admin`  | All tenants        | Everything: composed pages, blocks, syndication, alerts, theme, navigation, approvals, user/tenant assignment, translation verification.                                                                                                                    |
| `school-manager`  | Assigned tenant(s) | Create and edit fixed-type pages, posts, events; upload media and documents in their tenant. **Cannot publish** — changes are submitted for approval (`04` §5). Cannot touch theme, navigation, syndication, alerts, blocks, or staff data. |
| `contributor`     | Chosen pages and boards of one tenant | _(Jason, 2026-12-18)_ Edit the pages chosen for them and everything under them, and add pages there; write posts on the boards chosen for them; use their site's files and add new ones. **Cannot publish** — through approval, as a school manager. Nothing else on the site: no other posts, no events, menus or settings (`src/access/contributor.ts`). |
| `system-sync`     | None (not tenant-scoped) | Non-human actor for the CSI sync. May **only** create and update `people` and school groups, writing CSI's fields; never a sort name or a sub-group, never a delete, no other collection (`11` §8). |
| _(public)_        | Resolved tenant    | Read published, public-visibility content plus content syndicated to that tenant. Nothing else.                                                                                                                                                             |
| _(staff session)_ | Resolved tenant    | As public, plus `visibility: staff` pages and documents (`01` §4).                                                                                                                                                                                          |

### 6.2 Access rules (pattern)

```ts
// pseudocode — real functions live beside each collection config
const isDistrict = ({ req }) => req.user?.roles?.includes('district-admin')

const inTenant = ({ req, doc, data }) => {
  if (isDistrict({ req })) return true
  const allowed = req.user?.tenants?.map(String) ?? []
  return allowed.includes(String((doc ?? data)?.tenant))
}

export const access = {
  read: ({ req }) => tenantConstraint(req), // query constraint, never a boolean
  create: inTenant,
  update: inTenant,
  delete: isDistrict,
  // publish transition gated separately — school-manager is blocked at the hook level
}
```

- **Reads return a query constraint**, not a boolean, so lists are filtered server-side.
- **Public read** of published, public-visibility content is open (that is the website).
  Drafts, staff-visibility content, and version history are never publicly readable.
- **Publish gate:** the draft → published transition is permitted for `district-admin`
  only. `school-manager` submissions become change requests (`04` §5).
- **Field-level:** CSI fields on `people` and school groups are the sync's alone (read-only to
  everyone else); in `layout`, the district's components are district-only
  and schools compose with the simple ones (`src/access/school-layout.ts`).

### 6.3 Localization access

*(As built, Phase 7: Payload field localization is enabled nowhere — alerts translate through
the pipeline, and flagged documents are checked per language (`08` §7.2, §8.1).)*
Payload field localization is enabled only on `alertTemplates` and on documents flagged
`requiresTranslationReview`. Editing a non-default locale value requires `district-admin`
(or a future dedicated `translator` role). Everything else translates through the pipeline
and has no per-locale stored value (`08` §2, `02` §10).

### 6.4 Tenant-isolation invariants (must always hold — release-blocking)

1. A user without tenant T cannot read T's drafts, staff-visibility content, version
   history, or pending change requests.
2. A user without tenant T cannot create, update, or delete any T-owned document.
3. Syndicated _published_ content is readable cross-tenant **by design**; nothing else is.
4. The public REST/GraphQL surface never returns drafts, staff-visibility content, version
   history, or user records.
5. A `school-manager` cannot transition any document to published by any route — API,
   admin, or bulk operation.

**These are tested adversarially on every build** (`06`). Because isolation is enforced in
the application layer rather than the database (`02` §4.2), this suite is the primary
guarantee, not a secondary check.

## 7. Versioning, audit, workflow

- **Drafts and versions** enabled on `pages`, `posts`, `events`, `documents` — full history
  and one-click rollback. The same mechanism carries pending change requests (`04` §5);
  there is no separate draft concept to maintain.
- **Audit trail:** Payload versions plus an `audit` hook recording actor, tenant,
  timestamp, and action for every publish, approve, reject, delete, and sync run.
- **Workflow:** `school-manager` submits → `district-admin` approves → published and
  revalidated. Direct publish is available to `district-admin` only.

## 8. Migration mapping (see `10` for procedure)

| Finalsite concept                       | Target                                                                                                   |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Composer page (school)                  | `pages` (composed): words as Text sections, plus the simple components                                   |
| Composer page (district, complex)       | `pages`: Text sections plus the district's components                                                    |
| News post                               | `posts`                                                                                                  |
| Calendar event                          | `events`                                                                                                 |
| Meeting agenda (pasted content element) | `events.agendaBody` — **re-normalized through the paste pipeline, not carried over as markup** (`07` §4) |
| Athletics team/schedule                 | `events` with `category: athletics`; third-party schedule embeds preserved                               |
| Constituent/staff directory             | `people` — **seeded from CSI (`11`)**, not migrated from Finalsite                               |
| Form                                    | Microsoft Forms embed (`01` §5)                                                                          |
| File/document                           | `media` + `documents` with remediation attestation                                                       |
| Alert                                   | `alerts` (+ `alertTemplates` for emergency messages)                                                     |
| Staff portal content                    | `pages` / `documents` with `visibility: staff`                                                           |
| Site/section URL                        | `redirects`                                                                                              |
