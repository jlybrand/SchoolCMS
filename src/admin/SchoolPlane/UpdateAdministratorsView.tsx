import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin, tenantIdsFor } from '@/access/predicates'
import type { AuthUser } from '@/access/types'

import { formsOfSchool } from './school-data'
import { updateAdministratorsTarget } from './update-administrators'

/**
 * "Update administrators" (`/admin/update-administrators`; Jason, 2026-12-11) — the first school
 * task form. Draws nothing: it opens the school's list of administrators in its own form, where
 * the manager adds, changes, removes and reorders people and sends the list for approval. A school
 * with no list yet gets an empty one first — made as the manager, so access decides as for any
 * write of theirs. Where to go is `updateAdministratorsTarget`.
 *
 * One school per manager (Jason, 2026-11-18), so their first school is their school.
 */
export const UpdateAdministratorsView = async ({ initPageResult }: AdminViewServerProps) => {
  const { req } = initPageResult
  const user = req.user as AuthUser | null
  if (!user) redirect('/admin/login')

  const school = tenantIdsFor(user)[0] ?? null
  const formOn = (await formsOfSchool(req.payload, school)).has('administrators')
  const { docs } =
    school !== null && formOn
      ? await req.payload.find({
          collection: 'school-leaders',
          where: { tenant: { equals: school } },
          draft: true,
          limit: 1,
          depth: 0,
          user,
          overrideAccess: false,
          req,
        })
      : { docs: [] }

  const target = updateAdministratorsTarget({
    district: isDistrictAdmin(user),
    school,
    formOn,
    listId: docs[0] ? String(docs[0].id) : null,
  })
  if ('go' in target) redirect(target.go)

  const made = await req.payload.create({
    collection: 'school-leaders',
    data: { tenant: Number(target.create), leaders: [] } as never,
    draft: true,
    user,
    overrideAccess: false,
    req,
  })
  redirect(`/admin/collections/school-leaders/${String(made.id)}`)
}
