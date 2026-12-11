import { chooseSiteHref } from '@/admin/SiteRecords/site-records'

/**
 * "Update administrators" (Jason, 2026-12-11: the first school task form) — where the task takes
 * someone. PURE; `UpdateAdministratorsView` gathers the facts and acts on the answer.
 *
 *   - A school manager whose site has the form ON: their school's list — or, when it has none
 *     yet, make it (empty) and then open it.
 *   - A manager whose site has it off, or with no school: home. Nobody is shown a form their site
 *     has not turned on.
 *   - The district: "Which site?", as the side menu asks.
 */
export type UpdateAdministratorsTarget = { go: string } | { create: string }

export const updateAdministratorsTarget = ({
  district,
  school,
  formOn,
  listId,
}: {
  district: boolean
  school: string | null
  formOn: boolean
  listId: string | null
}): UpdateAdministratorsTarget => {
  if (district) return { go: chooseSiteHref('leaders') }
  if (school === null || !formOn) return { go: '/admin' }
  return listId === null
    ? { create: school }
    : { go: `/admin/collections/school-leaders/${listId}` }
}
