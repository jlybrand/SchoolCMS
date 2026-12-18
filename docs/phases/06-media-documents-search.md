# Phase 6 — Media, documents and search

How the file library and search work mechanically. Phase 6 opened 2026-11-13 with Jason's
decisions:

- **One Resources library** for images and documents, as Finalsite's, in place of the spec's
  separate `media` and `documents`.
- **Schools upload** to their own school with **no approval**.
- **YouTube only**, so no video uploads.
- **Staff-only visibility waits for Entra.**

| Slice                                  | State         |
| -------------------------------------- | ------------- |
| A1. The library: files, folders, rules | §1 (#101)     |
| A2. The school's "Upload a file" task  | §2 (#102)     |
| B1. Image and Hero blocks              | §3 (#103)     |
| B2. An announcement's image            | §4 (#104)     |
| C1. The Document list block            | §5 (#106)     |
| C2. The not-attested work queue        | §6 (#107)     |
| D1. The search index and query         | §8 (#109)     |
| D2. The search page and header box     | §9 (#110)     |
| E. Exit check and close-out            | §10 (#111)    |
| After the close: replace a file        | §11 (this PR) |

---

## 1. The Resources library (Jason, 2026-11-13)

**`resources`** is a Payload upload collection, tenant-scoped by the multi-tenant plugin. Each
file has a `title` (required), a `description`, tags and a `folder`, plus:

| Kind (`kind`, from the type) | Accepted types                                     | Its rule                                                                                                                                                   |
| ---------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image`                      | JPEG, PNG, GIF, WebP                               | `alt`, unless `isDecorative`: "Describe the image for people who can't see it, or mark it decorative." (CLAUDE.md rule 7)                                  |
| `document`                   | PDF, Word, Excel, PowerPoint (old and new formats) | `remediationStatus` (attested / not-attested; no "not needed" since 2026-11-16): "Say whether this document has been checked for accessibility." (`07` §5) |

- **Anything else is refused.** Payload's `mimeTypes` allowlist (`ACCEPTED_MIME_TYPES`) stops it
  before anything is stored. There is no video (YouTube only) and no SVG, which can carry
  script. Payload also checks the content itself: a PDF must have its header, an xref table and
  `%%EOF`.
- **Rule 7 on every route.** `resourceProblems` (`src/lib/resources.ts`) is asked by the `alt`
  and `remediationStatus` fields' own validation _and_ by the collection's `beforeValidate`
  hook. The hook runs even with access overridden, and on a later edit that clears the alt
  text.
- **Fields by kind.** Alt and Decorative show for images, the attestation for documents, and
  all of them on a new file until its type is known.
- **On save** (`beforeChange`):
  - `kind` is set from the type, and `tagsText` becomes `tags` (`parseTags`: split on commas,
    trimmed, no empties, no repeats in any case).
  - The folder must belong to the same school.
  - Marking a document **attested** records `attestedBy` and `attestedAt`; any other answer
    clears them.
- **Sizes:** `thumbnail` 400, `card` 800 and `hero` 1600 wide, as WebP, with a focal point.
  Resizing needs `sharp` passed into Payload's config, which this PR adds; nothing used image
  sizes before.
- **Storage:** files go on local disk under `media/` (gitignored). When `R2_BUCKET` and
  `R2_ACCOUNT_ID` are set, `@payloadcms/storage-s3` stores them on Cloudflare R2 (S3-compatible)
  instead.

**`resource-folders`** holds a school's folders: `name`, and `parent` for folders inside folders,
nesting as deep as needed. A folder sits only inside its own school's folders, and never inside
itself or anything inside it (`folderMovesUnder`). `label` stores the folder's path, e.g. "Forms ›
Enrollment › 2026", and both lists sort by it. Payload's built-in upload folders were not used:
they are not tenant-scoped, and isolation here is a guarantee, not a convenience.

**Access** (`src/access/resources.ts`, shared by both collections):

| Who            | Read                                                                | Upload                           | Change / remove           |
| -------------- | ------------------------------------------------------------------- | -------------------------------- | ------------------------- |
| Public         | every file (`{ tenant: { exists: true } }`) — they're the website's | —                                | —                         |
| School manager | own school(s) — `{ tenant: { in: […] } }`                           | into own school, **no approval** | own school's (constraint) |
| District       | all                                                                 | any site                         | any                       |
| Sync           | none                                                                | none                             | none                      |

A school manager can't move their own file to another school, or put it, or a folder, in another
school's folder. The isolation suite proves both.

**Elsewhere:**

- **Activity log:** `forResource` (`src/lib/audit.ts`) records an upload or a change as a publish
  and a removal as a delete, for the file's school, named by its title or else its filename.
  The dashboard calls it a "file".
- **Deleting a site** is refused while its library has files ("still has 1 file"). Its empty
  folders are removed with it (`tenant-delete.ts`).
- **The test seed** clears files, then folders.
- **The district** uploads through Payload's own upload screen. The multi-tenant plugin asks
  whose file it is ("Assigned Tenant"). The school's own upload task is A2: Payload's screen
  refuses school managers, whose upload access needs a site.
- **"Upload a file", never "create"** (Jason, 2026-11-13). Payload's wording is the same for
  every collection, so for files only:
  - its "Create New" button, the empty list's "Create new File" and "Creating new File" are
    hidden (`admin-overrides.css`, scoped by `collection-list--resources` /
    `collection-edit--resources`);
  - DD2's **"Upload a file"** button (`UploadFileButton`, the list's `beforeListTable`) and an
    **"Uploading a file"** heading (`UploadingHeading`, `beforeDocumentControls`) take their place;
  - the breadcrumb's last step reads "Upload a file" (generated content, found with `:has()`).

**Admin accessibility** (`docs/phases/04` §18 approach):

- A11yPatch names the file's icon-only buttons: "Copy the file's address" (its only words are
  a hidden tooltip) and "Remove the file".
- `admin-overrides.css` darkens the upload dropzone's "Drag and drop a file" and "Or" to the
  help-text token.

### Files

| File                                                                      | Does                                                                                                      |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `src/lib/resources.ts`                                                    | pure: `ACCEPTED_MIME_TYPES`, `kindOf`, `resourceProblems`, `parseTags`, `folderMovesUnder`, `folderLabel` |
| `src/access/resources.ts`                                                 | `resourcesReadAccess`, `resourcesCreateAccess`, `resourcesWriteAccess`, `PUBLIC_RESOURCE_CONSTRAINT`      |
| `src/collections/Resources.ts`                                            | the upload collection, its fields and hooks                                                               |
| `src/collections/ResourceFolders.ts`                                      | folders, the same-school and not-inside-itself checks, `label`                                            |
| `src/payload.config.ts`                                                   | both registered and tenant-scoped; `sharp`; R2 when configured                                            |
| `src/collections/hooks/tenant-delete.ts`                                  | files are content; folders are setup                                                                      |
| `src/lib/audit.ts`, `src/lib/dashboard.ts`                                | `forResource`; "file"                                                                                     |
| `src/admin/A11yPatch/repairs.ts`, `src/app/(payload)/admin-overrides.css` | the upload controls' names and contrast                                                                   |
| `tests/helpers/files.ts`                                                  | real tiny files for tests: `tinyPdf`, `tinyPng`                                                           |

### Tests

- `tests/unit/lib/resources.test.ts`: kinds, the allowlist (no video, no SVG), the alt and
  attestation rules, tags, folder cycles and labels
- `tests/unit/access/resources.test.ts`: the access table, role by role
- `tests/unit/lib/audit.test.ts`: a file's upload, change and removal in the log
- `tests/unit/admin/a11y-patch.test.ts`: the upload buttons named
- `tests/integration/resources.test.ts`:
  - no alt is refused even with access overridden, and clearing it later too
  - alt or decorative is kept, and the sizes are made
  - the attestation is required, and who and when are recorded
  - video and SVG are refused
  - a school uploads to its own school only, and reads, changes and removes only its own
  - the public reads all
  - folders nest with labels, never inside themselves or in another school's
  - tags are tidied; the log records each change
- `tests/integration/tenant-isolation.test.ts` "the file library": invariants 1 and 2, the
  move to another school, and another school's folders
- `tests/integration/tenant-delete.test.ts`: a site with a file is refused; its folders go with
  it
- `tests/e2e/resources.spec.ts`: the list and new-file screen say "Upload a file", never
  "create"; the district uploads through the admin, is refused without alt text, then succeeds
  once it's described
- `tests/e2e/admin-planes-axe.spec.ts`: the files list, an image's form, a new upload and the
  folders list, in both themes

---

## 2. "Upload a file" on the school plane (Jason, 2026-11-13)

A school manager's upload to their own library, with **no approval**. Payload's own upload
screen refuses school managers: its access check runs before a school is known
(`resourcesCreateAccess` needs the target site). So the school plane has its own task, like
"Add an event".

- **Where it starts:**
  - the start screen's fifth task, **Upload a file** ("Add an image or a document to your
    school's library.", `SCHOOL_TASKS`);
  - the Files list's **Upload a file** button, which sends a school manager to `/admin/upload-file`
    and the district to Payload's screen (`UploadFileButton`, by `sendsForApproval`);
  - `listTaskFor('resources')`.

  The district visiting `/admin/upload-file` is redirected to Payload's screen.

- **The form** (`UploadFileForm`) asks:
  - the school, only when the manager has several;
  - the file, through a native picker limited to the library's types;
  - a title, which starts from the file's name (`titleFromFilename`) and can be changed;
  - then **only what the file's kind needs**, read from its type in the browser:
    - an image: "Describe the image", or "This image is decorative", which disables the box;
    - a document: "Has this document been checked for accessibility?" with two answers;
  - a folder, a native `<select>` of the chosen school's folders, shown only if it has any;
  - a description and tags.
- **Checked before sending** by `checkUpload` (`upload-file.ts`), in the library's own words
  (`resourceProblems`):
  - a file, at most **25 MB** (`MAX_UPLOAD_BYTES`; Payload's `upload.limits.fileSize` refuses
    bigger too);
  - a title and a school;
  - the folder must be the school's;
  - the kind's own question answered.

  Each error sits beside its field, linked by `aria-describedby`, and focus moves to the first.

- **Sent** as `POST /api/resources` multipart: the file, plus `_payload` holding `checkUpload`'s
  data. A server refusal goes back to its fields (`explainUploadError` reads Payload's
  `errors[].data.errors`); anything else is one plain sentence.
- **On success:** "Uploaded "…" to your school's library. You can upload another." (`role=status`,
  focused), and the form clears.

### Files

| File                                       | Does                                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| `src/admin/SchoolPlane/upload-file.ts`     | pure: `checkUpload`, `titleFromFilename`, `explainUploadError`, `MAX_UPLOAD_BYTES`, `FolderOption` |
| `src/admin/SchoolPlane/UploadFileView.tsx` | `/admin/upload-file` (school plane; the district is redirected)                                    |
| `src/admin/SchoolPlane/UploadFileForm.tsx` | the form                                                                                           |
| `src/admin/SchoolPlane/school-data.ts`     | `listMyFolders(req)`, read as the user                                                             |
| `src/admin/SchoolPlane/school-plane.ts`    | the task; `listTaskFor('resources')`                                                               |
| `src/admin/Resources/UploadFileButton.tsx` | by role: the school's task or Payload's screen                                                     |
| `src/payload.config.ts`                    | the `uploadFile` view; `upload.limits.fileSize`                                                    |

### Tests

- `tests/unit/admin/upload-file.test.ts`:
  - an image with alt, a decorative image, a document with everything;
  - each missing answer in the library's words;
  - video and over-size refused;
  - several schools; another school's folder; no school;
  - the starting title; server errors placed beside their fields
- `tests/unit/admin/school-plane.test.ts`: the fifth task; `listTaskFor('resources')`
- `tests/e2e/school-upload.spec.ts`:
  - from the start screen: an empty send shows what's missing, with focus on the file;
  - an image starts its title from its name, asks for alt text and uploads to School A, with
    axe in both themes at each step;
  - a document asks the accessibility question and uploads;
  - the Files list's button leads to the school's task

## 3. The Image and Hero blocks (Jason, 2026-11-13)

Two blocks that show a file from **this site's library**. The alt text is the library's, never
re-entered on a page, so rule 7 holds at upload. A decorative image gets empty alt text.

| Block   | Fields                                                                                                                  | Who                                                         |
| ------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `image` | `image` (required), `caption`                                                                                           | **In the school palette** (`SCHOOL_BLOCKS`), and in Columns |
| `hero`  | `image` (required); optional `heading`, `subheading`, and a button (`linkFields` with "Nothing", `linkLabel`, `newTab`) | **District only**                                           |

- **The picker** (`libraryImageField`, `src/collections/fields/library-image.ts`) is Payload's upload field on `resources`. It is filtered to
  images **of the page's own site**, and Payload checks the same filter on save. With
  `allowCreate: false` it can't make files: they are uploaded in the library ("Upload a file").
- **Settings → data → render.**
  1. **Settings:** `toImage` / `toHero` keep the file's ID; a block without one is dropped. A hero's
     button needs both its address and its words, or there is none.
  2. **Data:** the resolve pass calls `getImageAsset(id)` (`src/content/resources.ts`, read as
     the platform) → `toImageAsset`:
     - `src` is the largest size (`hero`, 1600);
     - `srcSet` lists every size with its width, the original last;
     - `alt` is the library's, or empty if decorative.

     A missing file, or one that isn't an image, drops the block.

  3. **Render:**
     - `LibraryImage` (named so the alt lint doesn't take it for an `<img>`) is a `<figure>`
       with a lazy `<img>` (width and height set, `sizes` for the text column) and a
       `<figcaption>`.
     - `Hero` breaks out to the wide measure, at least `--space-xl` from the screen's edges (the
       staff list's breakout), with a priority-loaded image.
- **The hero's words** (Jason: "images will not always have a heading") sit on a
  `--color-surface-raised` band **under** the image, or **beside** it from 60rem. So they meet
  contrast whatever the photo, and the button is `Link`'s button. With no words, the hero is the
  image alone. The heading takes the block's level.
- **Files load on every site's own hostname:** `/api` is outside the edge rewrite (`proxy.ts`).
- **The approval diff** names them: "Image" with its caption, and "Hero" with its heading. It also
  now names "Calendar" and "Staff list", which were shown as "Section".
- **Admin accessibility:**
  - A11yPatch names the chosen file's icon-only buttons: "Edit the file's details" and "Take
    the file out of this section". Remove only clears the field; the file stays in the library.
  - `admin-overrides.css` darkens its size/type line.

### Files

| File                                                     | Does                                                                               |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `src/collections/blocks/index.ts`                        | `imageBlock`, `heroBlock`, using the shared `libraryImageField` picker             |
| `src/access/school-layout.ts`                            | `image` in `SCHOOL_BLOCKS`                                                         |
| `src/content/types.ts`                                   | `ImageAsset`, `ImageBlock`, `ResolvedImageBlock`, `HeroBlock`, `ResolvedHeroBlock` |
| `src/content/blocks.ts`                                  | `toImage`, `toHero`                                                                |
| `src/content/image-asset.ts`, `src/content/resources.ts` | pure `toImageAsset`; `getImageAsset`                                               |
| `src/content/resolve-blocks.ts`                          | the `image` and `hero` cases                                                       |
| `src/blocks/LibraryImage/`, `src/blocks/Hero/`           | components, CSS, stories                                                           |
| `src/admin/Approvals/page-diff.ts`                       | the four section names                                                             |

### Tests

- `tests/unit/blocks.test.ts`: both mappers (no image dropped; optional words; the button rule)
- `tests/unit/content/image-asset.test.ts`: `src`, `srcSet`, alt, decorative, no sizes, not an
  image
- `tests/unit/access/school-layout.test.ts`: Image in the palette, Hero not
- `tests/unit/admin/layout-diff.test.ts`, `a11y-patch.test.ts`: the names; the picker's buttons
- `tests/integration/image-blocks.test.ts`:
  - resolved sizes and alt; decorative gives empty alt; a hero resolves the same way
  - a missing file or a document drops the block
  - another school's image is refused on save
  - a school may add an Image but not a Hero
- `tests/e2e/image-blocks.spec.ts`: a public page with a hero with words, a captioned image and
  an image-only hero — alt text, the heading level, the button — with axe in both themes
- `tests/e2e/admin-planes-axe.spec.ts`: a page holding a hero and an image, in both themes
- Storybook `Blocks/Image`, `Blocks/Hero`: the component axe gate, LTR and RTL

## 4. An announcement's image (Jason, 2026-11-13)

An announcement may have one image from **its own site's library**. It shows at the top of the
announcement and as the thumbnail in news lists. The alt text is the library's, as in §3.

- **The field:** `heroImage` on `posts`, labelled "Image" and not required. It is the §3 picker
  (`libraryImageField`) under another name: this site's images only, checked on save, with no
  uploading from the picker. Schools choose it too, and it goes through approval with the rest of
  the post.
- **Data:**
  1. `listPosts` and `getPostBySlug` collect the posts' `heroImage` ids and read them in **one**
     query: `getImageAssets(ids)` (`src/content/resources.ts`, as the platform) →
     `toImageAsset` → id → `ImageAsset`. A shared post's image is from its home site's library;
     files are public.
  2. `toPost(row, paths, images)` stays pure: `Post.image` is the image the map holds for that
     id. No image chosen, a file that is gone or one that isn't an image is `null`.
- **Render:**
  - **The announcement's page** (`/news/{slug}`): `LibraryImage`, under the headline and date
    and above the body, with the library's alt text. `priority` loads it eagerly with
    `fetchPriority="high"`, because it is at the top of the page.
  - **News lists** (the `/news` page and the News feed block): `toNewsItems` makes `thumbnail`,
    the image with **empty alt text**, because the headline beside it says what it is.
    `NewsList` puts it at the inline start, 6rem wide on a phone and 8rem from 40rem, cropped to
    4:3. An announcement without an image keeps the plain layout.
- **Auto-approval:** `heroImage` is on `posts`' never list (`src/access/auto-approval.ts`, since
  Phase 4), so under a `posts.routine` grant a submission that sets or changes the image queues
  in full (`04` §4.3).
- **The approval diff:** an "Image" row, named by the file's library title. The queue reads the
  titles with the boards and tags (`withPostNames`).

### Files

| File                                                           | Does                                             |
| -------------------------------------------------------------- | ------------------------------------------------ |
| `src/collections/fields/library-image.ts`                      | `libraryImageField`, shared with §3's blocks     |
| `src/collections/Posts.ts`                                     | the `heroImage` field                            |
| `src/content/types.ts`, `src/content/post-mapper.ts`           | `Post.image`; `toPost`'s `images` map            |
| `src/content/resources.ts`, `src/content/posts.ts`             | `getImageAssets`; `imagesFor` in both reads      |
| `src/lib/post-url.ts`                                          | `NewsItem.thumbnail`, alt emptied                |
| `src/components/NewsList/`                                     | the thumbnail layout; the `WithThumbnails` story |
| `src/blocks/LibraryImage/LibraryImage.tsx`                     | the `priority` prop                              |
| `src/app/(frontend)/sites/[hostname]/[locale]/news/[...slug]/` | the image on the announcement's page             |
| `src/admin/Approvals/page-diff.ts`, `queue-data.ts`            | the "Image" row; resource titles                 |

### Tests

- `tests/unit/post-mapper.test.ts`: the image by bare id or populated row; none, gone, or not
  an image is null
- `tests/unit/lib/post-url.test.ts`: the thumbnail has empty alt; no image means no thumbnail
- `tests/unit/admin/page-diff.test.ts`: the image named by its title; the same file is no change
- `tests/unit/components/blocks.test.tsx`: a feed's thumbnail has empty alt beside its headline;
  no image means no `<img>`
- `tests/integration/post-image.test.ts`:
  - the post page and the list receive sizes and alt
  - none chosen, or a deleted file, means no image, and the post still shows
  - another school's image, or a document, is refused on save
  - a school manager may choose their own school's image
- `tests/integration/auto-approval.test.ts`: under `posts.routine`, a new announcement with an
  image and an image added to a live one both wait in the queue. `heroImage` was already on the
  never list (`04` §4.3); these cases prove it with a real field.
- `tests/e2e/post-image.spec.ts`: the image under the headline (eager), the list's thumbnail
  with `alt=""`, and axe on both pages in both themes
- `tests/e2e/admin-planes-axe.spec.ts`: the district's post form with an image chosen
- Storybook `Components/NewsList` → `WithThumbnails`: the component axe gate, LTR and RTL

## 5. The Document list block (Jason, 2026-11-16)

A block that lists **every document in one folder** of this site's library, A–Z by title. It
follows the folder: add or remove a file there and the list changes, with no page edit.

| Block          | Fields                                    | Who                                                         |
| -------------- | ----------------------------------------- | ----------------------------------------------------------- |
| `documentList` | `heading` (optional), `folder` (required) | **In the school palette** (`SCHOOL_BLOCKS`), and in Columns |

- **The folder picker** is a relationship to `resource-folders`, filtered to **this site's**
  folders. Payload checks the same filter on save, and `allowCreate: false` means folders are
  made in the library, not here.
- **Only that folder:** its subfolders are not included, and neither are the images in it.
- **Settings → data → render.**
  1. **Settings:** `toDocumentList` keeps the folder's id; a block without one is dropped.
  2. **Data:** the resolve pass calls `listFolderDocuments(tenantId, folderId)`
     (`src/content/resources.ts`, as the platform). It asks for this site's documents in that
     folder, so a stored id pointing at another site's folder lists nothing (`03` §6.4). Each
     file goes through `toDocumentItem` (`src/content/document-item.ts`, pure):
     - `fileType` is what a visitor calls it ("PDF", "Word", "Excel", "PowerPoint", else
       "File"), and `fileSize` is "240 KB" or "3.5 MB";
     - `unchecked` is true for `not-attested`;
     - anything that isn't a document, or has no address or title, is left out.

     The block gets `contactName`, the site's name. An empty folder, or one that is gone, drops
     the block, and `BlockList` filters an empty one too, as it does an empty feed.

  3. **Render** (`src/blocks/DocumentList/`): a list, under a named region when there's a
     heading at the block's level. Each item:
     - a link whose text is the title then the type and size, "Allergy plan (PDF, 240 KB)", so
       the link says what it opens (WCAG 2.4.4);
     - the description, if any;
     - for an **unchecked** document only (Jason): "This document may not be fully accessible.
       Contact {site name} for an accessible copy." A checked document gets no note.
       The platform records the status; it does not remediate (`07` §5).
- **The approval diff** names it "Document list", with its heading.

### Files

| File                                                        | Does                                                             |
| ----------------------------------------------------------- | ---------------------------------------------------------------- |
| `src/collections/blocks/index.ts`                           | `documentListBlock`, in the library and in Columns               |
| `src/access/school-layout.ts`                               | `documentList` in `SCHOOL_BLOCKS`                                |
| `src/content/types.ts`                                      | `DocumentListBlock`, `DocumentItem`, `ResolvedDocumentListBlock` |
| `src/content/blocks.ts`                                     | `toDocumentList`                                                 |
| `src/content/document-item.ts`                              | pure `toDocumentItem`, `fileTypeLabel`, `fileSizeLabel`          |
| `src/content/resources.ts`, `src/content/resolve-blocks.ts` | `listFolderDocuments`; the `documentList` case                   |
| `src/blocks/DocumentList/`, `src/blocks/BlockList.tsx`      | the component, CSS, stories; the case and the empty filter       |
| `src/admin/Approvals/page-diff.ts`                          | the section name                                                 |

### Tests

- `tests/unit/content/document-item.test.ts`: the row; the note only for not-attested; images,
  no address and no title left out; type and size labels
- `tests/unit/blocks.test.ts`: the mapper (no folder dropped) and the complete-row guard
- `tests/unit/access/school-layout.test.ts`, `tests/unit/admin/layout-diff.test.ts`: in the
  palette; named in the diff
- `tests/unit/components/blocks.test.tsx`: the region, the link text, the note on the unchecked
  one only, no heading, and empty renders nothing
- `tests/integration/document-list.test.ts`:
  - A–Z with type, the unchecked flag and the site's name
  - only that folder: no neighbours, no folder-less files, no images
  - an empty or missing folder drops the block
  - another site's folder lists nothing, even by stored id
  - another school's folder is refused on save
  - a school manager may add one
- `tests/e2e/document-list.spec.ts`: a public page with A–Z links naming type and size, the note
  on the unchecked document only, and axe in both themes
- `tests/e2e/admin-planes-axe.spec.ts`: the page form with a hero, an image and a document list,
  in both themes
- Storybook `Blocks/DocumentList`: the component axe gate, LTR and RTL

## 6. The not-checked work queue (Jason, 2026-11-16)

A **district-only** panel on the district dashboard, "Documents to check": every document whose
`remediationStatus` is `not-attested`, oldest first (`07` §5; `04` §3.1 item 5). It sits under
"Needs freshening". The platform records the status; it does not remediate.

- **Read** (`findUncheckedDocuments`, `src/admin/Dashboard/dashboard-data.ts`): `resources` where
  `kind` is `document` and `remediationStatus` is `not-attested`, sorted by `createdAt`, at most
  `UNCHECKED_SHOWN` (10), with `totalDocs`. It runs **as the user**, like every dashboard read,
  so a school manager would get their own school's or nothing. The dashboard renders only for
  the district anyway.
- **Shape** (`uncheckedDocuments`, `src/lib/dashboard.ts`, pure):
  - the lead: "2 documents haven't been checked for accessibility. Oldest first.", or "…The
    oldest 10 are shown." when there are more;
  - each row: the site, the document's title as a link to its file
    (`/admin/collections/resources/{id}`), and the day it was uploaded. Marking it checked there
    takes it off the list;
  - more than 10: a "See all N" link to the Files list, filtered by
    `where[remediationStatus][equals]=not-attested`;
  - none: "Every document has been checked for accessibility."
- **Render:** Payload's `Table`, as in "Needs freshening".

### Files

| File                                        | Does                                                           |
| ------------------------------------------- | -------------------------------------------------------------- |
| `src/admin/Dashboard/dashboard-data.ts`     | `findUncheckedDocuments`                                       |
| `src/lib/dashboard.ts`                      | `uncheckedDocuments`, `UNCHECKED_SHOWN`, `UNCHECKED_LIST_HREF` |
| `src/admin/Dashboard/DistrictDashboard.tsx` | the "Documents to check" panel                                 |

### Tests

- `tests/unit/lib/dashboard.test.ts`: none waiting; the count and oldest first with site, link
  and day; one is one; more than 10 gives the "See all" link; no title or an unknown site in
  words
- `tests/integration/dashboard.test.ts`: not-attested documents only (not checked, not "not
  needed", not images), the total, leaving the queue once checked, and a school manager never
  reads another school's
- `tests/e2e/district-dashboard.spec.ts`: the panel order, and an unchecked document listed
  with a link to its file (or the "See all" link), with axe in both themes

## 7. Two answers, not three (Jason, 2026-11-16)

A document's accessibility question has **two** answers: "Yes — checked and fixed" (`attested`)
or "No — not checked yet" (`not-attested`). The third, "Not needed — it's a form to print, or
similar" (`not-applicable`), is gone from the Files form, the school's "Upload a file" form and
`REMEDIATION_STATUSES` (`src/lib/resources.ts`). So `resourceProblems` refuses it on every route,
as it refuses no answer. A form to print is now listed for checking, with the public note, until
someone checks it.

- **Existing rows:** the enum loses a value, and Postgres will not convert a column that still
  holds it. Before the schema change reaches a database with data, map every `not-applicable` to
  `not-attested` (the conservative choice: the note shows and the document joins the queue).
  `dd2_dev` had none, and there is no production yet.
- **Tests:** `tests/unit/lib/resources.test.ts` and `tests/integration/resources.test.ts` refuse
  `not-applicable`. Fixtures that used it as a stand-in now use `attested`.
  `tests/e2e/school-upload.spec.ts` answers "No — not checked yet".

## 8. The search index and query (Jason, 2026-11-16)

Site search runs on Postgres full-text search (ADR-14) over an index of every public, published
page, announcement, event and document. This slice (D1) is the index and the query; D2 adds the
`/search` page and the header box.

**What is searched** (Jason): pages, with all their words; announcements; events; documents by
title and description (not the words inside the file). A school searches **its own site**, and can
re-run across **every DD2 site**. An announcement shared to a school is found there, labelled with
its home site and linking home.

### The index: `@payloadcms/plugin-search`

`src/collections/search-index.ts` configures the plugin for `pages`, `posts`, `events` and
`resources`. It keeps one `search` row per published document: written on publish, removed on
unpublish or delete (`syncDrafts: false`, `deleteDrafts: true`). CLAUDE.md lists it among the
adopted plugins.

- **Each row** gets `toSearchEntry(collection, doc)` (`src/content/search-entry.ts`, pure), set
  through `beforeSync`:

  | Field                    | Holds                                                                                                                                                                                                                                              |
  | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `title`, `text`          | the words: a page's sections, Columns included (Text, Button, Cards, Accordion, Image caption, Hero words, data sections' headings); a post's summary and body; an event's location and notes; a document's description. At most 50,000 characters |
  | `tenant`, `kind`         | the site; `page`, `post`, `event` or `document`                                                                                                                                                                                                    |
  | `excluded`               | true for a staff-only page or post, a page with "Hide from site search", an image, or anything with no site or title                                                                                                                               |
  | `reachAll`, `reachSites` | an announcement's sharing: district-wide, or the chosen sites                                                                                                                                                                                      |
  | `lastDate`               | an event's last day: `repeatUntil`, else `end`, else `start`                                                                                                                                                                                       |
  | `href`                   | a document's file                                                                                                                                                                                                                                  |

- **`excluded`, not `skipSync`.** The plugin's `skipSync` returns before touching an existing
  row, so a live post switched to staff-only would stay findable. The row is rewritten, marked.
- **Closed to every route.** The collection's access is `false` for read, create, update and
  delete, and its admin is hidden. The plugin writes as the platform; `searchSite` reads with
  access overridden and scopes itself. So the plugin's own reindex endpoint also refuses everyone.
- **Not registered with the tenant plugin.** A site can't be deleted while it has content, and
  deleting content removes its rows.
- **A row must always be valid.** The plugin catches and logs its own errors, but a failed
  statement inside the save's transaction still aborts the save. `tenant` is passed as a number
  for this reason: the relationship refused the string id.
- **Auto-approved announcements** are indexed: the publish inside the send runs the sync first.

### The backfill: `pnpm search:reindex`

`reindexSearch(payload)` clears the index and writes a row for every published page, post and
event and every library file, with the same `entryFields` as `beforeSync`. It writes directly
rather than re-saving documents, which would fire the audit log, revalidation and review state.
It is safe to re-run. **Run it once** on `dd2_dev`, and on production at the deploy that brings
search. The seed needs no backfill: it publishes through Payload, so the hooks index as it goes.

### The query: `searchSite(ctx, { query, scope, page })`

`src/content/search.ts`, on the Payload side of the boundary, returns `SearchResults` (hand-written
types in `src/content/types.ts`).

1. `normalizeQuery` (`src/lib/search.ts`, pure): trimmed, one space between words, control
   characters removed, at most 200 characters. Nothing left means no query is run.
2. **One parameterized statement** through Payload's own Drizzle connection (`sql` from
   `@payloadcms/db-postgres/drizzle`). The visitor's words are a bound value.
   - matches `websearch_to_tsquery('english', q)` against the title (weight A) and text (weight B);
   - **scope in the WHERE clause:** not `excluded`; events no older than a year; and either "every
     site", or this site's own rows, or posts shared district-wide or to this site by name;
   - ranked by `ts_rank_cd`, then title; 10 a page with the total; a `ts_headline` snippet whose
     matches are marked with control characters.
3. **Shaping:**
   - a **page** links to its path, read from the site's published path index at query time, so
     a moved parent never leaves a stale link;
   - a **post** uses `postHref`, so it links home when shared;
   - a **document** links to its file, with its type and size;
   - an **event** shows its next time (or its last), and its location, and links to the first
     published page of its site whose Calendar section shows its calendar (found in
     `pages_rels`, Columns included), or to nothing;
   - another site's result is labelled with that site's name, and its link is that site's
     address (`publicUrlFor`);
   - `splitSnippet` turns the snippet into parts, so a match is rendered in `<mark>` as text,
     never as HTML.

**No index on the vectors yet.** Push mode can't create an expression index, and 28 sites' content
is small. Add a GIN index on the weighted vector in Phase 8 hardening, when migrations start.

### Files

| File                              | Does                                           |
| --------------------------------- | ---------------------------------------------- |
| `src/collections/search-index.ts` | the plugin's config; `reindexSearch`           |
| `src/content/search-entry.ts`     | pure `toSearchEntry`                           |
| `src/content/search.ts`           | `searchSite`                                   |
| `src/lib/search.ts`               | pure `normalizeQuery`, `splitSnippet`          |
| `scripts/reindex-search.ts`       | `pnpm search:reindex`                          |
| `src/content/types.ts`            | `SearchResult`, `SearchResults`, `SearchScope` |

### Tests

- `tests/unit/content/search-entry.test.ts`: every block's words, Columns, lists; staff-only and
  hidden excluded; sharing; an event's last day; documents only; the cap
- `tests/unit/lib/search.test.ts`: the query's cleaning and cap; snippet parts, markup kept as text
- `tests/integration/search.test.ts`:
  - **the index:** published in, draft out; unpublish and delete remove; staff marks excluded; a
    document with its file; an image excluded
  - **the query:**
    - found by its words and linked;
    - **this site never returns another site's content**, while every site does, labelled;
    - drafts, staff-only, hidden pages and images are never found;
    - a title ranks above the words;
    - a shared post is found where it's shared and nowhere else;
    - an auto-approved post is found;
    - an event's details, with a link once a page shows its calendar;
    - a year-old event is left out;
    - an empty query searches nothing; ten to a page;
    - typed search syntax and SQL never error
  - **the backfill:** rebuilds from published content; running it twice gives the same result
- `tests/integration/tenant-isolation.test.ts`: nobody reads the index through Payload's access
  (a visitor, a manager, the district), and a manager can't write or change a row

## 9. The search page and the header box (Jason, 2026-11-16)

**The header box.** `SiteHeader` puts a `SearchForm` in its tools column, after the languages
(name → quick links → languages → search → main menu, in both the DOM and visual order):

- a plain GET form to `localizedPath('/search', locale)`, so it works with no JavaScript;
- a `search` landmark named "Site search";
- a read-only label "Search this site" beside a visible "Search" button whose name matches it
  (2.5.3);
- `type="search"`, `name="q"`, at most 200 characters.

**The page:** `/search` (`src/app/(frontend)/sites/[hostname]/[locale]/search/page.tsx`), rendered per
request because it reads the query, and `noindex, follow`. `search` is a reserved top-level slug
(`src/lib/slug.ts`).

- **The request:** `parseSearchParams` (`src/lib/search.ts`, pure) reads `q`, `scope` and `page`
  (at most 100). Anything unreadable falls back to the default. The default scope is the
  site's own: a school searches **itself**, the district site **everything**.
  `searchHref` builds the addresses, naming the scope only when it isn't the default and the page
  only after the first.
- **The layout:**
  - `h1` "Search";
  - the page's own `SearchForm`: a visible label ("Search {site}" or "Search all DD2 sites"), a
    landmark named "Search again", the words kept, and a hidden `scope` when it isn't the
    default;
  - with no words: a hint, "Type a word or two…";
  - otherwise "N results for “q” on {site}" (or "across all DD2 sites"), with a link to the
    other scope that keeps the words: "Search all DD2 sites" or "Search only {site}";
  - the results;
  - Previous/Next pagination in a `nav` named "Search result pages", with "Page n of m".
- **`SearchResults`** (`src/components/SearchResults/`): an `<ol>` numbered from the page's
  first result (`start`), so 11 follows 10. Each result has:
  - a line saying what it is, in words: Page, Announcement, Event or Document, a document's
    type and size, and another site's name;
  - its title as an `h2`, linking to it. An event without a calendar page has no link;
  - an event's time and place;
  - the snippet, with matches in `<mark>` as text, never HTML.
- **Site names** are what the site's own pages call it: its settings' `siteTitle`, else the
  tenant's name. `searchSite` reads them with the results.
- **The highlight** is a token, `--color-highlight` (#fff2a8), with `--color-text` on it as a
  checked pair (`REQUIRED_CONTRAST_PAIRS`, about 16:1).

### Files

| File                                                   | Does                                             |
| ------------------------------------------------------ | ------------------------------------------------ |
| `src/components/SearchForm/`                           | the box: component, CSS, stories                 |
| `src/components/SearchResults/`                        | the list: component, CSS, stories                |
| `src/components/SiteHeader/SiteHeader.tsx`             | the box in every header                          |
| `src/app/(frontend)/sites/[hostname]/[locale]/search/` | the page and its CSS                             |
| `src/lib/search.ts`                                    | `SEARCH_PATH`, `parseSearchParams`, `searchHref` |
| `src/lib/slug.ts`                                      | `search` reserved at the top                     |
| `src/content/search.ts`                                | site names from settings                         |
| `src/styles/tokens.css`, `src/lib/contrast.ts`         | `--color-highlight` and its pair                 |

### Tests

- `tests/unit/lib/search.test.ts`: addresses (scope and page named only when needed, the locale
  prefix) and reading them back (defaults, junk, the page cap)
- `tests/unit/slug.test.ts`: `search` reserved
- `tests/unit/components/search.test.tsx`: the form keeps the words and scope; the results'
  numbering, linked headings, marks as text, kind/file/site in words, and an event without a link
- `tests/unit/components/site-chrome.test.tsx`: the header's named search landmark, sending to
  `/search` or `/es/search`
- `tests/e2e/site-search.spec.ts`:
  - from the header box to the results, this site only (its page and document, not School
    A's), then every site (labelled), with axe in both themes;
  - nothing found offers every site, and no words shows the hint, with both landmarks named apart;
  - the results page in Arabic (RTL), with axe
- Storybook `Components/SearchForm` and `Components/SearchResults`: the component axe gate, LTR and RTL

## 10. Phase 6 exit check and close-out (2026-11-16)

### Files

| File                             | Holds                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/e2e/phase-6-exit.spec.ts` | (1) The REST API, over real HTTP, refuses an image with no alt, or blank alt, from the district **and** from a school; alt or "decorative" passes. (2) One search journey: a school publishes; its own site's search finds it; another school's doesn't; every-site search does, labelled with its site; axe on each results page. Timed as `publish-to-findable` |

Measured locally: **publish-to-findable 328–355 ms** over three runs. That's the time from
publish to the page appearing in its site's results.

### Exit criterion (`05`)

| Clause                                                                                             | Where it is proven                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **An image cannot be uploaded without alt or a decorative flag**                                   | **The rule, every route:** `resources.test.ts`. It is refused even with access overridden, and removing alt later is refused too; field validation and a `beforeValidate` hook ask the same `resourceProblems` (CLAUDE.md rule 7). **The REST API:** `phase-6-exit.spec.ts`, for the district and a school. **The district's Files form:** `resources.spec.ts`. **The school's "Upload a file":** `school-upload.spec.ts`                                                                 |
| ~~A staff-visibility document is invisible to the public and visible to a signed-in staff member~~ | **Moved to the Entra switch** (Jason, 2026-11-13): only school managers have accounts until then. Before the Phase 9 pilot                                                                                                                                                                                                                                                                                                                                                                |
| **Search returns scoped, accessible results**                                                      | **Scoped:** `search.test.ts`. This site never returns another site's content, and every site does, labelled; drafts, staff-only, hidden pages and images are never found; shared announcements reach only their sites. `tenant-isolation.test.ts`: nobody reads the index through Payload's access. **Accessible:** `site-search.spec.ts` (axe in both themes and in Arabic RTL); the Storybook gate (`SearchForm`, `SearchResults`, LTR and RTL). **End to end:** `phase-6-exit.spec.ts` |

The roadmap's other Phase 6 bullets:

| Item                               | Proof                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| The Resources library, derivatives | `resources.test.ts` (400/800/1600 webp sizes). §1                                                                                          |
| R2                                 | Wired through `@payloadcms/storage-s3` when `R2_*` is set; local disk otherwise. **Not exercised against a real bucket** (carried forward) |
| Remediation attestation            | `resources.test.ts` (required; who and when recorded). Two answers since 2026-11-16 (§7)                                                   |
| The `not-attested` work queue      | `dashboard.test.ts` (unit and integration), `district-dashboard.spec.ts`. §6                                                               |
| No validation pipeline (`01` §4.4) | None built; the attestation records the status                                                                                             |
| pgvector left switchable           | Nothing in the index or query prevents it; ADR-14 unchanged                                                                                |

### Definition of done (`05`)

| Item                                        | State                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types; unit, integration, e2e               | Green on 2026-11-16: typecheck and lint clean; unit 1949, integration 540, e2e **353/353** on a fresh database, no flakes; Storybook gate green; `pnpm audit --audit-level high` clean                                                                                                                                                                                                                                |
| Zero critical/serious axe, public and admin | **Component gate**, LTR and RTL: Image, Hero, Document list, NewsList thumbnails, SearchForm, SearchResults. **Whole-screen admin**, both themes: the Files list and form, uploading, a page with a hero, an image and a document list, a post with an image, the dashboard with "Documents to check", the school's "Upload a file". **Public**, both themes: images, a hero, a post's image, a document list, search |
| RTL for new layout                          | The component gate's RTL pass; Arabic search results in e2e. All CSS uses logical properties only (stylelint)                                                                                                                                                                                                                                                                                                         |
| Isolation tests                             | Green. Extended to the library (A1), and to the search index, which nobody reads through Payload's access                                                                                                                                                                                                                                                                                                             |
| New surfaces against `07`                   | Automated axe; labelled native controls (the upload form, the search box); link text that names a document's type and size; `<mark>` as text. The screen-reader smoke test is a manual release check, not yet run                                                                                                                                                                                                     |
| Content-access boundary lint                | Green. Search and the library are read through `src/content/`                                                                                                                                                                                                                                                                                                                                                         |
| ADRs and docs                               | ADR-14 as built (`05` note); CLAUDE.md's plugin list (`plugin-search`); `03`, `04`, `07` updated where Phase 6 changed them; this document §1–§10; CLAUDE.md status                                                                                                                                                                                                                                                   |
| Add-on register (`01` §4.4)                 | Reviewed 2026-11-16: none requested, none dead                                                                                                                                                                                                                                                                                                                                                                        |
| Migration mapper stub per slice             | **Deferred (Jason, 2026-11-16)**, as Phase 5's were (2026-11-13): built once a real Finalsite export is captured (`10` §2), since a stub would map an invented shape of Finalsite's Resources                                                                                                                                                                                                                         |
| Behind preview until acceptance             | Nothing is deployed; applies from the pilot (Phase 9)                                                                                                                                                                                                                                                                                                                                                                 |
| Dependency audit                            | Green at `--audit-level high` since #105                                                                                                                                                                                                                                                                                                                                                                              |

### Carried forward

| Item                                                                                                          | Where it lands / who decides                                                                      |
| ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Staff-only visibility** on pages and documents                                                              | The Entra switch, before the Phase 9 pilot                                                        |
| **Replace a file** with one of the same kind, keeping its place (Jason, 2026-11-16)                           | **Built** after the close: §11                                                                    |
| **R2 against a real bucket**                                                                                  | Hosting work (`09` §1)                                                                            |
| **A GIN index** on the weighted search vector                                                                 | Phase 8 hardening, when migrations start (§8)                                                     |
| **Search UI words**, and stemming beyond English                                                              | Phase 7 (`08`): the results page's labels are English; the index uses the `english` configuration |
| An event's search link is the **first** page, by path, showing its calendar                                   | As built; revisit if a school has several calendar pages                                          |
| The other two **work queues** in `04` §3.1 item 5 (bulk-decorative images, translation verification)          | Not built; translation verification with Phase 7                                                  |
| **The feed calendar's admin form (dark)** still flakes under full-suite load, despite one calendar per scheme | Test fix, separately                                                                              |
| **The dev server rewrites `importMap.js`** mid-branch switch (twice on 2026-11-16)                            | Check `git status` before each commit; restore from main                                          |
| Migration mapper for library files                                                                            | See the definition of done above                                                                  |
| Screen-reader smoke test of the new screens                                                                   | Manual release check; Phase 8 AT audit                                                            |
| Earlier phases' open items (`05` §41, `04` §19)                                                               | Unchanged unless noted above                                                                      |

## 11. Replace a file (Jason, 2026-11-16)

A file in the library can be replaced by a **new file of the same kind**: an image for an image,
a document for a document. It keeps its library entry, so every Image and Hero section,
announcement image, Document list and search entry using it shows the new file, with no page
edits. That's how an updated lunch menu or form goes up. Jason's decisions:

- an image's **description is asked again**;
- a document is **marked not checked**;
- schools replace their own files with **no approval**;
- the school plane has a **"Replace a file"** task.

**The rules (`src/collections/Resources.ts`, on every route).** A replacement is an update that
carries a new file (`req.file`).

- **`checkFile`** (beforeValidate) also asks `replacementProblems(old, new)`
  (`src/lib/resources.ts`, pure). A different kind is refused at the file: "Replace an image with
  an image, or a document with a document." This holds even with access overridden. The usual
  rules still apply to the result: an image's description can't be emptied as it's replaced.
- **`settle`** (beforeChange): a replaced **document** gets `remediationStatus: not-attested`,
  and `attestedBy`/`attestedAt` are cleared. This is unconditional, since Payload's form re-sends
  the old answer. The document joins "Documents to check" (§6).
- **Payload's own update** keeps the id, makes the new sizes and **deletes the old file and its
  sizes** (`deleteAssociatedFiles`). The new file has a new name, so **its address changes**.
  Links on our pages follow by themselves; a link to the old file pasted elsewhere, like an
  email, stops working.
- **The activity log** (`forResource` in `src/lib/audit.ts`): a change of filename reads
  "Replaced the file: old.pdf → new.pdf".
- **The search entry** follows: the plugin re-syncs on save.

**Refreshing the pages (`revalidateFile`).** Because the old file is deleted, a cached page would
show a broken image or link. `makeRevalidateFile`
(`src/collections/hooks/revalidate-on-publish.ts`) runs after **every** change to a file and
after its deletion: replacement, description, title. It refreshes `fileRevalidationTargets`
(pure):

- the file's own site, where its Image, Hero and Document list sections live;
- every site listing an announcement that uses it as its `heroImage`
  (`syndicationTargets`), so shared thumbnails follow.

It never fails the write. This also fixes an older gap: an edited description used to wait for
the hourly refresh.

**The school's task: "Replace a file"** (`/admin/replace-file`; `ReplaceFileView`,
`ReplaceFileForm`, `replace-file.ts`).

1. **Which file:** the school's files by title, each with its kind, size and folder, read as the
   user (`listMyFiles` in `school-data.ts`).
2. **The form** (`?file=<id>`, `getMyFile`; another school's id reads as not found):
   - "Now": a thumbnail for an image, the type and size, and a link to open it;
   - "The new file": the picker offers only that kind's types (`mimeTypesFor`);
   - **an image:** "Describe the new image", **prefilled** with the current description, with
     the decorative checkbox. Sending it is the confirmation;
   - **a document:** "The new document will be marked not checked for accessibility until
     someone checks it."
   - `checkReplace` (pure) gives the form's messages in the library's own words. It sends
     `PATCH /api/resources/<id>` as multipart. On success: "Replaced “…”. Pages using it show the
     new file."
3. **A file's own page:** "Replace this file" (`ReplaceFileLink`, in `beforeDocumentControls`)
   opens the form for that file, for a school and for the district.

**The district uses the same form** (Jason, 2026-11-16, "option 2"), from a file's own page, so
it gets the prefilled description and the not-checked note too. Only the form: a district admin
at `/admin/replace-file` without `?file` goes to the Files list, since a list of every school's
files is no use to them. The form's way back is "Back to the file", and an unknown id reads
"That file isn't in the library." Payload's own form still replaces a file as well, under the
same server rules.

### Files

| File                                                                                  | Does                                                              |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `src/lib/resources.ts`                                                                | `replacementProblems`, `mimeTypesFor`                             |
| `src/collections/Resources.ts`                                                        | the kind rule, the document's reset, the refresh hooks, the link  |
| `src/collections/hooks/revalidate-on-publish.ts`                                      | `fileRevalidationTargets`, `makeRevalidateFile`, `revalidateFile` |
| `src/lib/audit.ts`                                                                    | "Replaced the file: old → new"                                    |
| `src/admin/SchoolPlane/replace-file.ts`, `ReplaceFileView.tsx`, `ReplaceFileForm.tsx` | the task                                                          |
| `src/admin/SchoolPlane/school-data.ts`, `school-plane.ts`                             | `listMyFiles`, `getMyFile`; the task in the list                  |
| `src/admin/Resources/ReplaceFileLink.tsx`                                             | "Replace this file" on a file's page                              |

### Tests

- **Unit:**
  - `lib/resources.test.ts`: the kind rule;
  - `admin/replace-file.test.ts`: the form's checks;
  - `access/revalidate-on-publish.test.ts`: the targets, and the hook refreshing each site once
    without ever failing the write;
  - `lib/audit.test.ts`: the log's wording;
  - `admin/school-plane.test.ts`: the task.
- **Integration, `resources.test.ts`:**
  - the same id, new sizes, the old file gone;
  - a document reset even when the old answer is re-sent;
  - the other kind refused with access overridden;
  - a description can't be emptied;
  - a school replaces its own file, not another's;
  - the log and the search entry follow.
- **Isolation suite:** a school can't put a new file in another school's place.
- **E2E, `replace-file.spec.ts`:**
  - from the start screen to the list and the prefilled form, replacing an image; the public page
    shows the new image and description within seconds; axe on both screens in both themes;
  - a document marked not checked;
  - the other kind refused at the file;
  - the file page's link.

## 12. Where a file is used (Jason, 2026-11-17)

A file's sidebar lists the **published** pages and announcements that show it, on both planes, so
an editor sees what a replace or a delete affects. Jason's decisions: published only, no drafts;
a school also sees the other sites a shared announcement reaches.

**Worked out, never stored.** A library file can be used only by its own site's pages and
announcements: `libraryImageField` offers only this site's images and checks it on save. So the
uses are a function of that site's rows, read when the file's page opens. There's no reference
table, no migration and no hook to keep in step.

**The rule: `findFileUses` (`src/lib/file-uses.ts`, pure).** It's given the file, the site's
published pages and announcements, and the pages on other sites that reuse one of them. It returns:

- **pages**, A–Z, each with its address (`pathIndex` from `src/content/page-tree.ts`; null under
  an unpublished parent), how it uses the file (`Hero`, `Image`, `Document list`) and whether it's
  staff only. It walks `layout` and every Columns column's `content`:
  - an Image or Hero section whose `image` is the file;
  - for a **document** only, a Document list whose `folder` is the file's folder (the list shows
    the whole folder). An image is never "used" by a list.
- **announcements**, A–Z, whose `heroImage` is the file, each with **alsoOn**: the other sites it
  reaches by name (`syndicationTargets`, so "district-wide" is every other site).
- **linked**: a page on another site with `linkMode: 'reuse'` whose `districtLinkTarget` is one of
  those pages. A district file shows on a school site this way.

Not found, because it isn't stored as a reference: a file's address typed into text as a link. Rich
text links only to pages (`src/lib/editor.ts`).

`usesSummary` gives one line: "Used on 3 pages and 1 announcement." / "Not used on any published
page or announcement." Linked pages count as pages.

**The queries: `getFileUses` (`src/admin/Resources/file-uses-data.ts`).**

1. The file is read **as the user** (`overrideAccess: false`). A file the user can't see, such as
   another school's, gives null, as `getMyFile` does.
2. Then, with access overridden and **scoped to the file's own tenant**: its published pages
   (`title, slug, parent, visibility, layout`), and its published announcements with `heroImage =
file`. Tenant names come from `tenants`.
3. Only if a page uses the file: the published `reuse` pages on other sites pointing at one.

Every read filters `_status: published`. The main tables hold the published version, and a newer
draft lives only in the versions table, so a draft that adds or drops the file changes nothing
until it's published.

**Where it shows.**

- **`UsedOnField`**: a `ui` field in the Files sidebar (`usedOn` in `src/collections/Resources.ts`),
  a server component given `req` and `id`. "Where it's used", with Pages, Shown on other sites and
  Announcements, each linking to its editor. Nothing on a new file's screen.
- **The replace form**: under "Now", the `usesSummary` line (`#replace-used-on`), read by
  `ReplaceFileView`. It refreshes with the view after a replace.

**Tests.** `tests/unit/lib/file-uses.test.ts` (the rule), `tests/integration/file-uses.test.ts`
(published only, including a newer draft either way; Columns; a document via its folder; a shared
announcement's sites; a reuse page; a school can't read another school's file's uses), and
`tests/e2e/file-uses.spec.ts` (the panel for a school and the district, axe in both themes, and
the replace form's line). Whole-screen axe already opens a file's page.

## 13. The file library (Jason, 2026-11-17)

_Since §25 (2026-12-07): no folders column — the folders are in the Files panel; the list is All
Files or one folder's, newest first; the reads take `site: null` for every site._

A screen at **`/admin/file-library`**, "File library", for both planes, **beside** Payload's own
Files list, which stays. It has three columns on a wide screen: the site's **folders**, the
**files** in the chosen folder, and the open file's **details**, where the file is seen and
changed in place. Jason's decisions: the district **chooses a site first**; a **folder tree**;
deleting a used file warns in a **pop-up** with "Delete anyway". Renaming a file's address is
the next PR; it keeps a document's accessibility answer.

**Rendered from the address** (`FileLibraryView`, a server view registered in
`src/payload.config.ts`): `?site&folder&q&kind&page&file`. The back button, reloads and shared
links work, and no client state is kept. The rules are pure, in `src/admin/Resources/file-library.ts`:

- `libraryParams`: what an address means. Ids must be digits, the kind is `image` or `document`,
  the page is clamped to 1–1000 and the search to 100 characters. Anything else is ignored, not
  trusted.
- `libraryHref`: a link that changes one thing. A new site starts over. A new folder, search or
  kind goes back to page 1 and closes the file. A new page closes the file.
- `folderTree`: the folders nested and sorted A–Z. A folder whose parent is missing sits at the
  top, and a cycle is broken rather than followed.
- `checkDetails`: the details form's messages, in the library's words (`resourceProblems`). An
  emptied description or tags are sent empty, so they clear.

The search is a plain **GET form**, and every other control is a link, so nothing navigates while
someone is still choosing (WCAG 3.2.2). The district chooses a folder, on any site, from the list
that slides out of their menu (§14; Jason 2026-11-18, replacing a `<select>`), opened here by
"Choose a folder"; a school manager has one school, so there is nothing to choose.

**The reads** (`library-data.ts`) are made **as the user** and **scoped to the one site on
screen**:

- `librarySites`: the district picks from every site and starts with none. A school manager is
  on their own school, and a `?site=` for another school is ignored.
- `listLibraryFolders`, `listLibraryFiles` (50 a page, by title, `title like q`, `kind`), and
  `getLibraryFile` (the file only if it's on this site).

**The details column** (`FileDetails`, client). Focus moves to the file's heading when it opens.

- **Details:** title, description, tags, and for an image its description with the decorative
  checkbox. Save sends `PATCH /api/resources/<id>`, then `router.refresh()`.
- **Folder:** a native `<select>` of the site's folders, then Move. The server refuses another
  site's folder.
- **Replace the file:** `ReplaceFileForm` (§11), with its "Used on…" line.
- **Where it's used:** `UsesList`, the markup shared with the file's sidebar (`UsedOnField`, §12),
  from the `getFileUses` result.
- **Delete:** a native `<dialog>`. It lists where the file is used (from the result already
  loaded) and offers Cancel, which is focused first, and "Delete anyway" ("Delete" when the file
  isn't used). `DELETE /api/resources/<id>`, then back to the list with "File deleted.".

Every write goes through REST, so access, the alt rule, the kind lock, the folder rule, the audit
log and `revalidateFile` all apply, with nothing new on the server.

**Layout** (`FileLibrary.module.css`): Payload's theme variables. Nothing is under 16px: the
admin root was 13px (now 16px), so sizes are px, and every non-heading in the library is held at 16px,
including the reused school-plane form. Under 1000px it becomes one column, and an open file takes
the screen, with "Back to the files". A "File library" link sits in a school manager's side menu
(`FileLibraryNavLink`, `afterNavLinks`; the district's is "Files" in their own menu since §14), and a school's start screen has a **"Manage your files"**
card (`SCHOOL_TASKS`, Jason 2026-11-17). Unlike the other task screens, the library sits **in Payload's
frame**, the side menu and top bar (Jason, 2026-11-17: the library only, to see it before deciding
for every task screen). A custom view gets the frame only by wrapping itself in `DefaultTemplate`
with the props Payload's root view passes.

**Tests.** `tests/unit/admin/file-library.test.ts`, then `tests/integration/file-library.test.ts`
(site scoping; a school's `?site=`/`?file=` for another school gives nothing; the folder, search
and kind filters). Then `tests/e2e/file-library.spec.ts`, which covers both planes with axe in
both themes: open a file and focus lands on it; edit, with an emptied description refused; move;
delete a used file, where Cancel keeps it and Delete anyway removes it; a narrow screen with no
sideways scroll; and the 16px minimum. Whole-screen axe opens the library with a file open.

## 14. The side navigation and a site's pages (Jason, 2026-11-18)

Pinned 2026-11-13, scope settled 2026-11-18 (`04` §3.5). Built for the district, then given to
school managers too the same day (Jason: "school should get a similar workflow").

**The side navigation** (`src/admin/Nav/`, registered in `src/payload.config.ts`):

- `ActionNav` is `admin.components.Nav`. For a district admin or a school manager it returns
  Payload's `DefaultNav` with **empty `visibleEntities`**, so Payload draws no collection groups
  there; the dashboard icon, the tenant box, the links around the groups, log out and the mobile
  toggle are all still Payload's. Anyone else gets `DefaultNav` as is.
- `ActionMenu` (`beforeNavLinks`, server, after `SchoolNameNav`) reads the sites as the user —
  every site for the district (`siteChoices`: the district first, then A–Z), a school manager's
  one school for them — and renders `ActionMenuLinks` (client): the plane's items
  (`action-menu.ts`, pure) as `nav__link`s, the current one `aria-current` (`isCurrent`, which
  counts a school's task screens under their item).
  - **District:** Approvals, Pages, Announcements, Events, Alerts, Users, Files.
  - **School manager:** Pages, Announcements, Events, Files.
  - Ids: `nav-approvals`, `nav-menu-pages`, `nav-menu-posts`, `nav-menu-events`,
    `nav-menu-alerts`, `nav-menu-users`, `nav-file-library`.
- **Pages, Announcements, Events and Files** are buttons (`panel`, `aria-expanded`) that slide out a
  panel beside the menu (Jason, 2026-11-18: a scrollable list, not a page with a select, not
  Payload's drawer). `#site-flyout` is a disclosure, not a modal: a region labelled by its
  heading, fixed at the nav's inline end (covering the nav under 768px), scrolling on its own,
  **portalled to `<body>`** so the nav's stacking context neither clips nor buries it (`useNav`
  says whether the nav is open). It slides in unless reduced motion is asked for. Escape, Close or
  a click outside shut it, focus returning to the opener; following a link out of it shuts it.
  One instance: a screen's "Change site" / "Choose a folder" (`OpenPanelButton`) opens it with an
  `OPEN_PANEL_EVENT` on `window`.
- Its **levels replace one another in place** (`SiteFlyout`), except a board, which opens on the
  Posts screen with the panel docked beside it. Drilling in is a button; leaving is
  a link; the heading names the level and takes focus on each change.
  - **Pages:** sites → "Pages — <site>": the site's pages (`PagesPanel`, below), each
    opening its form with the panel docked beside it. A school manager **starts on their school's
    pages** (one school, no "All sites"), with "Add a page" → `/admin/new-page`.
  - **Posts:** every board, site → folder → board (`boardsBySite` over `boardTree`, the sites'
    order, a site or folder with no boards left out; Jason: "a drawer with all boards"), under
    "New post" and the district's "New board". A board is a **link** to its posts on the Posts
    screen (`boardHref`) and the panel **stays, docked beside the screen** (Jason, 2026-12-03):
    `onStay` → `ActionMenuLinks` `docked`; `html[data-dd2-panel-docked]` moves
    `.template-default__wrap` over by the panel's width (≥ 769px); the chosen board is
    `aria-current` (from `?board=` on `/admin/collections/posts`). Docked, a click on the screen
    does not shut it; Escape, Close, the menu button and leaving the Posts screen do. Payload builds
    a new menu when the template changes (dashboard → list), so the docked panel is carried across
    in a module variable (`carried`) and reopens with focus on the chosen board (`resumed`). The
    Posts screen has no board tree of its own: "Choose a board" (`OpenPanelButton`) opens the
    panel. Access decides what is read, so a school manager sees their own school's.
  - **Events:** every calendar, under its site's name, the main one first (`calendarsBySite`;
    Jason: "all calendars too"). Each opens Payload's events list filtered to it
    (`calendarEventsHref`, `?where[calendar][equals]=`). "Add an event" above them: the district's
    Payload create form, a school manager's `/admin/new-event`. An **imported** calendar
    (`source: 'feed'`) is a button instead: chosen, it opens a native `<dialog>`
    (`FeedCalendarDialog`; Jason, 2026-11-18: the message not in the list but in a modal) saying
    **"This calendar is a feed from …"**, with Close (focused first; Escape closes the dialog, not
    the panel; focus returns to the calendar) and "See its events" (`feedNote`, `src/lib/feed-source.ts`:
    Google Calendar or Outlook by name, else the host — never the address, which can carry a
    token). The school's new-event form does not offer it as a choice (`listMyCalendars`) but
    names it with the same line (`listImportedCalendars`); the event hook already refused an event
    added to one by hand.
  - **Files:** since §25, **All Files** / **Folders**, as Posts; Folders lists **every folder**,
    under each site's name (no clicking through a site) — `foldersBySite`: the sites' order, each
    nested by `folderTree`, a site with none left out — each a link to its files on the library
    screen, the panel docked beside it, with a ⋯ (`FilesPanel`).
  - Docked, its button says **Hide**, and a tab at the edge ("Show Pages", `#panel-show`) brings it back
    (Jason, 2026-12-16); the tab is there whenever such a screen has no panel open. Opened beside its own
    screen, the panel docks at once.
  - On a phone, where the panel is the whole width, it shuts once something is chosen, and has no tab.
  - "All sites" / "All folders" go back a level. Each level is read over REST as the user when it
    opens (`pagesQuery`, `boardFoldersQuery` + `boardsQuery`, `calendarsQuery`, `allFoldersQuery`
    in `site-flyout.ts`, pure), with "Loading…" in a status until it arrives and an alert if it
    fails; a level already read is kept, so going back is instant.
- `EverythingElse` (`afterNavLinks`, server), district only (2026-12-01; a school manager has no
  fold): Payload's groups, built by its exported `getVisibleEntities` + `getNavGroups`, less every
  collection the menu already opens (`everythingElse`, pure in `action-menu.ts`, over each
  `MenuItem.collection`; an emptied group is dropped), and drawn by `DefaultNavClient`, inside one native
  `<details>` labelled "Everything else" (`EverythingElseFold`) — not Payload's `NavGroup`, whose
  toggle has no `aria-expanded`. **Closed by default**; its open state is saved
  (`setPreference`, merged) in the same `nav` preference Payload keeps its own groups in, and read
  back as Payload's unexported `getNavPrefs` reads it.
- `ApprovalsNavLink` and `FileLibraryNavLink` are gone — both are in the menus now.

**Administration** — `/admin/administration` (`AdministrationView`; Jason, 2026-12-16), in the district's menu in
place of Users: every district-wide setting on one screen, grouped, each with what it is for
(`ADMINISTRATION`, `src/admin/Administration/administration.ts`, pure).

- A setting opens at the address it always had. On each, one record of a list included, `AllSettings`
  puts **"All settings"** in the top bar (`admin.components.actions`) and Administration first in the
  breadcrumb (`settingTrail`). `TranslationsView`, our own screen, draws it itself.
- **A color for each group and an icon for each setting** (`SettingIcon`, Lucide; `--admin-tone-*` in
  `admin-tokens.css`, each 4.5:1 or better behind a white icon). The headings say the same in words.
- The menu item `covers` them, so the fold's Administration group is gone.
- The `tenants` collection is labelled "Sites"; its API names are unchanged.
- Anyone but the district is sent home.

**The picked site** (Jason, 2026-12-16) — the box at the top of the district's menu (`#picked-site`), in place of the
tenant plugin's "Filter by Tenant" (`withoutTenantSelector`). Picked once, it stays until changed, or
until the dashboard icon, which goes back to every site (`DashboardNavLink`).

- Kept in our own cookie, `dd2-site` (`src/admin/SitePicker/picked-site.ts`, pure; read by `server.ts`). The
  plugin has one too, which its lists filter by, but it moves to the site of whatever page or post is
  opened. `ActionMenuLinks` puts it back to the pick on leaving a record.
- **The box always shows the pick, and only the box changes it** (and the dashboard icon). Looking at another site's pages in the
  Pages drawer, or opening one, does not. Whose page is open is said on its own form (`SiteNameField`).
- `usePickSite` picks: both cookies, then the screen read again, without the address's old board, folder
  or calendar. From the box ("All sites" first), "Change site" or "Which site?". On a record's screen only the
  cookie changes: reading the screen again would replace the form, unsaved work included.
- **Narrowed by it:** All Posts, All Files, Payload's lists of site-owned things (Events, Calendars,
  Meetings…), and what the drawers list. A link straight to a file or a board opens it whatever is picked.
- **Not narrowed:** the dashboard, Approvals, and Administration (`useUsersTenantFilter` and
  `useTenantsListFilter` off).
- A one-per-site record opened with no site picked: `ActionMenu` finds its site (`recordSite`) and tells the
  plugin as the screen opens. Left alone it chooses the first site and reads the screen again, undoing
  what was entered in that moment.
- It secures nothing: access decides what anyone may read. A school manager has one school and no box.

**Site settings** — `/admin/site-settings` (`SiteSettingsView`; Jason, 2026-12-16): everything about the picked
site, as Administration is for the district (`SITE_SETTINGS`, `src/admin/SiteSettings/site-settings.ts`, pure).
With none picked it asks "Which site?".

- Menus, Contact information and State report card (schools only) open that site's own record.
- The rest are **parts** of the one settings record. A card opens its form at `?part=`, and only that
  part's fields show (`SettingPartHeader`, `setting-part.css`, `partClass` in `Settings.ts`). The form is
  whole underneath, so a save keeps the other parts. A save refused for a field in another part shows
  every part. A test fails if a new field is in no part.
- "All site settings" in the top bar and "Site settings" first in the breadcrumb lead back (`AllSettings`).
- `/admin/collections/settings` and the old Colors address end here. "Which site?" (`ChooseSiteView`) is
  still asked for the others, and opens the picked site's record at once when there is one.

Tests: `tests/unit/admin/picked-site.test.ts`, `site-settings-screen.test.ts`, `global-view-redirect.test.ts`;
`tests/e2e/site-picker.spec.ts`, `site-chooser.spec.ts`.

**Nothing left over** (Jason, 2026-12-16): Approvals · Pages · Posts · Events · Files · Alerts · Meetings · Staff ·
Site settings · Administration. Every list has its place, so "Everything else" is not drawn. It would be
for a collection no menu item `covers`: a new one shows there rather than nowhere. The dashboard's own
"Everything else" cards stay (Jason).

- **Meetings** — `/admin/all-meetings` (`AllMeetingsView`, `src/admin/Meetings/all-meetings.ts`): the picked site's
  or every site's, newest first, each with where its agenda and minutes stand. Late is as the reminder
  emails have it (`latePapers`). A meeting opens its papers. The lists of meetings and of papers
  redirect here; a school manager is sent to their own screen.
- **Staff** — `/admin/staff` (`StaffView`, `staff.ts`): Staff members, Staff groups, School leaders ("Add
  manually" before).
- **Calendars:** "Manage calendars" in the Events drawer. **Folders:** the Files drawer. **Post tags:**
  Administration.
- Each screen opened from a hub leads back to it (`HUBS`, `hubAt`, in `administration.ts`).

**Column sections** (Jason, 2026-12-16) — `src/lib/column-layouts.ts` is the one list: Two, Three and Four columns,
Narrow left wide right, and Wide left narrow right. Each is a section of its own whose columns are
there to fill (`columnLayoutBlock`); the mapper turns all of them into one `columns` block with `narrow` and
`wide`. The school rules, the approval view and the file-use search ask `isColumns`. A new layout is one
entry in the list. All but Two columns spread wider than the text. The first Columns section still shows
and edits, and is offered only on a page that has one (`offeredSections`).

**SVG uploads** (Jason, 2026-12-11, built 2026-12-17) — an SVG is an image (`kindOf`), with alt text like any other, but
only the district may upload one (`svgUploadProblems`, in `checkFile`; the district's file pickers offer it). Payload
3.93 refuses an SVG carrying script, handlers, `javascript:` links, foreign content or entities, and serves every one
with `script-src 'none'`; `withSvgSandbox` (`upload.modifyResponseHeaders`, on disk and on R2) adds `sandbox`. No
smaller copies are made of one: a page and the library show the file itself.

**State-required information** (Jason, 2026-12-17) — a district-only form, `src/globals/StateRequired.ts`, in Administration ›
State requirements. It starts with the state's sixteen items; the district renames, reorders and adds. Each item links to
a district page, a library file or an outside address (`src/content/state-required-list.ts`); one with nowhere to go is
not shown. Board orientation completion is a whole percent. The "State-required information" section (district only)
lists them where the district places it, and every site's footer links to "The page that shows it", made absolute on
a school's site. No approval: it is the district's own.

**A box around words** (Jason, 2026-12-17) — `src/lib/box-look.ts`, `boxFields`, the `Box` component. A Text section and
each column take a Background (None, Light gray, Light primary, Primary, Light secondary, Secondary) and a Border
(None, Gray line, Primary or Secondary line, Primary or Secondary bar at the start), folded under "Box". Fixed
choices in the site's colors, never a class. On a full color the words, links and focus ring turn to what reads on
it: `brandFillTokens` for the primary, `accentFillTokens` (new) for the secondary, which until now was decoration
only. A column takes the light backgrounds only: it can hold sections with light surfaces of their own. Schools
choose too, a column of the district's columns included (`checkSchoolLayout` leaves its box out of the frame).

**A picture for each section** (Jason, 2026-12-16) — `src/lib/section-pictures.ts` draws one for every section in "Add
Section", in code, in place of Payload's gray one. A new section needs one; a test says so.

**Copy a section, paste it elsewhere** (Jason, 2026-12-16) — `src/admin/CopySection/`. "Copy" in a section's … menu is
Payload's; "Paste section: Cards" then shows after every "Add Section", on the page and in each column
(`PasteSection`, the fields' `afterInput`). It adds a new section at the end, with new ids, and is refused
in words when the list does not hold that type, when a school may not add it, or when the copy is from
another site (a section can point at that site's files, and the save would be refused). Payload's own
pastes overwrite, so they read "Replace with copy" and "Replace all with copy".

**One look** (Jason, 2026-12-16): `src/admin/Controls/controls.module.css` holds the main action (navy), the other
buttons (outlined), delete, a screen's title and a section's. Every admin CSS Module takes them with
`composes`; `admin-brand.css` brings Payload's buttons, its "Create New" and its list titles to the same.
`tests/unit/guardrails/admin-controls.test.ts` fails on a module that draws its own.

**A site's pages** — `PagesPanel` (Jason, 2026-12-16, as Finalsite's Pages panel), in place of the
`/admin/site-pages` screen, whose address now goes to `/admin/collections/pages`.

- **Collapsed.** A page with child pages has an arrow (`aria-expanded`). The pages above the one on the
  screen are open (`ancestorsOf`); what is opened or shut by hand is kept for the page load.
- **Stays beside the form** (`docksHere`, `pageOnScreen`), the open page `aria-current`. Opened on a
  page's form, it starts on that page's site (`pageSiteQuery`).
- **⋯ on each page, the district's:** Add a child page · Move · Clone · Page settings · Unpublish ·
  Delete. The front page has Clone and Page settings only. "Add a page" over the list adds at the top.
  **A school manager's** ⋯ has Add a child page only, and none on the front page.
- **Move** (`moveChoices`, `moveRequest`): a live page with nothing unpublished moves on the site at
  once; any other moves in its draft. Refused in the dialog while it is in the approval process, and
  on every route under itself or its own child pages (`pageCannotSitUnderItself`). An emptied parent
  is checked against the top level's addresses (`parentAfter`).
- **Delete** is refused in the dialog while a page has child pages.
- **Page settings** opens the form at `?settings=open` (`pageSettingsHref`); `PageToolbar` opens its
  dialog and puts the address back.
- **Statuses:** `pagesQuery` reads each page's newest version, so `livePagesQuery` says which are on the
  site: a live page being edited reads "Changes not published", not "Not live yet". Simply live says
  nothing.
- `pageTree` nests them, A–Z per level with the front page first; a page whose parent is not listed
  (or is in a cycle) sits at the top, marked, never dropped.

**Layout:** Payload's theme variables; nothing under 16px (px), the
menu and the site list included. Logical properties only.

**Tests.** `tests/unit/admin/site-pages.test.ts` (tree, statuses, moves, site order),
`tests/integration/page-move.test.ts` (a move changes nothing else) and
`tests/unit/admin/action-menu.test.ts` (both planes' items, order, panels, current). Then
`tests/e2e/side-nav.spec.ts`: the district's menu items; the fold closed, opened, remembered across a
reload; Pages → the list (expanded, focused, Escape returns focus, a click outside shuts it) →
School A → that site's pages in the panel (back a level and in again) → a page opens its form,
the panel beside it; a child page added from its ⋯, the arrow, Delete refused, Move, Page settings, and
the panel opened again on the page's site; the 16px minimum; axe throughout. `admin-planes-axe.spec.ts` opens the fold before its
open-sidebar contrast check. `file-library.spec.ts` and `file-folders.spec.ts` drive the Files panel (§25); `side-nav.spec.ts` checks
Files opens on All Files and Folders, the folders by site, and Announcements on every board (opening one), with axe
and the 16px minimum; and a school manager's menu, their Pages opening straight on their
school's pages, and their Announcements on their own boards only. `site-flyout.test.ts` pins
the REST queries, the grouping of folders and boards by site, and where a folder leads.

## 15. The admin's brand (Jason, 2026-11-18)

White-label the **platform**, not per school: one brand across both planes. Jason's decisions:
the platform's name is "DDTwo Websites" (renamed from "DD2 Websites" the same day); its logo and mark are **fixed files** committed beside their
component in `src/admin/Brand/` and imported (the build serves them as hashed assets); the **district's own logo** is uploaded through the district site's Settings;
the district's colors are primary `#2b3170`, secondary `#99a1e7` and white; it applies on the
sign-in screens and inside the admin.

**The platform's logo and mark** (`src/admin/Brand/PlatformGraphics.tsx`), in Payload's graphics
slots (`admin.components.graphics`):

- `PlatformLogo` (`Logo`): `district-header-logo.svg`, alt "DDTwo Websites", on the sign-in screens —
  black on transparent, so on a white plate, visible in the dark theme too.
- `PlatformMark` (`Icon`): `district-footer-home-logo.svg` (a primary circle). Payload draws it only as the content of the
  breadcrumb's home link, so its alt — "Dashboard" — is that link's whole name.
- The browser tab suffix is `- ${PLATFORM_NAME}` (`src/admin/Brand/brand.ts`).

**The district's logo:** Settings has a `logo` field (`libraryImageField`, an image from the
site's own library, so its alt text is the library's — rule 7; not required). `getAdminBrand`
(`brand-data.ts`) reads the district site's Settings row with access overridden — Settings are
district-only, but a school's start screen carries the district's logo too — and `adminBrand`
(`brand.ts`, pure, over `toImageAsset`) maps it: the library alt, empty when decorative; no logo
for none, an unpopulated id, or a document.

**The band** (`BrandBand`) heads both start screens, above each `h1` (`DistrictDashboard`,
`SchoolHome`): the district's logo and "DDTwo Websites" — on a school manager's, their **school's
name** in its place (Jason, 2026-11-18; `adminBrand(settings, school)`, from `schoolsOf`). It is **white in both themes**, so a logo
made for a white page shows as made, with the name in primary (11.8:1), a primary rule and a
secondary stripe below. Not a heading.

**The colors** (`src/app/(payload)/admin-brand.css`, imported after `admin-overrides.css`, which
stays WCAG fixes only). Measured before use. **Light only, with a dark side menu (Jason, 2026-11-18; built 2026-11-19).** `admin.theme:
'light'` in `src/payload.config.ts` — a system set to dark changes nothing, and the Account
screen has no theme choice. The side menu is the one dark part:

| Where     | Background          | Accent (current item, bar)   | On the accent     | Hover              |
| --------- | ------------------- | ---------------------------- | ----------------- | ------------------ |
| Screen    | white               | primary `#2b3170` (11.8:1)   | white (11.8:1)    | `#1d2150` (15.2:1) |
| Side menu | primary, white text | secondary `#99a1e7` (4.85:1) | `#14183d` (7.0:1) | `#b4baee` (9.1:1)  |

Secondary is 2.4:1 on white and never carries text on the screen. `.nav` redefines Payload's
elevation scale — primary at 0, rising to white at 1000, each step primary mixed with white by
step/1000 — so Payload's own parts in it (links, groups, the site selector) follow without being
restyled one by one; text takes 800 and up (8.2:1 and more). The slide-out panels are portalled
outside `.nav` and stay light. `--dd2-brand-*` variables carry the colors, applied to Payload's
primary button (its `--bg-color`/`--color`/`--hover-*` variables), its side-menu current-page bar
(`.nav__link-indicator`), and our menu's current item (`Nav.module.css`).

**Tests.** `tests/unit/admin/brand.test.ts` (the name; the logo and its alt; decorative; none).
`tests/e2e/admin-brand.spec.ts`: the sign-in logo loaded and the tab title, axe;
the sign-in Log in button in primary; a dark system still gets the light admin with no theme to
choose; the district's band with a fixture logo set in
Settings (restored, or the row removed, after), the breadcrumb home link named "Dashboard", the
menu on primary and its current item in secondary, axe; a school's start screen's band names the
school, not the platform.

## 16. Site settings (Jason, 2026-11-18)

The `settings` collection is relabelled **"Site settings"** and becomes where a site's details
come from (`03` §5). Fields, in order: Site name (`siteTitle`); Primary logo (`logo`, the name
#119 added), Secondary logo, Primary thumbnail, Secondary thumbnail — `libraryImageField`s, so alt
text is the library's (rule 7); Contact — Street address, City / State / Zip (one row), Phone,
Fax, Email; Social media; Site description. Languages (`enabledLocales`) and the one-box
`contact.address` are **hidden**, not removed.

**Validators** (`src/lib/contact.ts`, pure, field and mapper alike): `toStateCode` (two letters,
returned in capitals) and `toZipCode` (`12345` or `12345-6789`); fax reuses `toPhoneHref`.

**The mapper** (`toSiteSettings`, `src/content/site-settings.ts`):

- `contact.address` lines: the street, then "City, ST zip", each line only what it has. A row with
  no part filled falls back to the old one-box address, line by line.
- `contact.fax`: the number as typed, only if dialable — text, not a link.
- `logo`, `secondaryLogo`, `primaryThumbnail`, `secondaryThumbnail`: `toImageAsset` (null for none,
  an unpopulated id, or a document). `getSettings` now reads at `depth: 1` to populate them.
- `enabledLocales`: always `['en']` — whatever the row's old checkboxes say. Every reader (the
  routing gate in `site.tsx`, the sitemap, `hreflang`, the switcher) is unchanged and follows it.

**Where they show:** the footer (`SiteFooter`) gains "Fax: …" (`faxLabel`, a prop for the
localization pipeline; digits `dir="ltr"`); the header (`SiteHeader`) shows the primary logo
inside the link home, beside the name, with **empty alt** — the name names the link; the share
image (`buildPageMetadata`'s `defaultImage`, `src/lib/seo.ts`) is the primary thumbnail as
`openGraph.images`, its URL made absolute, its size only when known — passed by all four page
routes beside `defaultDescription`.

**Still to do — the contract step:** drop the `settings` columns for `contact.address` and the
`enabled_locales_*` group once real migrations exist; remove `toEnabledLocales` or bring it back
with Phase 7's design. The secondary logo and thumbnail are stored but not rendered.

**Tests.** Unit: `contact.test.ts` (state, zip), `site-settings.test.ts` (address parts, legacy
fallback, fax, images, English only), `seo.test.ts` (share image), `site-chrome.test.tsx` (fax line,
header logo). Integration: `content-layer.test.ts` (the parts, fax and a thumbnail through
Postgres; defaults English only). E2E: `tenant-routing.spec.ts` (translated addresses 404; no
switcher, alternates or translated sitemap entries; the footer's parts and fax) and
`settings-fields.spec.ts` (the fields present, no languages, state and zip refused). Storybook:
`SiteHeader` WithLogo, the footer with fax — in the component axe gate, LTR and RTL.

## 17. A school's brand colors: accepted, with a warning (Jason, 2026-11-18)

A school could not save `#1e891e`: the theme refused any main color under 4.5:1 as link text on
the white page **or the light-grey panels** (`#f6f7f9`, 4.2:1 here), and a failing palette was
dropped at render. Jason's decision: accept **any** color; brand colors may still be text (AA
there depends on size and weight, which the district judges); **warn**, don't refuse.

**`src/lib/theme.ts`** (pure, test-first):

- `checkThemeColors`: refuses only a value that is not a hex color (both fields) — the only thing
  safe in the `style` attribute. `describeThemeFailures` says only that.
- `textOn(fill)`: white wherever it meets 4.5:1 (Jason, 2026-12-18), else **pure** black — ≥ 4.5:1 on any fill
  (near-black `#14171c` would top out near 4.2:1 on some mid-tones).
- `brandFillTokens(brand)`: `--color-brand-contrast` (the fill's text), `--color-brand-hover`
  (dark with white text, as before; the brand lightened 35% with black text, which only raises
  the contrast) and `--focus-ring-color-on-brand` (the ring on a brand fill — its own token, so
  the alert banners keep their white `--focus-ring-color-inverse`).
- `brandTextWarnings` / `describeBrandWarnings`: the two link-text pairs (`BRAND_TEXT_PAIRS`) under
  their requirement, with the numbers, and that large or bold text needs 3:1.

**Tokens:** `--color-brand-hover` and `--focus-ring-color-on-brand` join `tokens.css` and its mirror
`DEFAULT_COLOR_TOKENS`; the hover pair is measured against `--color-brand-hover`, the brand-fill ring
pair against `--focus-ring-color-on-brand` (`src/lib/contrast.ts`). `Link`'s and `SearchForm`'s
button hover use `--color-brand-hover`; `SkipLink`'s ring uses `--focus-ring-color-on-brand`.

**`toTheme`** (`src/content/theme-tokens.ts`) serves any color, drops the row only for a value that
is not a color, and adds `brandFillTokens(brand)` whenever a main color is set.

**The form** (`src/collections/Theme.ts`; since 2026-12-14 the Colors group in Site settings, `src/collections/fields/site-colors.ts`): the main color's description says any color works; a UI
field, `BrandContrastNote` (`src/admin/Theme/`), shows the warning live as the color is typed — a
polite `role="status"` region, always present, 16px.

**Tests.** `tests/unit/theme.test.ts`: any color accepted, malformed refused; `textOn` ≥ 4.5:1 over a
sweep of fills; THE GUARANTEE — for a sweep of brand colors, every `REQUIRED_CONTRAST_PAIRS` pair
except the two link-text ones passes with the derived tokens; the warning; `toTheme` derives and
serves. Integration: `tenant-isolation` (any color saved through the API, a non-color refused),
`content-layer` (getTheme derives; a light color served with black text; a non-color written
around the validator dropped). E2E: `tests/e2e/theme-colors.spec.ts` (#1e891e warned "light-grey
panels (4.2:1)", saved; a dark color clears it; a non-color refused; axe both themes), on a site
of its own.

## 18. A document's form names its site (Jason, 2026-11-18)

After Pages → a site → a page, only the left menu's tenant select said which site's page was open.
`siteNameField()` (`src/collections/fields/site-name.ts`) is a `ui` field, FIRST on pages,
announcements and events, shown to district admins only (a school manager's one school is named in
their menu). Its server component, `SiteNameField` (`src/admin/SiteName/`), reads the site from the
document's own `tenant`, as the user, and shows "Site: School A" — nothing on a new document with no
site yet. Marked with the brand accent; 16px and up.

**The events list, one calendar's.** Events → a calendar opens Payload's events list filtered to it
— with no word of whose. `EventsListHeading` (`beforeListTable` on Events) reads the calendar from
the address (`calendarFilterOf`, pure: the flat `where[calendar][equals]` the panel writes, or the
parsed shape) and shows "Site: School A · Calendar: …" — the site for district admins only, the
calendar for everyone; nothing on the whole list.

**Tests.** `tests/unit/admin/calendar-filter.test.ts`. `tests/e2e/doc-site-name.spec.ts`: the
district sees it atop a page's, an announcement's and an event's form (before the title field),
and site + calendar above a calendar's events list (axe both themes, 16px); nothing on the whole
list; a school manager sees neither site badge, and only the calendar above the list.

## 19. Posts: board first, New board, Delete (Jason, 2026-12-02)

Announcements are called **posts** in the admin, on both planes: the menu, screens, buttons, the
approval queue, the dashboard and the emails to staff. The public site keeps its own words.
Internally the noun is `'post'` (was `'announcement'`). File and component names (`AnnouncementsView`,
`src/admin/Announcements/`) are unchanged.

| File                                                                    | Holds                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/Announcements/announcements.ts`                              | `newPostHref(board?)` → `/admin/new-post[?board=<id>]` (replaces `createPostHref`); `newPostStep(tree, asked)` → `headline` (board named and visible, or the only one) / `choose` (`refused` when a named board can't be opened; only folders with a board) / `none`; `checkNewBoard(input, tree)`; `canDeletePost({district, publishedDate, status, reviewState})` |
| `src/admin/Announcements/announcements-data.ts`                         | `viewerBoardTree(payload, user)` — site → folder → board AS THE VIEWER (a school sees only sites with folders)                                                                                                                                                                                                                                                      |
| `src/admin/SchoolPlane/NewPostView.tsx`                                 | `/admin/new-post`: headline step on one board (`#new-post-board` "Site · Folder → Board", Back to the board) or the GET form "Which board is it for?" (radios by site and folder, hidden `picked=1`, "Choose a board." when Next is pressed with none)                                                                                                              |
| `src/admin/Boards/new-board.ts`, `NewBoardView.tsx`, `NewBoardForm.tsx` | **REMOVED 2026-12-07** (Jason): boards are added from a folder's ⋯ in the Posts panel — `05-content-modules.md` §8. Was: `/admin/new-board[?site]`, district only: "Which site is it for?" (GET form), then folder radios + "A new folder" (name field), board name; REST creates the folder if new, then the board (ids sent as numbers), then opens the board     |
| `src/admin/Announcements/AnnouncementsView.tsx`                         | `?new=1` → redirect to `newPostHref`; "New post" (`#create-post`) links to the New post screen; "New board" + "Manage folders and boards", one per line; posts read with `_status` and `publishedDate` (the status column read "Draft" for live posts without `_status`); a Delete per row where `canDeletePost`                                                    |
| `src/admin/Announcements/DeletePost.tsx`                                | `DeletePostButton` (confirmation: "Delete this post?", live → "leaves the website now"; the server's refusal shown as a toast); `PostDeleteField` — the `postDelete` ui field at the foot of a post's form, shown when `docPermissions.delete` and `canDeletePost` over the form's values                                                                           |
| `src/admin/Nav/SiteFlyout.tsx`, `Nav.module.css`                        | board list starts with "New post" and (district) "New board"; a board's level: "← All boards" on its own line above "New post" (`flyoutBack`/`flyoutAction` are `display: block`)                                                                                                                                                                                   |
| `src/access/posts.ts`                                                   | `postsDeleteAccess`: district `true`; school manager `{ and: [tenant in theirs, publishedDate exists false, _status ≠ published] }`; system-sync/anonymous/no school `false`                                                                                                                                                                                        |
| `src/collections/hooks/post-hooks.ts`                                   | `schoolDeleteRefusal({everPublished, reviewState})`; `schoolDeletesOnlyNeverLive` (beforeDelete, school managers only): any published version, or latest draft `scheduled` → 403 with the reason                                                                                                                                                                    |

### Rules

- Nothing is created until a board is known. One board: no question.
- A school manager deletes their own school's post only if it was never live: never published (no
  `publishedDate`; no published version), not live, not approved for later. The access rule reads
  the main row; the hook reads the versions (an approval for later and a publish under a newer
  draft live only there).
- Payload's "Filter by Tenant" box was left as it was then; since 2026-12-16 the picked site is in its place
  (§14).

### Tests

- `tests/unit/admin/announcements.test.ts`, `new-board.test.ts`, `unit/access/posts.test.ts`,
  `unit/access/post-hooks.test.ts`
- `tests/integration/tenant-isolation.test.ts` — deleting a post: own never-live yes; own live, own
  once-live, own approved-for-later, another school's — no
- `tests/e2e/announcements.spec.ts` (board question, refused board, school row delete, district
  form delete), `boards-view.spec.ts` (New post on one board, the district's board question, New
  board in a new folder), `side-nav.spec.ts` (back link above New post), `admin-planes-axe.spec.ts`
  (both new screens)

## 20. A post's headline and words on one screen (Jason, 2026-12-02)

New post no longer asks for a headline on a screen of its own. Once the board is known, the
post's **own form** opens to create it: headline, words and everything else together, and the post
is created on its **first save** ("Send for approval" for a school manager, "Save Draft" or
"Publish" for the district). Nothing is saved before then.

| File                                                                  | Holds                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/SchoolPlane/NewPostView.tsx`                               | board known (`newPostStep` → `write`) → `OpenPostForm`; otherwise the board question as before                                                                                                                                                                                                |
| `src/admin/SchoolPlane/OpenPostForm.tsx`                              | sets Payload's tenant box to the board's site (`useTenantSelection().setTenant`), then `router.replace(createPostFormHref(board))`; a "Write the post" link meanwhile                                                                                                                         |
| `src/admin/Announcements/announcements.ts`                            | `createPostFormHref(board)` → `/admin/collections/posts/create?board=<id>`; `newPostStep`'s `headline` step is now `write`                                                                                                                                                                    |
| `src/access/posts.ts`                                                 | `postsCreateAccess`: a create naming no site is refused unless it is Payload's empty "may you create?" question (no data, or only `_status`) — `isPermissionProbe`                                                                                                                            |
| `src/collections/hooks/post-hooks.ts`                                 | `checkPostSlug` (blank allowed on create when there is a headline; `deriveSlugFromTitle` fills it); `boardFromCreateQuery` (the board field's default from `?board=`); `siteForNewPost` + `districtPostSiteFollowsBoard` (beforeValidate, district + create only: the site follows the board) |
| `src/collections/Posts.ts`                                            | slug `validate` → `checkPostSlug`; board `defaultValue` → `boardFromCreateQuery(req.query)`; `districtPostSiteFollowsBoard` after `deriveSlugFromTitle`                                                                                                                                       |
| `src/admin/SendForApproval/review-status.ts`, `ReviewStatusField.tsx` | `describeReview({ saved: false })` → "Not saved yet · It is saved when you send it for approval." (no document id yet)                                                                                                                                                                        |
| removed                                                               | `NewPostForm.tsx`, `checkNewPost`, `explainPostCreateError`, `boardById`                                                                                                                                                                                                                      |

### Why the tenant box is set first

The post form takes its site from the plugin's tenant box. With none chosen the plugin stops to ask
"Assign tenant"; with another site chosen the post would start there and `boardIsThisSchools` would
refuse it. A school manager's box always holds their one school.

### Rules

- A school manager may open the create form; every real create still names their own site, and an
  empty create can never succeed (proven in `tenant-isolation.test.ts`).
- The district's new post takes its board's site whatever site it was given; a school manager's
  site never moves.
- Sending with no words is stopped before anything is created (`sendRefusal`).

### Tests

- `tests/unit/access/posts.test.ts` (the empty question), `unit/access/post-hooks.test.ts`
  (`checkPostSlug`, `boardFromCreateQuery`, `siteForNewPost`), `unit/admin/announcements.test.ts`,
  `unit/admin/send-for-approval.test.ts`
- `tests/integration/tenant-isolation.test.ts` — no site or nothing at all: refused; the district's
  post on School B's board is School B's; a post started on the district's board is the district's
- `tests/e2e/support/write-post.ts` (`writeNewPost`) used by `announcements.spec.ts`,
  `boards-view.spec.ts`, `posts-routine.spec.ts`; `school-plane.spec.ts`, `admin-planes-axe.spec.ts`

### The post form's right column (Jason, 2026-12-02)

Sidebar order is field order in `src/collections/Posts.ts`: **Publish date and time**
(`publishedDate`, now day and time, five-minute steps) at the top, then Expires and Featured until
(district only), then **Tags, Summary and Image** (moved from the main column, both planes), then
the address, "Where this appears" and Approval. The main column keeps Title, Board, Body and
Visibility. The image field's config is the module-level `heroImage`, spread with
`position: 'sidebar'`.

### A post's address: folder, board, headline (Jason, 2026-12-02)

`/news/<folder>/<board>/<headline>`, e.g. `/news/district/news/picture-day`, stored in `slug` with
its "/" parts. Made ONCE, on create; a later change of headline or board leaves it. Existing
one-part slugs are untouched and keep working.

| File                                                                   | Holds                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/hooks/post-hooks.ts`                                  | `postAddressFor({folder, board, title})`; `slugifyPostAddress` (each part made address-safe, empty parts dropped); `derivePostAddress` (beforeValidate, in place of `deriveSlugFromTitle` for posts: typed → made safe; blank on create → from the board's folder and name); `nextFreeAddress` (numbers only the last part — `uniquePostSlug` uses it on create); `checkPostSlug` allows 1–3 parts |
| `src/app/(frontend)/sites/[hostname]/[locale]/news/[...slug]/page.tsx` | was `[slug]`: joins the parts and looks the post up by the whole slug                                                                                                                                                                                                                                                                                                                              |
| `tests/integration/post-address.test.ts`                               | made from folder/board/headline; numbered on the last part; kept when the headline changes; typed by hand; found by its whole address                                                                                                                                                                                                                                                              |

### Visibility and "Where this appears", side by side (Jason, 2026-12-02)

Under the body, one `row`: **Visibility** (both planes) on the left and **"Where this appears"**
(district only; scope labelled "Shared with") on the right, each half width. Layout only — the
fields' names and stored shape are unchanged. Their descriptions now say what each choice does
today: Staff only keeps a post off the website, lists, feeds and search until staff can sign in
with their district account; a feed on another site shows a post only when it is shared with that
site — naming its board in the feed is not enough.

Later the same day (Jason): the two explanations moved out of typed text into a **"?" beside each
label** — `src/admin/HelpTip/` (`HelpTip`: hover or focus shows it, a click or Enter keeps it open,
Escape or a click elsewhere closes it; `role="tooltip"`, the button's description while shown;
`LabelsWithTip`: Payload's `FieldLabel` or the group's `group-field__title` with the "?", set as
`admin.components.Label` with the text in `clientProps.tip`). The row carries `post-sharing`, a line
above it; the body carries `post-body`, which opens 480px tall and loses its "The post itself."
description (`src/app/(payload)/admin-post-form.css`).

And later again (Jason): the address field sits under the Title in the main column; Summary, Tags
and **Thumbnail** (the `heroImage` field, labelled so on the form) are each a folded `collapsible`
(`initCollapsed`, class `post-fold`, stacked with no space between — `admin-post-form.css`) after
the dates; the three dates lose their descriptions. Layout only: no stored shape changed.

## 21. All text at least 16px (Jason, 2026-12-02)

"All font need to be at least 16px" — the admin's two planes and the public site (it was 15px for
our own admin text from 2026-11-17).

| File                                      | Holds                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/(payload)/admin-text-size.css`   | imported last in the admin layout: `:root`/`body` at 16px with Payload's spacing unit `--base` pinned at 20px (so only the words grow); then every rule in `@payloadcms/ui` 3.93's stylesheet that set text under 16px (labels, card titles, collapsible toggles, pills, tags, select options, the date picker, error pills…), lifted to 16px. Unlayered, so it beats Payload's `payload-default` layer without `!important`. Re-check the list on a Payload bump |
| our admin CSS                             | every size under 16px raised (15px → 16px; `0.8125rem`/`0.875rem` → 16px). Admin `rem` sizes now read against a 16px root, so they grew by about a quarter                                                                                                                                                                                                                                                                                                        |
| `src/blocks/Calendar/Calendar.module.css` | the calendar's `0.875em` → `1em` (public)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `tests/e2e/support/text-size.ts`          | `textUnderMinimum(page)` — every visible element with its own text under 16px                                                                                                                                                                                                                                                                                                                                                                                     |
| `tests/e2e/text-size.spec.ts`             | 16 district screens, a post's and a page's form, 8 school screens and the public home and news pages: nothing under 16px                                                                                                                                                                                                                                                                                                                                          |

The older ≥15 checks in `side-nav`, `file-library`, `file-uses` and `doc-site-name` now say ≥16.

## 22. The post toolbar: Duplicate, Move, Delete (Jason, 2026-12-02)

At the foot of a saved post's form, bottom right, both planes: **Duplicate**, **Move** and
**Delete**, each an icon and a word (`src/admin/Announcements/PostToolbar.tsx`, `icons.tsx`,
`PostToolbar.module.css`; the `postToolbar` ui field, which replaced `postDelete`).

| Action    | How                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duplicate | `POST /api/posts/:id/duplicate?draft=true`, then the copy opens. Fields' `beforeDuplicate`: title → `cloneTitle` ("… (clone)"), slug → `cloneAddress` (`…-clone`, numbered by `uniquePostSlug` if taken), `publishedDate` and the three dates → null, review fields → null. A school manager's copy is their own never-live draft, so they may delete it. Access as for any create                                                                |
| Move      | a native `<dialog>`, portalled out of Payload's form (a dialog inside it would be a form within a form): the boards of the post's OWN site by folder (`boardTree`, read as the user), the current one marked. "Move here" updates the form's `board` field (`dispatchFields` + `setModified`) so it autosaves like any change — never a way round approval. The address stays (set once). Another site's board is refused by `boardIsThisSchools` |
| Delete    | `DeletePostButton` with the bin icon, only where `canDeletePost`                                                                                                                                                                                                                                                                                                                                                                                  |

Tests: `tests/integration/post-duplicate.test.ts` (copy: same words and board, "(clone)", `-clone`
address, no dates, a school may delete it; no duplicating another school's post; no moving to
another site's board); `tests/e2e/announcements.spec.ts` (toolbar on School B: axe, Move saves the
board, Duplicate opens the clone; district delete from the toolbar).

Also in this change: the school's "Note for the district" and Send for approval stay on one line in
the header (`send-for-approval.css`) — at 16px they had wrapped over Live Preview's device tabs.

## 23. Save controls at the bottom; toolbars fixed; Send for approval asks for a comment (Jason, 2026-12-02)

- **Only at the bottom.** On pages and posts, Payload's header slots `PublishButton` and
  `SaveDraftButton` are filled with `Empty` (`src/admin/SaveBar/Empty.tsx`); the same controls —
  `SendForApprovalButton` (Publish and its dialog, Send for approval, the approval-queue link) and
  `SchoolSaveDraftButton` (only before the first save, as Payload's header shows it) — are drawn by
  `SaveControls` (`#save-controls`, `src/admin/SaveBar/SaveControls.tsx`) at the end of the post
  toolbar and the district's page toolbar, and in `SaveBar` (`#save-bar`) for a school manager's
  page (the `saveBar` ui field) and for any document before its first save. Events keep theirs.
- **Fixed toolbars.** `src/app/(payload)/admin-toolbars.css`: `#post-toolbar`, `#page-toolbar` and
  `#save-bar` are `position: fixed` along the bottom of the window, from the side menu's edge
  (`--nav-width`, when `.template-default--nav-open` above 1024px) to the right edge; the form's
  columns get 112px of room underneath; Payload's button margin is removed inside them.
- **With Live Preview open (2026-12-08).** Payload's preview pane (`.live-preview-window`, sticky,
  the right 60%) painted over the bar's right end, hiding Page settings and Publish/Send — Payload
  isolates `.document-fields`, so the bar's own `z-index` could not lift it. `admin-toolbars.css`
  gives `.collection-edit__main` `position: relative; z-index: 1` when its wrapper holds an open
  preview and the form has a bar, and shortens the open pane by `4.25rem` so none of it sits behind
  the bar. That lift makes the column its own layer, which held the Page settings dialog under
  Payload's sticky `.doc-controls`; while the dialog is open (`[data-page-settings='open']`) the
  column rises to `z-index: 200`. The page toolbar's gear is now an icon only (`aria-label` and `title` "Page settings"),
  in the `.end` group just before the save controls. Tests: `live-preview.spec.ts` "Live Preview
  keeps …" (each button's centre is the button, not the pane; the stuck pane ends at the bar);
  `page-toolbar.spec.ts` (the gear has no text and sits beside Publish).
- **Send for approval only with a change (2026-12-08).** `hasChangeToSend`
  (`src/admin/SendForApproval/review-status.ts`, unit-tested) greys the button out as Publish's
  `nothingToPublish` does: active before the first save, after anything typed this visit (sticky,
  as autosave clears `modified`), on `editing` and `changes-requested`, and on a never-live page;
  greyed out on a live page with nothing pending and on `submitted`/`scheduled` until something is
  typed. A send counts as `submitted` until the page reloads. No extra text: the status line says
  which state it is. Tests: `send-for-approval.spec.ts` "only with a change".
  Greyed out, both it and Publish now look it: they carry Payload's own `btn--disabled` class with
  the `disabled` attribute, as Payload's `Button` does — the attribute alone left the dark fill and
  the pointer. `tests/e2e/support/button-look.ts` measures it (cursor, fill ≥ 3:1 from active) in
  `send-for-approval.spec.ts` and `page-publish.spec.ts`.
- **Send for approval asks for a comment.** `SendButton` opens a native `<dialog>` in the Publish
  dialog's styles: "Comment for the district" (optional; sent as `changeComment`), then **Send for
  approval** (`#send-for-approval-confirm`) or Cancel. A post with no words is refused before the
  dialog opens. The note box beside the button is gone. Header CSS keyed to the send button now looks
  anywhere on the screen (`body:has(#action-send-for-approval)`).
- Tests: `tests/e2e/support/write-post.ts` `sendForApproval(page, comment?)`; save-button lookups
  read `#save-controls`; `send-for-approval.spec.ts` asserts no Publish or Send in the header;
  `publish-comments.spec.ts` sends a comment through the dialog.

## 24. Every file is in a folder (Jason, 2026-12-07)

"A folder must be selected before adding a file." A file's `folder` is required on every route.

- `folderProblems` (`src/lib/resources.ts`) runs in the collection's `beforeValidate` (`checkFile`)
  with rule 7, so REST, GraphQL, the admin and the Local API with access overridden all refuse a
  file with no folder: "Choose a folder for this file." The field is `required: true`, so the
  admin marks it and the column is NOT NULL.
- Loose files from before: `pnpm files:file-loose` (`scripts/file-loose-files.ts`) files them,
  per site, in its top-level "General" folder, made when missing (`planLooseFiles`, pure).
  Idempotent. **Run it before the NOT NULL schema reaches a database** (dev push or a production
  migration), or the schema cannot be applied. Run on `dd2_dev` 2026-12-07 (4 files, 3 new
  "General" folders).
- Upload (`/admin/upload-file`) is now BOTH planes' (Payload's create screen asks the folder last,
  in its sidebar; it still exists and keeps every rule). Order: the site (district: a `<select>`
  of every site, `librarySites`), then **"Which folder?"** — the site's folders or "A new folder…",
  named in the form and made (POST `resource-folders`, top level) before the file goes in it —
  then the file and what its kind needs. `?site=` and `?folder=` start it on both.
  `checkUpload` returns `newFolder`; the done message names the folder. The library's and the
  Files list's "Upload a file" go here for the district too.

| File                                                              | Holds                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------------- |
| `src/lib/resources.ts`                                            | `folderProblems`, `GENERAL_FOLDER`, `planLooseFiles`                |
| `src/collections/Resources.ts`                                    | `checkFile` adds `folderProblems`; `folder` `required`              |
| `scripts/file-loose-files.ts`                                     | the filing (`pnpm files:file-loose`)                                |
| `src/admin/SchoolPlane/upload-file.ts`                            | `checkUpload`: folder required, `new` + `newFolder`, "site" wording |
| `src/admin/SchoolPlane/UploadFileView.tsx`, `UploadFileForm.tsx`  | both planes; site → folder → file; `startSite` / `startFolder`      |
| `src/admin/Resources/FileLibraryView.tsx`, `UploadFileButton.tsx` | "Upload a file" → `/admin/upload-file` on both planes               |

Tests: `tests/unit/lib/resources.test.ts` (`folderProblems`, `planLooseFiles`),
`tests/unit/admin/upload-file.test.ts`; `tests/integration/resources.test.ts` (refused on every
route, and when taken out later). Fixtures: `Fixtures.fileFolders` (a "General" per site,
`tests/helpers/payload.ts`); e2e `support/file-folder.ts` (`fileFolderFor`, `withFileFolder`).
`school-upload.spec.ts` (folder first, a new folder, the district from `?site&folder`),
`resources.spec.ts` (Payload's screen asks for the folder).

## 25. Files works like Posts: the Files panel (Jason, 2026-12-07)

"When files are selected the screen should show n files across all folders ordered by date
created. When a folder is selected from the drawer menu n files from that folder should be shown
in the screen."

**The panel** (`SiteFlyout`, kind `files`):

- Opens on **All Files** (a link to `/admin/file-library`) and **Folders** (a button). Opened while
  a folder's files are on the screen, or by the library's "Choose a folder" (`OpenPanelButton`
  `atFolders` → `OPEN_PANEL_EVENT` detail `{ kind: 'files', atFolders: true }`), it opens on
  Folders. "Files" goes back a level.
- **Folders** (`FilesPanel`): **every** site under its name — one with no folders too, "No
  folders yet." (`foldersBySite`) — each site with its own **⋯** (Jason, 2026-12-07: "each top
  level Add a folder should be within a ⋯ menu for that tenant") offering **Add a folder**, at the
  top of that site, with no site to choose. Then its folders, nested. A folder is a link to
  `/admin/file-library?folder=<id>` (`folderFilesHref`); the current one is `aria-current`.
- Each folder's **⋯** opens a native `<dialog>` (`PanelDialog`, shared with the Boards panel):
  **Add a folder** (inside it) · **Settings** (name, and "Where it sits": the top of the site or
  inside any of its folders but itself and those inside it, `parentChoices`) · **Delete**. No
  "Upload a file here". School managers get the same ⋯ on their own school's folders.
- **Delete** counts the folder's files over REST when it opens; with files or folders inside it
  says so and offers only Close; empty, it asks, then `DELETE /api/resource-folders/<id>`. Deleting
  the folder on screen goes to All Files.
- Writes go over REST as the user; `checkFileFolder` (pure) answers first in the dialog's words:
  a site, a name, not the same name (any case) as a folder beside it, inside a folder of the
  same site, never inside itself. After a write the panel reads its list again and the screen
  refreshes.
- After a write the panel reads its level again **keeping the list on screen** (`reload` in
  `SiteFlyout`, the Boards panel's too), so focus can go back to the ⋯ that opened the dialog.
- **Docked:** All Files or a folder keeps the panel beside the library (`onStay`), as a board
  beside the Posts screen: `ActionMenuLinks` docks each panel beside its own screen
  (`DOCKS_BESIDE`: `boards` → the Posts screen, `files` → the library).

**The library screen** (`FileLibraryView`):

- No folders column. The heading is **All Files** or the folder's path, then the count
  (`#library-count`, "1 file" / "n files"), then the files, **newest first** (`-createdAt`), 50 a
  page. Search and kind still narrow either.
- **All Files:** the district's spans every site (`site: null` in `listLibraryFolders`,
  `listLibraryFiles`, `getLibraryFile`; access still decides), each row naming its folder and
  site; a school manager's is their school's. `?site=` alone narrows it to one site.
- **A folder** brings its own site (`LibraryFolder.site`); the site is named under the heading
  (`#library-site`).
- **Upload a file** is a button that opens a **pop-up** (Jason, 2026-12-07: "a modal instead of a
  page"): `UploadFileDialog`, a native `<dialog>` holding `UploadFileForm` (site, folder, file),
  started on the folder showing. Each upload calls `onUploaded` → `router.refresh()`, so the list
  behind it shows the file; Close returns focus to the button. `/admin/upload-file` stays for the
  start screen's card and Payload's Files list.
- An open file's "Move to" offers only its own site's folders.

**The server** (`src/collections/hooks/file-folder.ts`, on `ResourceFolders`):

- `refuseDeletingFileFolderInUse` (`beforeDelete`): a folder holding files or folders is refused
  on every route, access overridden included — 409, "This folder has 1 file and 2 folders inside
  it. Move or delete them first." Skipped while a site is deleted (`isDeletingSite`), when its
  folders go in no particular order.
- `relabelFoldersInside` (`afterChange`): a folder renamed or moved saves the folders inside it
  again, so their stored `label` paths follow, all the way down.

| File                                                         | Holds                                                         |
| ------------------------------------------------------------ | ------------------------------------------------------------- |
| `src/admin/Nav/FilesPanel.tsx`                               | the Folders level: list, ⋯ dialogs                            |
| `src/admin/Nav/PanelDialog.tsx`                              | `Dialog`, `messageOf`, `asId` (Boards and Files panels)       |
| `src/admin/Nav/SiteFlyout.tsx`, `site-flyout.ts`             | All Files / Folders; `folderFilesHref`, `flatFolders`         |
| `src/admin/Nav/ActionMenuLinks.tsx`, `OpenPanelButton.tsx`   | `DOCKS_BESIDE`; `atFolders`                                   |
| `src/admin/Resources/file-library.ts`                        | `checkFileFolder`, `parentChoices`, `FlatFolder`              |
| `src/admin/Resources/library-data.ts`, `FileLibraryView.tsx` | `site: null` reads, `-createdAt`, `LibraryRow.site`; the view |
| `src/admin/Resources/UploadFileDialog.tsx`                   | the upload pop-up (`UploadFileForm` gains `onUploaded`)       |
| `src/collections/hooks/file-folder.ts`, `ResourceFolders.ts` | delete refusal; paths follow                                  |

Tests: `tests/unit/admin/file-library.test.ts` (`checkFileFolder`, `parentChoices`),
`tests/unit/admin/site-flyout.test.ts` (`folderFilesHref`, `flatFolders`);
`tests/integration/file-folder-delete.test.ts` (refused with a file, a folder or both, for a school
manager too, access overridden too; an empty one goes; paths follow a rename and a move),
`tests/integration/file-library.test.ts` (All Files: every site's newest first with its site; a
school manager asking for every site gets their own), `tests/integration/tenant-delete.test.ts`
(a site with a folder inside a folder still goes); `tests/e2e/file-folders.spec.ts` (the ⋯ menus
and every dialog, district and school manager, a new site's first folder from its ⋯, axe),
`tests/e2e/file-library.spec.ts` (All Files across sites, Choose a folder, a folder's files with
the panel docked, the upload pop-up refreshing the list), `tests/e2e/side-nav.spec.ts`.

## 26. A post shows its words or sends readers to a page (Jason, 2026-12-08)

Decided: a page on the post's **own site** only; **anyone** may choose it, a school's choice going
for approval like the rest of the post; the words are **not needed** while it sends readers on.

| File                                                | Does                                                                                                                                                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/collections/Posts.ts`                          | `linkMode` radio "What readers see" (`none` "This post's words" / `redirect` "A page on this site"), `linkTarget` relationship to `pages` (shown on `redirect`); `body` hidden on `redirect` (its words kept). Both open to school managers |
| `src/collections/hooks/post-hooks.ts`               | `postNeedsWords`: on `redirect`, send/publish needs `linkTarget` (`NEEDS_PAGE`, on `linkTarget`) and no words. `postLinkTargetIsThisSites` (beforeValidate): the page is this site's and not itself linked (`validateLinkTarget`)           |
| `src/admin/SendForApproval/review-status.ts`        | `NEEDS_PAGE`; `sendRefusal(collection, body, { mode, target })` stops the send before the dialog                                                                                                                                            |
| `src/content/post-mapper.ts`, `types.ts`            | `Post.sendsReadersTo?: { path }` — present only on `redirect`; the page's path from the home site's paths, or null when not live                                                                                                            |
| `src/app/(frontend)/…/news/[...slug]/page.tsx`      | `redirect()` (307) to the page in the visitor's locale; `notFound()` when the page is not live; no metadata                                                                                                                                 |
| `src/content/posts.ts`                              | `listPostPaths` leaves redirecting posts out of the sitemap. Feeds keep linking to the post's own address, which sends readers on                                                                                                           |
| `src/admin/Approvals/page-diff.ts`, `queue-data.ts` | "Sends readers to" row, named by the page's title (`linkTarget` titles read with pages' parents); blank when the post shows its words                                                                                                       |

Tests: `tests/unit/access/post-hooks.test.ts`, `tests/unit/admin/send-for-approval.test.ts`,
`tests/unit/post-mapper.test.ts`, `tests/unit/admin/page-diff.test.ts`;
`tests/integration/post-redirect.test.ts` (another site's page refused for both roles, a school's
send with no page refused on `linkTarget`, the address and the sitemap); `tests/e2e/post-redirect.spec.ts`
(the form, the send refusal, axe on both fields, the 307).

## 27. The dashboard icon resets "Filter by Tenant" (Jason, 2026-12-08)

**Reworked 2026-12-16** for the picked site (§14): the icon clears our own cookie as it is clicked.

`src/admin/Nav/DashboardNavLink.tsx`: on click, the multi-tenant plugin's
`useTenantSelection().setTenant({ id: undefined, refresh: current })` — the plugin's own reset,
which deletes its `payload-tenant` cookie, so the dashboard and every screen after it list all
sites. Only when the user has more than one site to choose from and one is chosen: a school
manager's one site stays (the plugin would re-choose it and refresh). The click only asks
(`resetAsked`, module-level); the reset runs on arrival at `/admin`, with a refresh — from an open
page or post the plugin's `TenantField` puts the select back on the document's site whenever the
selection changes while its form is on screen. Already on the dashboard, it runs at once. Tests: `tests/e2e/dashboard-nav.spec.ts` (district: cleared from a list screen and
from the dashboard itself, chosen in the select, and from an open page and post — the select shows no
site and the cookie is gone; school: their site stays chosen).

## 28. Menus, Colors, Site settings ask "Which site?" (Jason, 2026-12-09)

**Changed 2026-12-16** by Site settings and the picked site (§14): asked only when no site is picked.

Each is one record per site (plugin `isGlobal`). Opened from "Everything else → Site" or the
Dashboard, the plugin reloaded onto whichever site the tenant box held — or the first site. Now
each asks which site first, in the admin's frame, and opens that site's record in place. "Filter by
Tenant" stays (Jason: keep it unless it is no longer needed at all).

| File                                       | Does                                                                                                                                                                                                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/admin/SiteRecords/site-records.ts`    | PURE: `SITE_RECORDS` (menus → `navigation`, settings → `settings`; colors joined settings 2026-12-10, and `/admin/collections/theme` still redirects to its chooser), `recordKindFrom`, `chooseSiteHref`, `recordHref` (a site's record, or `/create`), `SITE_RECORD_REDIRECTS`, `siteRecordRows` |
| `src/admin/admin-redirects.ts`             | `ADMIN_REDIRECTS` — every admin address that goes straight to a DD2 screen: the three below, and "Translations" (the `translation-overrides` list and any record) → `/admin/translations`, so no Payload list view starts and is thrown away (it looked like a second load on the dev server)     |
| `next.config.mjs` `redirects()`            | the three LIST addresses → `/admin/choose-site?for=…` (307) — the side menu's links, the Dashboard's cards, a record's breadcrumb. Kept equal to `ADMIN_REDIRECTS` by a unit test                                                                                                                 |
| `src/admin/SiteRecords/ChooseSiteView.tsx` | `/admin/choose-site` (registered view), in `inPayloadFrame`; district only, unknown `for` → home; every site (`siteChoices`: district first, A–Z), read as the user; "— not set up yet" for a site with no record                                                                                 |
| `src/admin/SiteRecords/SiteRecordLink.tsx` | a `Link` whose click first sets the plugin's tenant (`useTenantSelection().setTenant({ id, refresh: false })`) — so the plugin's `GlobalViewRedirect` keeps the record opened. The id is passed as a NUMBER: the plugin matches with `===`, and a string falls back to the first site             |

### Tests

`tests/unit/admin/site-records.test.ts` (kinds, addresses, rows, and `next.config.mjs` equal to
`SITE_RECORD_REDIRECTS`); `tests/e2e/site-chooser.spec.ts` (each list address asks, in the frame,
axe; School A then School B each open their own menus and stay; unknown `for` → home; a school
manager is sent home).

## 29. Hero photos and Quick tiles — Bold Plus step 4 (Jason, 2026-12-14)

The home page's top in the adopted Bold Plus design: up to five hero photos clicked through, and
icon tiles overlapping them. Decided 2026-12-14: hero first; the words band stays, optional;
schools may use Quick tiles; the five detail rules (shadow and lift only on tappable things, larger
radius for tiles, sentence-case date badges, no middle-dot joins, an arrow only where a link goes
somewhere new).

| Piece                                                  | Does                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `heroBlock` (`src/collections/blocks/index.ts`)        | "First photo" (`image`, required) + **More photos** (`morePhotos`, array of library images, max 4). Additive: existing heroes keep their photo                                                                                                                                                                                              |
| `toHero` (`src/content/blocks.ts`)                     | `images`: the first, then the more photos in order, gone ones skipped, five at most; no first photo → dropped                                                                                                                                                                                                                               |
| `resolvePageBlocks`                                    | each photo through `getImageAsset`; a gone one skipped, none left → the hero goes                                                                                                                                                                                                                                                           |
| `Hero` + `HeroPhotos` (`src/blocks/Hero/`)             | one photo: just the photo. More: a client carousel (`aria-roledescription="carousel"`, named "Photos"), previous/next round, nothing automatic (2.2.2), a polite "Photo n of N"; hidden photos `hidden` + lazy. `lead`: edge to edge, square, taller                                                                                        |
| `quickTilesBlock` → `toQuickTiles` → `QuickTilesBlock` | name for screen readers (default "Quick links"), 1–8 tiles of words + link (`linkFields`) + new tab + icon (radio of `TILE_ICONS`, unknown → `link`); a tile with no words or nowhere to go is left out                                                                                                                                     |
| `QuickTiles` (`src/blocks/QuickTiles/`)                | a `nav` landmark of links; lucide icons, `aria-hidden`; card shadow + 3px lift on hover (off under reduced motion), `--radius-md`; by the room they have (container queries): narrow one to a row, words beside the icon; from 40rem two; from 56rem four (three for 3, 5 or 6 tiles); outside the lead as wide as a four-across staff list |
| `leadOf` + `HomeLead` (`src/blocks/HomeLead/`)         | PURE `leadOf(isHome, blocks)`: the home page opening with a hero → lead (+ quick tiles straight after); `HomeLead` overlaps the tiles 2.5rem (3.5rem from 40rem) when the hero has no words                                                                                                                                                 |
| Live Preview (`admin-preview/pages/[id]`)              | the same lead, from `PagePreview.isHome` (the top-level page slugged "home")                                                                                                                                                                                                                                                                |
| page template (`[[...segments]]/page.tsx`)             | with a lead: `[data-lead]` first in `<main>` (its top padding drops, `globals.css`), the `h1` visually hidden and the SITE'S NAME, not the page title (Jason, 2026-12-14), the rest in the column                                                                                                                                           |
| `SCHOOL_BLOCKS`                                        | + `quickTiles` (Jason, 2026-12-14); the Hero stays the district's                                                                                                                                                                                                                                                                           |
| file uses (`src/lib/file-uses.ts`)                     | a hero's more photos count as the hero                                                                                                                                                                                                                                                                                                      |
| translation (`tree.ts`) / queue (`page-diff.ts`)       | each photo's alt text and each tile's words translated; the queue calls it "Quick tiles"                                                                                                                                                                                                                                                    |

**The home page's tiles in the phone menu (Jason, 2026-12-14).** On every page, the open phone menu
shows the home page's FIRST Quick tiles section first — two to a row, icon above the words (`Tiles`
`variant="menu"`, `src/components/Tiles/`, shared with the section). `homeTilesOf` (PURE, beside
`leadOf`) picks it; `SiteFrame` reads the published home page (`getPageByPath(ctx, '/')`) and
`translateQuickTiles` puts it in the visitor's language (English while the home page is flagged for
review); Live Preview of the home page hands its DRAFT's tiles instead (`SiteFrame` `menuTiles`).
On phones only (below 48rem) the menu shows them and that section leaves the home page; from a tablet up they stay on the page and the menu leaves them out (Jason, 2026-12-14) (`QuickTiles` `inMenu`,
`HomeLead` `tilesInMenu`, `BlockList` `menuTilesId`). Desktop tiles are never wider than
`--measure-wide`.

New UI words: `photos`, `previousPhoto`, `nextPhoto`, `photoOf`. `VisuallyHidden` takes `as="div"`
for block content. Tests: `tests/unit/blocks.test.ts` (hero photos, quick tiles),
`tests/unit/blocks/home-lead.test.ts`, `tests/unit/access/school-layout.test.ts`,
`tests/unit/lib/file-uses.test.ts`, `tests/unit/translation/tree.test.ts`,
`tests/integration/image-blocks.test.ts`; stories `Blocks/Hero` (Photos, Lead), `Blocks/QuickTiles`,
`Blocks/HomeLead` under the component axe gate.

## 30. The events row — Bold Plus step 4 (Jason, 2026-12-14)

A third way to show a **Calendar** section: **"A row of the next events, a few at a time"**
(`display: 'row'`). The same calendars and "How many events" as the list; no filter.

| Piece                                               | Does                                                                                                                                                                                                                                                        |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `calendarBlock` (`src/collections/blocks/index.ts`) | `display` gains `row`; a **Full calendar link** collapsible (`linkFields`, optional) shown only for a row                                                                                                                                                   |
| `toCalendar` (`src/content/blocks.ts`)              | `display` list / grid / row; `fullCalendarHref` from the link (a page's current path, or an address), else null                                                                                                                                             |
| `toEventOccurrences` (`src/lib/event-format.ts`)    | every occurrence gains `badge: { month, day }` — `Intl` short month in sentence case ("Dec"; "Dic" in Spanish) and the day, from the LOCAL start date                                                                                                       |
| `resolveCalendar` (`src/content/resolve-blocks.ts`) | a row: the next `limit` occurrences across its calendars, earliest first; none → dropped; carries `fullCalendarHref`                                                                                                                                        |
| `Calendar` → `RowView` / `RowEvent`                 | a region named by the heading, "Full calendar" beside it; each event: badge (`aria-hidden`; the whole date is read), title (a button to the grid's dialog when it has notes), time and place on their own lines; several whole days show their run of dates |
| `EventRow` (client)                                 | 1 / 3 / 4 at a time by width (`matchMedia`; 3 on the server); **Earlier at the row's start, Later at its end** (Jason), disabled at the ends; a polite "Showing events 1 to 3 of 9"; never sideways scrolling                                               |

Detail rules: events are information — flat on `--color-page`, `--radius-sm`; badge sentence case;
time and place on separate lines. The row is as wide as a four-across staff list. New UI words:
`earlierEvents`, `laterEvents`, `showingEvents`, `fullCalendar`. Tests:
`tests/unit/lib/event-format.test.ts` (badge), `tests/unit/blocks.test.ts` (row + link),
`tests/integration/events.test.ts` (row resolution), `tests/e2e/calendar.spec.ts` (paging, link,
dialog); stories `Blocks/Calendar` Row and RowShort under the axe gate.

## 31. News as a lead story — Bold Plus step 4 (Jason, 2026-12-14)

A **News feed** section gains **Layout**: "A list" (as before) or **"A lead story, with two beside
it"** (`layout: 'lead'`; `toFeed` maps anything else to `list`; `resolveFeed` passes it through).

`LeadNews` (`src/blocks/NewsFeed/`) draws the first post large — picture (16:9, empty alt: the
headline names it), date, headline (`Heading size="xl"`), summary — and the next two stacked beside
it, in the centred 1200px column (`--measure-narrow`), "More news" beside the heading. Narrow first
by its own room (a container query): the lead alone and a full-width More news button with an arrow
(it goes somewhere new — detail rule 5); from 48rem the side stories and the heading's link. Flat
cards on `--color-page`, `--radius-md` (rule 1). A lead story always shows a post's picture when it has
one (Jason, 2026-12-14: "I don't see the images populating"); the "Picture" box governs only a list. Headlines sit one level below the section heading, as `NewsList`'s. Tests:
`tests/unit/blocks.test.ts` (layout); stories `Blocks/NewsFeed` LeadStory and
LeadStoryWithoutPictures under the axe gate.

## 32. The Principal's message — Bold Plus step 4 (Jason, 2026-12-14)

A new section meant to STAND OUT ("not like the school leaders section"): a band in the school's
color with a photo showing through it. Schools may use it (Jason, 2026-12-14).

| Piece                                                       | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `principalMessageBlock` (`src/collections/blocks/index.ts`) | heading (empty → "A message from our principal"), message (textarea, paragraphs by blank lines, required), photo behind (library image, optional), optional button (`linkFields` + words + new tab)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `toPrincipalMessage` (`src/content/blocks.ts`)              | paragraphs trimmed, none → dropped; the button needs address and words                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `resolvePageBlocks`                                         | the photo via `getImageAsset`; the principal = the FEATURED leader of the school's approved administrators (`listSchoolLeaders`) — never typed in (Jason), none → the message alone                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `brandFillTokens` → `--brand-overlay`                       | the school's color 80% see-through (`#rrggbbcc`), deepened in 2% steps only as far as WHITE text reads 4.5:1 over any photo (Jason: "text should be white") — navy and maroon unchanged, #1e891e → #166516. `toThemeStylesheet` admits this one 8-digit value; the navy default is `--palette-navy-700-overlay`                                                                                                                                                                                                                                                                                                                                                                                    |
| `PrincipalMessage` (`src/blocks/PrincipalMessage/`)         | a region named by its heading; on a wide screen (64rem+) about 65% of the screen set to the inline start at the page gutter (Jason), narrower screens the column's width; photo (`alt=""`; 40% of the width, its own shape, toward the inline end and partly past it — Jason: "60% smaller and off-center"; its edges faded by a radial mask so a logo's white box melts in) under a `::before` veil of `--brand-overlay`, on the dark ink (`--color-text`) so the band is a deep shade (Jason: "darker"); white words; portrait without a border (`alt=""`, the name is written) above the words, beside them from 48rem (container query); a white button, its words the veil's color over white |

Also: `SCHOOL_BLOCKS` + `principalMessage`; file uses count its photo ("Principal's message");
translation covers heading, paragraphs and button words (names are names); the queue calls it
"Principal's message". Tests: `tests/unit/theme.test.ts` (the overlay guarantee over a sweep of
colors, the stylesheet, the default), `tests/unit/blocks.test.ts`, `tests/unit/access/school-layout.test.ts`,
`tests/unit/lib/file-uses.test.ts`, `tests/integration/content-layer.test.ts` (this school's principal,
none for another); stories `Blocks/PrincipalMessage` under the axe gate.

## 33. The Board of Trustees card and the School card — Bold Plus step 4 (Jason, 2026-12-15)

Two sections with one look (`InfoCard`, `src/components/InfoCard/`: heading, one labeled fact, links;
flat on `--color-page`). The links' words are `UI_STRINGS`.

**Board of Trustees card** — the DISTRICT's (not in `SCHOOL_BLOCKS`).

- `boardCardBlock` — heading (empty → "Board of Trustees"), a calendar of the site's own, and three
  links — Agendas and minutes, Board members, Watch meetings — each nothing, a page, or an address.
- `toBoardCard` — a dead or unsafe link dropped; no calendar and no links → no section.
- `resolvePageBlocks` — the next meeting is the calendar's next event from today, at most a year
  ahead (`listEventOccurrences`); none → the links alone; no links either → the card goes.
- `rehomeBlocks` gives its paths the district's address on a reused page — as it does the Hero's
  button, each Quick tile, and the links of whatever is inside Columns (2026-12-15).

**School card** — in `SCHOOL_BLOCKS`: a school places it, the district keeps what it says.

- `settings.schoolCard` — the Contact us, Report an absence and Enroll links (`linkFields`, owner
  `settings`). The office hours are the site's contact information's (`docs/phases/04` §22).
- `schoolCardBlock` — a heading only (empty → "Main office").
- `getSchoolCard` (`src/content/settings.ts`) → `toSchoolCardLinks` (`src/content/school-card.ts`) — this
  site's row only; a page link by its current path, in the visitor's language; nothing filled in →
  no card.

**Beside the message** — `BlockList` wraps a Leader's message with either card STRAIGHT AFTER it in
`data-beside`: one above the other, side by side from 64rem (not inside a Columns column).

Tests: `tests/unit/blocks.test.ts`, `tests/unit/school-card.test.ts`,
`tests/unit/components/blocks.test.tsx` (pairing), `tests/unit/access/school-layout.test.ts`,
`tests/unit/rehome-links.test.ts`, `tests/integration/events.test.ts` (the next meeting),
`tests/integration/content-layer.test.ts` (this site's details only); stories `Blocks/BoardCard`,
`Blocks/SchoolCard`, `Components/InfoCard` under the axe gate.

## 34. The Leader's message — the superintendent's too (Jason, 2026-12-15)

§32's section, renamed in the editor, the queue and the file uses. Its slug stays
`principalMessage`: that is how pages store it.

- `LEADER_TITLES` + Superintendent (`src/lib/school-leaders.ts`); `LeaderTitleField` offers it to the
  district only (`titlesOffered`).
- `leadTitleOf` — who leads a site: the superintendent on the district's, the principal on a school's.
  `toSchoolLeaders` marks that person `featured`, from `ctx.tenant.type`.
- `resolvePageBlocks` gives the section `leader` (from the site's own approved list) and `leads` (the
  site's type), which picks the default heading: "A message from our superintendent" / "principal".

Tests: `tests/unit/admin/leaders-diff.test.ts`, `tests/unit/content/school-leaders.test.ts`,
`tests/unit/components/blocks.test.tsx`, `tests/integration/content-layer.test.ts`; stories
`Blocks/LeaderMessage`.

The photo behind sits wholly inside the band (Jason, 2026-12-15), no longer partly past its edge (§32).

## 35. The numbers band — Bold Plus step 4 (Jason, 2026-12-15)

In `SCHOOL_BLOCKS`: a school places it and chooses its photo; the district keeps the figures.

- `settings.figures` — up to eight: the number as typed ("26,000", "$41 million"), its words, an icon
  (`FIGURE_ICONS`, or none), chosen by picture and topic (`FigureIconField`, `FIGURE_ICON_GROUPS`).
- `numbersBandBlock` — heading (empty → "By the numbers") and a library photo, optional.
- `getFigures` (`src/content/settings.ts`) → `toFigures` (`src/content/figures.ts`) — this site's row
  only; a figure without its number or its words dropped; none → no band.
- `NumbersBand` (`src/blocks/NumbersBand/`) — edge to edge, white words; the photo covers the band under
  `--brand-overlay`. In a Columns column, a rounded panel. `globals.css` clips `main` sideways and, when
  the band is last, closes the gap above the footer (`data-full-band`).
- `SiteIcon` (`src/components/SiteIcon/`) — the tiles' icons and the figures', one set.
- File uses count its photo; translation covers the heading, the words, and a number only when it
  has letters in it.

Tests: `tests/unit/figures.test.ts`, `tests/unit/blocks.test.ts`, `tests/unit/lib/file-uses.test.ts`,
`tests/unit/translation/tree.test.ts`, `tests/unit/access/school-layout.test.ts`,
`tests/integration/content-layer.test.ts`; stories `Blocks/NumbersBand` under the axe gate.

## 36. A section's width and height (Jason, 2026-12-15)

| Section          | Width (first is the default, the design's own) | Height               |
| ---------------- | ---------------------------------------------- | -------------------- |
| Hero             | Standard, Contained, Full width                | Small, Medium, Large |
| Leader's message | Standard, Contained, Full width                | —                    |
| Numbers band     | Full width, Contained                          | Small, Medium, Large |
| Quick tiles      | Contained, Full width                          | —                    |
| Calendar (row)   | Contained, Full width                          | —                    |

- `widthField`, `heightField` (`src/collections/fields/section-look.ts`) — radios; a database default
  fills rows saved earlier. No access of their own: a school may choose on the sections it may edit
  (`SCHOOL_BLOCKS`), so not on the Hero or the Calendar.
- `widthOf`, `heightOf` (`src/lib/section-look.ts`) — the mapper passes a choice on only when it
  differs from the design.
- Full width — the Hero, Leader's message and Numbers band go to the screen's edges
  (`data-full-band`); Quick tiles and the events row keep `--page-gutter`. At full width the Quick
  tiles go on one row if they fit.
- A full-width Leader's message is not paired with a card after it; a contained one is, the two
  together at `--measure-wide` (`BlockList`).
- Height — the Hero's photos; the Numbers band's least height.
- The approval queue names a width or height that changed (`lookChanges`).

Tests: `tests/unit/blocks.test.ts`, `tests/unit/admin/layout-diff.test.ts`,
`tests/unit/components/blocks.test.tsx`; stories under `Blocks/HomeLead`, `Blocks/LeaderMessage`,
`Blocks/NumbersBand`, `Blocks/QuickTiles`, `Blocks/Calendar`.

## 37. The meeting sections (Jason, 2026-12-15)

Two sections for an SIC, PTA or committee page. The DISTRICT's: neither is in `SCHOOL_BLOCKS`. What they
show, a site keeps through its Meetings form (`04`, site task forms — meetings).

- **Meeting dates** (`meetingDates`) — the dates to come of one type, soonest first. None → no section.
- **Meetings** (`meetings`) — a panel a meeting, in calendar order, opening to Agenda and Minutes tabs; one
  not approved yet says "Not posted yet." This school year's (from July 1), older ones behind "Show
  earlier meetings". A meeting to come appears once its agenda is approved.
- `meetingTypeFields` — SIC or PTA on a school's page, a district type on the district's, checked on
  save against the page's site.
- `listSiteMeetings` (`src/content/meetings.ts`) — this site's meetings of the type, with the APPROVED
  agenda and minutes only. `datesToCome`, `meetingsToShow`, `schoolYearStart` (`src/lib/meetings.ts`).
- `MeetingTabs` — the ARIA tabs pattern; without a script, both texts are shown one after the other.

Tests: `tests/unit/lib/meetings.test.ts`, `tests/unit/blocks.test.ts`,
`tests/unit/components/blocks.test.tsx`, `tests/unit/access/school-layout.test.ts`,
`tests/integration/content-layer.test.ts`; stories `Blocks/MeetingDates`, `Blocks/Meetings`.
