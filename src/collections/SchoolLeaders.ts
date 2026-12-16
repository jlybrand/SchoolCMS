import type { CollectionConfig } from 'payload'

import { libraryImageField } from '@/collections/fields/library-image'
import { schoolForm } from '@/collections/school-form'
import { toEmailHref } from '@/lib/contact'
import { LEADER_TITLES, leadersListTitle } from '@/lib/school-leaders'

/**
 * `school-leaders` — a school's administrators (Jason, 2026-12-11: the first SCHOOL TASK FORM,
 * `pin-school-task-forms`): one list per school, its people in order, through approval
 * (`schoolForm`).
 *
 * THE SINGLE SOURCE: the manager changes the list through a form, and the page shows it through
 * the "School leaders" section; nobody retypes names into a page. Separate from CSI, which knows
 * an administrator only as "Admin" and has no photos (`11`; Jason, 2026-12-10).
 *
 * Per CLAUDE.md's TDD exception table the declarations are not test-first; the behaviour is in
 * `src/access/school-leaders.ts`, `src/lib/school-leaders.ts` and `diffLeaders`, which are.
 */
export const SchoolLeaders: CollectionConfig = schoolForm({
  slug: 'school-leaders',
  /**
   * "School leaders", on the Staff screen (Jason, 2026-12-16; "Add manually" before, which did not say
   * what it adds): beside the staff CSI brings in, the people a site adds by hand. The queue and the emails still say "Administrators" —
   * what the district approves.
   */
  labels: { singular: 'School leaders', plural: 'School leaders' },
  group: 'Staff directory',
  name: 'Administrators',
  titleOf: leadersListTitle,
  fields: [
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
  ],
})
