import { SCHOOL_TASKS, type SchoolTask } from '@/admin/SchoolPlane/school-plane'
import type { SiteRecordKind } from '@/admin/SiteRecords/site-records'

/**
 * THE SCHOOL TASK FORMS (Jason, 2026-12-10/11; `pin-school-task-forms`): structured information a
 * school manager keeps up to date through a form — the page shows it once the district approves.
 *
 * Each site's Site settings has ONE CHECKBOX PER FORM, plus "Select all" (district-only). A manager
 * sees a form's task only when their site has it on, so a site moves to the forms one at a time and
 * keeps today's workflow until then.
 *
 * PURE.
 */
export const SCHOOL_FORMS = [
  {
    key: 'administrators',
    label: 'Administrators',
    collection: 'school-leaders',
    chooser: 'leaders',
    task: {
      label: 'Update administrators',
      description: 'Change who leads your school — names, titles and photos.',
      href: '/admin/update-administrators',
    },
  },
  {
    /** The address of the school's page on the state's site (Jason, 2026-12-15). */
    key: 'reportCard',
    label: 'State report card',
    collection: 'report-cards',
    chooser: 'reportCards',
    task: {
      label: 'Update state report card',
      description: 'Change the link to your school’s state report card.',
      href: '/admin/update-report-card',
    },
  },
  {
    /** Phone, fax, email, address and office hours (Jason, 2026-12-15). */
    key: 'contactInfo',
    label: 'Contact information',
    collection: 'contact-info',
    chooser: 'contactInfo',
    task: {
      label: 'Update contact information',
      description: 'Change your school’s phone, email, address and office hours.',
      href: '/admin/update-contact-information',
    },
  },
  {
    /** School Improvement Council meetings (Jason, 2026-12-15): many to a school, so a list. */
    key: 'sicMeetings',
    label: 'SIC meetings',
    collection: 'sic-papers',
    chooser: null,
    task: {
      label: 'Update SIC meetings',
      description: 'Add a School Improvement Council meeting, its agenda or its minutes.',
      href: '/admin/sic-meetings',
    },
  },
] as const satisfies readonly {
  key: string
  /** Its box in Site settings — and what its record is called wherever one is listed. */
  label: string
  /** Where its record is kept — one per school, or many when it has no chooser. */
  collection: string
  /** Its "Which site?", for the district; null for a form of MANY records, which has a list. */
  chooser: SiteRecordKind | null
  task: SchoolTask
}[]

export type SchoolFormKey = (typeof SCHOOL_FORMS)[number]['key']

/** The collections holding the forms' records, all through approval. */
export type SchoolFormCollection = (typeof SCHOOL_FORMS)[number]['collection']

/**
 * What a form's record is called in the queue, the emails, the digest and the manager's own list —
 * it has no title anyone typed. Null for anything that is not one, and for a form of many records,
 * whose own titles tell them apart ("SIC meeting, January 6, 2027").
 */
export const schoolFormTitle = (collection: string): string | null =>
  SCHOOL_FORMS.find((form) => form.collection === collection && form.chooser !== null)?.label ??
  null

/** The forms a site has on, from its settings row (`forms.<key>`). Anything unreadable is off. */
export const formsTurnedOn = (settings: unknown): ReadonlySet<SchoolFormKey> => {
  const forms =
    typeof settings === 'object' && settings !== null
      ? (settings as { forms?: unknown }).forms
      : undefined
  const row = typeof forms === 'object' && forms !== null ? (forms as Record<string, unknown>) : {}
  return new Set(SCHOOL_FORMS.filter((form) => row[form.key] === true).map((form) => form.key))
}

/** The manager's home: today's tasks, then each form their site has on. */
export const schoolTasksFor = (on: ReadonlySet<SchoolFormKey>): SchoolTask[] => [
  ...SCHOOL_TASKS,
  ...SCHOOL_FORMS.filter((form) => on.has(form.key)).map((form) => form.task),
]

/** "Select all": every form's box ticked. */
export const allFormsOn = (): Record<SchoolFormKey, true> =>
  Object.fromEntries(SCHOOL_FORMS.map((form) => [form.key, true])) as Record<SchoolFormKey, true>
