import type { CollectionConfig, PayloadRequest } from 'payload'

import {
  schoolLeadersCreateAccess,
  schoolLeadersDeleteAccess,
  schoolLeadersReadAccess,
  schoolLeadersReadVersionsAccess,
  schoolLeadersUpdateAccess,
} from '@/access/school-leaders'
import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { documentReviewField } from '@/admin/Approvals/document-review-field'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'
import { makeApproveEndpoint } from '@/collections/endpoints/approve'
import { libraryImageField } from '@/collections/fields/library-image'
import { siteNameField } from '@/collections/fields/site-name'
import { auditChange, auditDelete } from '@/collections/hooks/audit'
import {
  makeNotifyReviewOutcome,
  schoolOf,
  sendWithPayload,
  userEmail,
} from '@/collections/hooks/notify-review-outcome'
import { publishGate } from '@/collections/hooks/publish-gate'
import { revalidateOwnSite } from '@/collections/hooks/revalidate-on-publish'
import { applyReviewState } from '@/collections/hooks/review-state'
import { toEmailHref } from '@/lib/contact'
import { LEADER_TITLES, leadersListTitle } from '@/lib/school-leaders'

/**
 * `school-leaders` — a school's administrators (Jason, 2026-12-11: the first SCHOOL TASK FORM,
 * `pin-school-task-forms`). ONE LIST PER SCHOOL — a per-tenant "global" (`isGlobal` in
 * src/payload.config.ts, as `navigation` and `settings` are) — holding its people in order.
 *
 * THE SINGLE SOURCE: the manager changes the list through a form, and the page shows it through
 * the "School leaders" section; nobody retypes names into a page. Separate from CSI, which knows
 * an administrator only as "Admin" and has no photos (`11`; Jason, 2026-12-10).
 *
 * THROUGH APPROVAL, like a page: drafts with autosave, the same review-state machine, the same
 * publish gate (a school manager cannot publish by any route — CLAUDE.md rule 3), the same queue
 * and one-click approve on the version the reviewer saw (`src/collections/endpoints/approve.ts`).
 * No auto-approval: grants cover pages and announcements (rule 8).
 *
 * Per CLAUDE.md's TDD exception table the declarations are not test-first; the behaviour is in
 * `src/access/school-leaders.ts`, `src/lib/school-leaders.ts` and `diffLeaders`, which are.
 */
/** The list's heading, from its school's name — read as the platform: a name is not a secret. */
const titleFor = async (req: PayloadRequest, tenant: unknown): Promise<string> => {
  const id = relationshipIdOf(tenant as never)
  if (id === null) return leadersListTitle(null)
  const school = await req.payload
    .findByID({ collection: 'tenants', id, depth: 0, overrideAccess: true, req })
    .catch(() => null)
  return leadersListTitle((school as { name?: unknown } | null)?.name as string | null)
}

export const SchoolLeaders: CollectionConfig = {
  slug: 'school-leaders',
  /**
   * "Add manually", under Staff directory (Jason, 2026-12-11): beside the staff CSI brings in, these
   * are the people a school adds by hand. The queue and the emails still say "Administrators" —
   * what the district approves.
   */
  labels: { singular: 'Staff added manually', plural: 'Add manually' },
  admin: {
    group: 'Staff directory',
    /** "Administrators — Summerville High School" (Jason, 2026-12-11), not the list's number. */
    useAsTitle: 'title',
    /**
     * NOT `hidden` for school managers: Payload refuses a hidden collection's DOCUMENT view too, and
     * the "Update administrators" task opens the school's list there. Their side menu draws no
     * collection groups anyway (`ActionNav`), and the list address asks "Which site?" — which
     * sends a manager home.
     */
    components: {
      views: {
        edit: {
          /** The API tab is the district's; a school manager has no use for it (2026-12-11). */
          api: {
            tab: { condition: ({ req }) => isDistrictAdmin(req.user as AuthUser | null) },
          },
        },
      },
      edit: {
        // Save, publish and send at the bottom of the screen, as on pages (Jason, 2026-12-02).
        PublishButton: '/admin/SaveBar/Empty#Empty',
        SaveDraftButton: '/admin/SaveBar/Empty#Empty',
      },
    },
  },

  access: {
    read: schoolLeadersReadAccess,
    create: schoolLeadersCreateAccess,
    update: schoolLeadersUpdateAccess,
    delete: schoolLeadersDeleteAccess,
    readVersions: schoolLeadersReadVersionsAccess,
  },

  versions: {
    drafts: { autosave: true, validate: true },
    maxPerDoc: 0,
  },

  hooks: {
    /** The publish gate first, the review state last — the order pages and posts use. */
    beforeChange: [publishGate, applyReviewState],
    afterChange: [
      /** FIRST: the entry is in the change's transaction. */
      auditChange('school-leaders'),
      /** Its site's pages show the list: live in seconds once approved. */
      revalidateOwnSite,
      /** The sender's email on approve or request changes (`04` §4.5). */
      makeNotifyReviewOutcome({
        collection: 'school-leaders',
        send: sendWithPayload,
        serverUrl: process.env.NEXT_PUBLIC_SERVER_URL ?? '',
        recipientFor: userEmail,
        schoolFor: schoolOf,
        pathFor: async () => null,
        titleFor: () => 'Administrators',
      }),
    ],
    afterDelete: [auditDelete('school-leaders')],
  },

  endpoints: [makeApproveEndpoint('school-leaders')],

  fields: [
    {
      /**
       * The list's heading (Jason, 2026-12-11). Written here from its school's name, on every save
       * and on read, so a list saved before it existed has one too; nobody types it.
       */
      name: 'title',
      type: 'text',
      admin: { hidden: true },
      hooks: {
        beforeChange: [
          async ({ data, originalDoc, req }) => titleFor(req, data?.tenant ?? originalDoc?.tenant),
        ],
        afterRead: [
          async ({ value, siblingData, req }) =>
            typeof value === 'string' && value !== '' ? value : titleFor(req, siblingData?.tenant),
        ],
      },
    },
    /** A school manager's breadcrumb: "Administrators" (Jason, 2026-12-11). */
    {
      name: 'leadersStepNav',
      type: 'ui',
      admin: { components: { Field: '/admin/SchoolPlane/LeadersStepNav#LeadersStepNav' } },
    },
    siteNameField(),
    {
      name: 'reviewStatus',
      type: 'ui',
      admin: {
        condition: (_data, _siblingData, { user }) => sendsForApproval(user as AuthUser | null),
        components: { Field: '/admin/SendForApproval/ReviewStatusField#ReviewStatusField' },
      },
    },
    /** The district's review — diff, Approve, Request changes — on the list itself, as on pages. */
    documentReviewField,
    {
      name: 'leaders',
      type: 'array',
      label: 'Administrators',
      labels: { singular: 'Person', plural: 'People' },
      /**
       * A person just added shows no error until Send for approval or Publish, as a page's sections
       * (Jason, 2026-11-19 / 2026-12-11; `src/lib/defer-section-validation.ts`).
       */
      custom: { deferValidation: true },
      admin: {
        description:
          'In the order they appear on the website — the principal first, or on the district’s site the superintendent. Drag to reorder.',
        initCollapsed: false,
      },
      fields: [
        { name: 'name', type: 'text', required: true, label: 'Name' },
        {
          name: 'title',
          // A radio, not a select: Payload's select fails axe (`docs/phases/04` §17).
          type: 'radio',
          required: true,
          label: 'Title',
          options: LEADER_TITLES.map(({ value, label }) => ({ value, label })),
          admin: {
            components: { Field: '/admin/SchoolLeaders/LeaderTitleField#LeaderTitleField' },
          },
        },
        {
          name: 'otherTitle',
          type: 'text',
          label: 'Title (other)',
          admin: {
            condition: (_data, sibling: { title?: unknown } | undefined) =>
              sibling?.title === 'other',
          },
          validate: (value: unknown, { siblingData }: { siblingData?: { title?: unknown } }) =>
            siblingData?.title === 'other' && (typeof value !== 'string' || value.trim() === '')
              ? 'Type the title.'
              : true,
        },
        /**
         * From the school's own library (rule 7 holds at upload). The section describes the photo
         * by the person's name (Jason, 2026-12-11), so nothing more is asked here.
         */
        libraryImageField({
          name: 'photo',
          label: 'Photo',
          required: false,
          description: 'From your school’s files. Upload it first with “Upload a file”.',
        }),
        {
          name: 'email',
          type: 'text',
          label: 'Email',
          validate: (value: unknown) =>
            value === null || value === undefined || value === '' || toEmailHref(value) !== null
              ? true
              : 'Use one email address, like name@example.org.',
        },
      ],
    },
    {
      /**
       * The save controls along the bottom of the screen, for everyone: Send for approval for a
       * school manager; for the district, Publish — or, while a list waits, the way to its review.
       */
      name: 'saveBar',
      type: 'ui',
      admin: { components: { Field: '/admin/SaveBar/SaveControls#SaveBar' } },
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
      admin: {
        readOnly: true,
        position: 'sidebar',
        // A school manager reads where it stands in the box above the list (Jason, 2026-12-11).
        condition: (_data, _siblingData, { user }) => !sendsForApproval(user as AuthUser | null),
      },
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
  ],
}
