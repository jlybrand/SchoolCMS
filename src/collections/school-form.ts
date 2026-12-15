import type { CollectionBeforeValidateHook, CollectionConfig, Field, PayloadRequest } from 'payload'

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
import type { SchoolFormCollection } from '@/lib/school-forms'

/**
 * A SCHOOL TASK FORM's collection (Jason, 2026-12-11; shared from 2026-12-15): what every one has,
 * so the next form is its own fields and its words.
 *
 * ONE RECORD PER SCHOOL, unless the form has a LIST (`list`: SIC meetings, 2026-12-15) — a per-tenant "global" (`isGlobal` in src/payload.config.ts, as `navigation`
 * and `settings` are). The manager's task opens it (`SchoolFormView`); the district opens any
 * school's through "Which site?" (`SITE_RECORDS`).
 *
 * THROUGH APPROVAL, like a page: drafts with autosave, the same review-state machine, the same
 * publish gate (a school manager cannot publish by any route — CLAUDE.md rule 3), the same queue
 * and one-click approve on the version the reviewer saw (`src/collections/endpoints/approve.ts`).
 * No auto-approval: grants cover pages and announcements (rule 8).
 *
 * Access is `src/access/school-leaders.ts` for every form: nothing in it is about administrators.
 */
type SchoolForm = {
  slug: SchoolFormCollection
  labels: { singular: string; plural: string }
  /** Where the district finds it in the side menu. */
  group: string
  /** What it is called to a person: the breadcrumb, the emails. */
  name: string
  /** The record's heading, from its school's name — "Administrators — Summerville High School". */
  titleOf: (
    school: string | null,
    record: Record<string, unknown>,
    req: PayloadRequest,
  ) => string | Promise<string>
  /** The title names something that can change under it (a meeting's day): worked out on every read. */
  freshTitle?: boolean
  /**
   * A form of MANY records: the manager's list of them. Its breadcrumb leads back there, and the
   * emails name the record by its own title rather than the form's.
   */
  list?: string
  defaultSort?: string
  defaultColumns?: string[]
  fields: Field[]
  /** The form's own hooks before validation — contact information fills a new record in. */
  beforeValidate?: CollectionBeforeValidateHook[]
}

export const schoolForm = ({
  slug,
  labels,
  group,
  name,
  titleOf,
  fields,
  beforeValidate = [],
  list,
  freshTitle = false,
  defaultSort,
  defaultColumns,
}: SchoolForm): CollectionConfig => {
  /** From the school's name — read as the platform: a name is not a secret. */
  const titleFor = async (
    req: PayloadRequest,
    record: Record<string, unknown>,
  ): Promise<string> => {
    const id = relationshipIdOf(record.tenant as never)
    if (id === null) return titleOf(null, record, req)
    const school = await req.payload
      .findByID({ collection: 'tenants', id, depth: 0, overrideAccess: true, req })
      .catch(() => null)
    return titleOf(
      ((school as { name?: unknown } | null)?.name as string | undefined) ?? null,
      record,
      req,
    )
  }

  return {
    slug,
    labels,
    ...(defaultSort ? { defaultSort } : {}),
    admin: {
      group,
      /** The record's own heading (Jason, 2026-12-11), not its number. */
      useAsTitle: 'title',
      ...(defaultColumns ? { defaultColumns } : {}),
      /**
       * NOT `hidden` for school managers: Payload refuses a hidden collection's DOCUMENT view too, and
       * the manager's task opens the school's record there. Their side menu draws no collection
       * groups anyway (`ActionNav`), and the list address asks "Which site?" — which sends a
       * manager home.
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
      beforeValidate,
      /** The publish gate first, the review state last — the order pages and posts use. */
      beforeChange: [publishGate, applyReviewState],
      afterChange: [
        /** FIRST: the entry is in the change's transaction. */
        auditChange(slug),
        /** Its site's pages show it: live in seconds once approved. */
        revalidateOwnSite,
        /** The sender's email on approve or request changes (`04` §4.5). */
        makeNotifyReviewOutcome({
          collection: slug,
          send: sendWithPayload,
          serverUrl: process.env.NEXT_PUBLIC_SERVER_URL ?? '',
          recipientFor: userEmail,
          schoolFor: schoolOf,
          pathFor: async () => null,
          titleFor: (doc) =>
            list !== undefined && typeof doc.title === 'string' ? doc.title : name,
        }),
      ],
      afterDelete: [auditDelete(slug)],
    },

    endpoints: [makeApproveEndpoint(slug)],

    fields: [
      {
        /**
         * The record's heading (Jason, 2026-12-11). Written here from its school's name, on every save
         * and on read, so one saved before it existed has one too; nobody types it.
         */
        name: 'title',
        type: 'text',
        admin: { hidden: true },
        hooks: {
          beforeChange: [
            async ({ data, originalDoc, req }) => titleFor(req, { ...originalDoc, ...data }),
          ],
          afterRead: [
            async ({ value, siblingData, req }) =>
              typeof value === 'string' &&
              value !== '' &&
              !(freshTitle && siblingData?.tenant !== undefined)
                ? value
                : titleFor(req, siblingData ?? {}),
          ],
        },
      },
      /** A school manager's breadcrumb: the form's name (Jason, 2026-12-11). */
      {
        name: 'formStepNav',
        type: 'ui',
        admin: {
          components: {
            Field: {
              path: '/admin/SchoolPlane/SchoolFormStepNav#SchoolFormStepNav',
              clientProps: { name, ...(list === undefined ? {} : { list }) },
            },
          },
        },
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
      /** The district's review — diff, Approve, Request changes — on the record itself, as on pages. */
      documentReviewField,
      ...fields,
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
}
