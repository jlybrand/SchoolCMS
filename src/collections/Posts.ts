import type { CollectionConfig, Field } from 'payload'
import { textFilesAreThisSites } from '@/collections/hooks/text-images'

import {
  postsCreateAccess,
  postsDeleteAccess,
  postsReadAccess,
  postsReadVersionsAccess,
  postsUpdateAccess,
} from '@/access/posts'
import { districtOnlyField } from '@/access/tenant-scoped'
import type { AuthUser } from '@/access/types'
import { documentReviewField } from '@/admin/Approvals/document-review-field'
import { changeCommentField } from '@/collections/fields/change-comment'
import { libraryImageField } from '@/collections/fields/library-image'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'
import { makeApproveEndpoint } from '@/collections/endpoints/approve'
import { auditChange, auditDelete } from '@/collections/hooks/audit'
import { autoApprovePost } from '@/collections/hooks/auto-approve'
import {
  makeNotifyReviewOutcome,
  schoolOf,
  sendWithPayload,
  userEmail,
} from '@/collections/hooks/notify-review-outcome'
import { revalidatePost } from '@/collections/hooks/revalidate-on-publish'
import { postPath } from '@/lib/post-url'
import { restoreIsDistrictOnly } from '@/collections/hooks/page-history'
import {
  boardFromCreateQuery,
  cloneAddress,
  cloneTitle,
  boardIsThisSchools,
  checkPostSlug,
  derivePostAddress,
  districtPostSiteFollowsBoard,
  postLinkTargetIsThisSites,
  postNeedsWordsHook,
  schoolDeletesOnlyNeverLive,
  stampPublishedDateHook,
  uniquePostSlug,
} from '@/collections/hooks/post-hooks'
import { postDatesHook } from '@/collections/hooks/scheduled-dates'
import { contributorPostGate } from '@/collections/hooks/contributor-posts'
import { publishGate } from '@/collections/hooks/publish-gate'
import { applyReviewState } from '@/collections/hooks/review-state'
import { SYNDICATION_SCOPES } from '@/content/syndication'
import { SCHEDULE_STEP_MINUTES } from '@/lib/schedule-step'
import { slugify } from '@/lib/slug'
import { siteNameField } from '@/collections/fields/site-name'

/**
 * `posts` — news and announcements (`03` §2), the first Phase 5 module.
 *
 * Built on the same machinery as `pages`, deliberately: the same publish gate, the same
 * review-state machine, the same audit hooks, drafts with autosave. A school manager's post
 * goes through approval exactly as a page does (`04` §4.1).
 *
 * As with pages, `tenant` is injected by `plugin-multi-tenant` (src/payload.config.ts).
 *
 * DELIBERATELY ABSENT, and where each lands:
 *
 *   - **`category`.** `03` §2 names the field but not its values, and a fixed list is a
 *     taxonomy DD2 has not chosen. Open with the template census (`10` §2); it is a nullable
 *     column to add, not a migration to undo.
 *   - **Revalidation.** Nothing renders a post yet. The public template and `FeedBlock` bring
 *     it, with the syndication fan-out `src/lib/cache-tags.ts` already describes.
 *   - **The approval queue, the school task, the outcome emails.** Pages-only today; posts
 *     join them in the next slice. Until then a school manager has no route to a post.
 *
 * Field declarations are not test-first (CLAUDE.md's exception table); the access functions
 * and hooks attached to them are.
 */
/**
 * One of the announcement's dates: day and time, in the sidebar. District only for READ as well,
 * like `syndication`: a school's form then never holds a date, so a school's save never carries
 * one back — which post access would refuse as publishing (`isPublishingWrite`).
 */
const dateField = (
  name: string,
  label: string,
  /** None on the form since 2026-12-02 (Jason): the labels say enough. */
  description?: string,
  /** Chosen elsewhere, so not drawn in the form — but kept in its state for what reads it. */
  hidden = false,
): Field => ({
  name,
  type: 'date',
  label,
  index: true,
  access: { read: districtOnlyField, create: districtOnlyField, update: districtOnlyField },
  // A copy starts with no dates (Jason, 2026-12-02: the toolbar's Duplicate).
  hooks: { beforeDuplicate: [() => null] },
  admin: {
    ...(description ? { description } : {}),
    position: 'sidebar',
    hidden,
    // Five-minute steps, when the schedule runs (`src/lib/schedule-step.ts`).
    date: { pickerAppearance: 'dayAndTime', timeIntervals: SCHEDULE_STEP_MINUTES },
    condition: (_data, _siblingData, { user }) => !sendsForApproval(user as AuthUser | null),
  },
})

/**
 * The post's image (Jason, 2026-11-13; Phase 6 B2): at the top of the post and as its thumbnail in
 * news lists. From the post's own site's library, checked on save. Schools choose it too — it goes
 * through approval with the rest of the post.
 */
const heroImage = libraryImageField({
  name: 'heroImage',
  // "Thumbnail" on the form (Jason, 2026-12-02); the field keeps its name.
  label: 'Thumbnail',
  required: false,
  description:
    'Shown at the top of the post and beside it in news lists. Upload it to this site’s library first.',
})

export const Posts: CollectionConfig = {
  slug: 'posts',
  labels: { singular: 'Post', plural: 'Posts' },
  /** Named for the slug, not the labels — GraphQL would otherwise derive `NewsAndAnnouncements`. */
  graphQL: { singularName: 'Post', pluralName: 'Posts' },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'publishedDate', 'visibility', '_status'],
    group: 'Content',
    /** The school plane's one button, as on pages (`04` §2.3). */
    components: {
      /**
       * Folders → boards → a board's posts, with "Create post" (Jason, 2026-11-04) — Finalsite's
       * Posts module, for both planes. See src/admin/Announcements/.
       */
      views: {
        list: { Component: '/admin/Announcements/AnnouncementsView#AnnouncementsView' },
        /** History: the publishes of the last year (Jason, 2026-11-12) — `src/admin/History/`. */
        edit: {
          versions: {
            Component: '/admin/History/HistoryView#HistoryView',
            // No count: Payload's counts every version, not the publishes History lists.
            tab: { label: 'History', Pill: '/admin/History/NoPill#NoPill' },
          },
        },
      },
      edit: {
        // Save, publish and send are at the bottom of the screen, in the post toolbar (Jason,
        // 2026-12-02) — not here as well.
        PublishButton: '/admin/SaveBar/Empty#Empty',
        SaveDraftButton: '/admin/SaveBar/Empty#Empty',
      },
    },
  },

  access: {
    read: postsReadAccess,
    create: postsCreateAccess,
    update: postsUpdateAccess,
    delete: postsDeleteAccess,
    readVersions: postsReadVersionsAccess,
  },

  /** As pages — see src/collections/Pages.ts for why `validate: true` makes autosave safe. */
  versions: {
    drafts: { autosave: true, validate: true },
    /**
     * Every version kept (Jason, 2026-11-12: "keep as much page/post history as possible"), so a
     * publish in History can always be opened and restored. Autosave updates its newest version
     * rather than adding one per keystroke, so this grows by editing sessions, not keystrokes.
     */
    maxPerDoc: 0,
  },

  hooks: {
    beforeOperation: [restoreIsDistrictOnly],
    /** A school manager deletes only a post that was never live (Jason, 2026-12-02). */
    beforeDelete: [schoolDeletesOnlyNeverLive],
    /** Derive the slug from the title, then make it this school's own. */
    beforeValidate: [
      /** Folder/board/headline, made once on create (Jason, 2026-12-02). */
      derivePostAddress,
      /** Before the slug and board checks, which read the site. */
      districtPostSiteFollowsBoard,
      uniquePostSlug,
      boardIsThisSchools,
      /** The page a post sends readers to is this site's (Jason, 2026-12-08). */
      postLinkTargetIsThisSites,
      textFilesAreThisSites,
    ],
    /**
     * The publish gate first, the review state last — the order pages use, for its reason.
     * `postNeedsWordsHook` reads the REQUESTED review state, so it runs before
     * `applyReviewState` replaces it with the resolved one.
     */
    /** The dates FIRST: a publish with a future Start becomes a schedule before the gate sees it. */
    beforeChange: [
      postDatesHook,
      publishGate,
      contributorPostGate,
      postNeedsWordsHook,
      stampPublishedDateHook,
      applyReviewState,
    ],
    afterChange: [
      /** FIRST, as on pages: the entry is in the change's transaction. */
      auditChange('posts'),
      /**
       * Live in seconds on EVERY site that lists it — its own and each it is shared with, before
       * and after this write (`syndicationTargets`), so a site it was taken off stops listing it.
       */
      revalidatePost,
      /** The submitter's email on approve or request changes (`04` §4.5). */
      makeNotifyReviewOutcome({
        collection: 'posts',
        send: sendWithPayload,
        serverUrl: process.env.NEXT_PUBLIC_SERVER_URL ?? '',
        recipientFor: userEmail,
        schoolFor: schoolOf,
        pathFor: async (doc) => postPath(String(doc.slug)),
      }),
      /**
       * LAST: a send covered by a district grant publishes here, in the send's transaction, after
       * the send's own audit entry (`04` §4.3; `posts.routine`).
       */
      autoApprovePost,
    ],
    afterDelete: [auditDelete('posts')],
  },

  /** The queue's one click, as on pages. */
  /** Approve, with optional dates (`src/collections/endpoints/approve.ts`). */
  endpoints: [makeApproveEndpoint('posts')],

  fields: [
    // Which site this is on, for the district (Jason, 2026-11-18) — see `siteNameField`.
    siteNameField(),
    {
      name: 'reviewStatus',
      type: 'ui',
      admin: {
        condition: (_data, _siblingData, { user }) => sendsForApproval(user as AuthUser | null),
        components: { Field: '/admin/SendForApproval/ReviewStatusField#ReviewStatusField' },
      },
    },
    /** The district's review — diff, Approve, Request changes — on the announcement itself. */
    documentReviewField,
    /** The optional comment sent with a publish, schedule or send — never stored (2026-11-12). */
    changeCommentField,
    {
      name: 'title',
      type: 'text',
      required: true,
      // A clone says so (Jason, 2026-12-02).
      hooks: { beforeDuplicate: [({ value }) => cloneTitle(value)] },
      admin: { description: 'The headline. Shown above the post and in news lists.' },
    },
    {
      /** Under the title (Jason, 2026-12-02). */
      name: 'slug',
      type: 'text',
      required: true,
      // A clone's address says so, numbered by `uniquePostSlug` if taken (Jason, 2026-12-02).
      hooks: { beforeDuplicate: [({ value }) => cloneAddress(value)] },
      index: true,
      admin: {
        description:
          "The post's address after /news/ — its folder, board and headline, made when it is created. Changing it breaks existing links.",
      },
      /** Blank on a new post with a headline: it is made from the headline (`checkPostSlug`). */
      validate: (value: unknown, options: { operation?: string; siblingData?: unknown }) =>
        checkPostSlug(value, {
          title: (options.siblingData as { title?: unknown } | undefined)?.title,
          creating: options.operation === 'create',
        }),
    },
    {
      /**
       * Where the announcement is filed (Jason, 2026-10-28): one board, of the post's own site
       * — `boardIsThisSchools` refuses another's. Organises and filters; it never decides who
       * sees the post. That is `syndication`.
       */
      name: 'board',
      type: 'relationship',
      relationTo: 'post-boards',
      required: true,
      label: 'Board',
      /** New post's board, named in the create form's address (Jason, 2026-12-02). */
      defaultValue: ({ req }) => boardFromCreateQuery(req?.query),
      filterOptions: ({ data }) => {
        const tenant = (data as { tenant?: unknown } | undefined)?.tenant
        return tenant === undefined || tenant === null ? true : { tenant: { equals: tenant } }
      },
      admin: { description: 'Which of the school’s boards this goes on.' },
    },
    /**
     * THE RIGHT COLUMN (Jason, 2026-12-02): the publish date and time at the top, the district's
     * other dates under it, then tags, summary and image, then the address. Sidebar order is
     * field order, so these sit together here.
     */
    {
      /**
       * The date the post shows, filled in on first publish (`stampPublishedDate`). Display
       * only — it never holds a post back, so it is not a scheduled publish — and district-only,
       * so a school cannot pin its post to the top of a feed with a date in the future.
       */
      name: 'publishedDate',
      type: 'date',
      // A copy was never published (Jason, 2026-12-02: the toolbar's Duplicate).
      hooks: { beforeDuplicate: [() => null] },
      label: 'Publish date and time',
      index: true,
      access: { create: districtOnlyField, update: districtOnlyField },
      admin: {
        position: 'sidebar',
        // Day and time, five-minute steps, as the other dates (Jason, 2026-12-02).
        date: { pickerAppearance: 'dayAndTime', timeIntervals: SCHEDULE_STEP_MINUTES },
        // Hidden from the school, who cannot set it: a read-only date talking about publishing
        // is exactly the draft-versus-published concept `04` §2.1 keeps off their screen.
        condition: (_data, _siblingData, { user }) => !sendsForApproval(user as AuthUser | null),
      },
    },
    /**
     * The announcement's dates (Jason, 2026-11-04) — rules in `src/lib/post-dates.ts`, applied by
     * `postDatesHook`, run by `src/jobs/post-schedule.ts`. District only at FIELD level, and out of
     * a school's sight: a Start would let a school publish by waiting (`isPublishingWrite`). The
     * district usually sets them when approving, in the queue.
     */
    /**
     * Chosen in the Publish dialog since 2026-11-12 (Jason: announcements get the pages' dialog),
     * so hidden here; still in form state, which is where the dialog reads a scheduled time.
     */
    dateField('publishAt', 'Start', 'Optional. Goes live at this time instead of now.', true),
    dateField('expiresAt', 'Expires'),
    dateField('featuredUntil', 'Featured until'),
    {
      /** Summary, then Tags, then Image, each folded (Jason, 2026-12-02). Layout only. */
      type: 'collapsible',
      label: 'Summary',
      admin: { position: 'sidebar', initCollapsed: true, className: 'post-fold' },
      fields: [
        {
          name: 'excerpt',
          type: 'textarea',
          label: 'Summary',
          maxLength: 300,
          admin: {
            description:
              'Optional. One or two sentences shown in news lists. Leave it empty and the first paragraph is used.',
          },
        },
      ],
    },
    {
      /** Folded; opens on a click. */
      type: 'collapsible',
      label: 'Tags',
      admin: { position: 'sidebar', initCollapsed: true, className: 'post-fold' },
      fields: [
        {
          /** The district-wide list (`post-tags`). Not sortable: order means nothing, and a sortable
           * chip nests buttons (axe, as `syndicatedTo`). */
          name: 'tags',
          type: 'relationship',
          relationTo: 'post-tags',
          hasMany: true,
          label: 'Tags',
          admin: {
            isSortable: false,
          },
        },
      ],
    },
    {
      /** Folded; opens on a click. */
      type: 'collapsible',
      label: 'Thumbnail',
      admin: { position: 'sidebar', initCollapsed: true, className: 'post-fold' },
      fields: [
        {
          /**
           * The announcement's image (Jason, 2026-11-13; Phase 6 B2): at the top of the announcement
           * and as its thumbnail in news lists. From the post's own site's library, checked on save.
           * Schools choose it too — it goes through approval with the rest of the post.
           */
          ...heroImage,
        },
      ],
    },
    {
      /**
       * Show the post's own words, or send readers to a page on this site (Jason, 2026-12-08:
       * "the option to display post body content or redirect to a page on the site"). Everyone's
       * — a school's choice goes for approval with the rest of the post. Named and valued as
       * pages' `linkMode`, without its "reuse". The redirect is the post route's; which page is
       * allowed is `postLinkTargetIsThisSites`; that one is chosen at send or publish is
       * `postNeedsWords`.
       */
      name: 'linkMode',
      // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
      type: 'radio',
      defaultValue: 'none',
      label: 'What readers see',
      options: [
        { label: "This post's words", value: 'none' },
        { label: 'A page on this site', value: 'redirect' },
      ],
      admin: {
        layout: 'horizontal',
        description: 'A post that sends readers to a page still shows in news lists.',
      },
    },
    {
      name: 'linkTarget',
      type: 'relationship',
      relationTo: 'pages',
      label: 'Page',
      admin: {
        description: 'Readers who open this post go to this page.',
        condition: (data) => data?.linkMode === 'redirect',
      },
    },
    {
      /**
       * The global constrained editor (`07` §4.4), as on pages — no per-field override.
       * Not `required`: words are required when the post is sent or published
       * (`postNeedsWords`), so it can be created from its headline first. Hidden while the post
       * sends readers to a page (Jason, 2026-12-08): the page is the content; the words are kept.
       */
      name: 'body',
      type: 'richText',
      // `post-body`: opens tall, with room to lay the post out (`admin-post-form.css`). No
      // description: it is plainly the post (Jason, 2026-12-02).
      admin: {
        className: 'post-body',
        condition: (data) => data?.linkMode !== 'redirect',
      },
    },
    {
      /**
       * Who may see the post and where it is shared, side by side under the words (Jason,
       * 2026-12-02). A row is layout only — the two fields' names and stored shape are unchanged.
       * A school manager sees only Visibility: "Where this appears" is the district's.
       */
      type: 'row',
      // A line above it, apart from the words (`admin-post-form.css`; Jason, 2026-12-02).
      admin: { className: 'post-sharing' },
      fields: [
        {
          name: 'visibility',
          // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
          type: 'radio',
          required: true,
          defaultValue: 'public',
          index: true,
          options: [
            { label: 'Anyone', value: 'public' },
            { label: 'Staff only', value: 'staff' },
          ],
          admin: {
            width: '50%',
            /**
             * What each choice does TODAY, in a "?" beside the label (Jason, 2026-12-02: a tooltip,
             * not typed out). Staff only shows nowhere until staff sign in with the district login
             * (`01` §4.3).
             */
            components: {
              Label: {
                path: '/admin/HelpTip/LabelsWithTip#FieldLabelWithTip',
                clientProps: {
                  tip: [
                    'Anyone: on the website once it is live.',
                    'Staff only: kept off the website, news lists, feeds and search. Staff will see it once they can sign in with their district account.',
                  ],
                },
              },
            },
          },
        },
        {
          /**
           * COPE syndication (`02` §6) — which other sites show this post. District-only at FIELD
           * level, for read too: `04` §2.7 lists syndication among what a school manager cannot do,
           * and a control they cannot use is one more thing on their screen. A value they send is
           * dropped, not refused, so a school editing a post the district shared does not fail.
           *
           * Unset reads as `this-tenant` (`src/content/syndication.ts`), so a post a school created
           * — where this field was never written — reaches only that school.
           */
          name: 'syndication',
          type: 'group',
          label: 'Where this appears',
          access: { read: districtOnlyField, create: districtOnlyField, update: districtOnlyField },
          admin: {
            width: '50%',
            /** In a "?" beside the heading (Jason, 2026-12-02: a tooltip, not typed out). */
            components: {
              Label: {
                path: '/admin/HelpTip/LabelsWithTip#GroupLabelWithTip',
                clientProps: {
                  tip: [
                    'Which other sites may show this post in their news feeds. It always appears on its own site.',
                    'A feed on another site shows it only if it is shared with that site. Choosing its board in the feed is not enough.',
                    'With “The sites chosen below”, pick the sites. A link to the post always opens it on its own site.',
                  ],
                },
              },
            },
          },
          fields: [
            {
              name: 'scope',
              type: 'radio',
              label: 'Shared with',
              defaultValue: 'this-tenant',
              options: SYNDICATION_SCOPES.map(({ value, label }) => ({ value, label })),
            },
            {
              name: 'syndicatedTo',
              type: 'relationship',
              relationTo: 'tenants',
              hasMany: true,
              label: 'Sites',
              admin: {
                /**
                 * Not sortable: the order of the sites means nothing, and a sortable chip is a
                 * `role="button"` wrapped round its own edit and remove buttons — nested
                 * interactive controls, a serious axe violation (`docs/phases/04` §17).
                 */
                isSortable: false,
                condition: (_data, sibling: { scope?: unknown } | undefined) =>
                  sibling?.scope === 'selected',
              },
            },
          ],
        },
      ],
    },
    /** REVIEW STATE (`04` §4.1) — the four fields pages carry, owned by `applyReviewState`. */
    {
      name: 'reviewState',
      type: 'radio',
      index: true,
      label: 'Approval',
      options: [
        { label: 'Being edited', value: 'editing' },
        { label: 'Waiting for approval', value: 'submitted' },
        { label: 'Changes requested', value: 'changes-requested' },
        { label: 'Approved, goes live at its Start', value: 'scheduled' },
      ],
      // A clone starts fresh: it has not been sent, approved or scheduled (its Start is cleared too).
      hooks: { beforeDuplicate: [() => null] },
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'reviewNote',
      type: 'textarea',
      label: 'What needs to change',
      admin: {
        readOnly: true,
        position: 'sidebar',
        condition: (data: { reviewState?: unknown } | undefined) =>
          data?.reviewState === 'changes-requested',
      },
    },
    { name: 'submittedAt', type: 'date', index: true, admin: { hidden: true } },
    { name: 'submittedBy', type: 'relationship', relationTo: 'users', admin: { hidden: true } },
    {
      name: 'requiresTranslationReview',
      type: 'checkbox',
      defaultValue: false,
      access: { create: districtOnlyField, update: districtOnlyField },
      admin: {
        position: 'sidebar',
      },
    },
    {
      /**
       * The toolbar at the foot of the form, bottom right, both planes (Jason, 2026-12-02):
       * Duplicate, Move (another board of the same site) and Delete (only when the viewer may).
       * See `src/admin/Announcements/PostToolbar.tsx`.
       */
      name: 'postToolbar',
      type: 'ui',
      admin: { components: { Field: '/admin/Announcements/PostToolbar#PostToolbar' } },
    },
  ],
}
