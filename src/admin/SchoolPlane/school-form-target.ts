import { chooseSiteHref } from '@/admin/SiteRecords/site-records'
import { SCHOOL_FORMS, type SchoolFormKey } from '@/lib/school-forms'

/**
 * A SCHOOL TASK FORM — "Update administrators" (Jason, 2026-12-11), "Update state report card"
 * (2026-12-15) — where the task takes someone. PURE; `SchoolFormView` gathers the facts and acts on
 * the answer.
 *
 *   - A school manager whose site has the form ON: their school's record — or, when it has none
 *     yet, make it (empty) and then open it.
 *   - A manager whose site has it off, or with no school: home. Nobody is shown a form their site
 *     has not turned on.
 *   - The district: "Which site?", as the side menu asks.
 */
export type SchoolFormTarget = { go: string } | { create: string }

export const schoolFormOf = (key: SchoolFormKey) => SCHOOL_FORMS.find((form) => form.key === key)!

export const schoolFormTarget = (
  key: SchoolFormKey,
  {
    district,
    school,
    formOn,
    recordId,
  }: {
    district: boolean
    school: string | null
    formOn: boolean
    recordId: string | null
  },
): SchoolFormTarget => {
  const form = schoolFormOf(key)
  if (district) return { go: chooseSiteHref(form.chooser) }
  if (school === null || !formOn) return { go: '/admin' }
  return recordId === null
    ? { create: school }
    : { go: `/admin/collections/${form.collection}/${recordId}` }
}
