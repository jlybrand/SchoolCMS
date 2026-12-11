import { SCHOOL_TASKS, type SchoolTask } from '@/admin/SchoolPlane/school-plane'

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
    task: {
      label: 'Update administrators',
      description: 'Change who leads your school — names, titles and photos.',
      href: '/admin/update-administrators',
    },
  },
] as const satisfies readonly { key: string; label: string; task: SchoolTask }[]

export type SchoolFormKey = (typeof SCHOOL_FORMS)[number]['key']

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
