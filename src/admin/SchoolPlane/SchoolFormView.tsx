import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin, tenantIdsFor } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import type { SchoolFormKey } from '@/lib/school-forms'

import { formsOfSchool } from './school-data'
import { schoolFormOf, schoolFormTarget } from './school-form-target'

/**
 * A school task form's address (Jason, 2026-12-11). Draws nothing: it opens the school's record in
 * its own form, where the manager changes it and sends it for approval. A school with no record yet
 * gets an empty one first — made as the manager, so access decides as for any write of theirs.
 * Where to go is `schoolFormTarget`.
 *
 * One school per manager (Jason, 2026-11-18), so their first school is their school.
 */
const openForm = async (key: SchoolFormKey, { initPageResult }: AdminViewServerProps) => {
  const { req } = initPageResult
  const user = req.user as AuthUser | null
  if (!user) redirect('/admin/login')

  const { collection } = schoolFormOf(key)
  const school = tenantIdsFor(user)[0] ?? null
  const formOn = (await formsOfSchool(req.payload, school)).has(key)
  const { docs } =
    school !== null && formOn
      ? await req.payload.find({
          collection,
          where: { tenant: { equals: school } },
          draft: true,
          limit: 1,
          depth: 0,
          user,
          overrideAccess: false,
          req,
        })
      : { docs: [] }

  const target = schoolFormTarget(key, {
    district: isDistrictAdmin(user),
    school,
    formOn,
    recordId: docs[0] ? String(docs[0].id) : null,
  })
  if ('go' in target) redirect(target.go)

  const made = await req.payload.create({
    collection,
    data: { tenant: Number(target.create) } as never,
    draft: true,
    user,
    overrideAccess: false,
    req,
  })
  redirect(`/admin/collections/${collection}/${String(made.id)}`)
}

/** `/admin/update-administrators` */
export const UpdateAdministratorsView = (props: AdminViewServerProps) =>
  openForm('administrators', props)

/** `/admin/update-report-card` */
export const UpdateReportCardView = (props: AdminViewServerProps) => openForm('reportCard', props)

/** `/admin/update-contact-information` */
export const UpdateContactInfoView = (props: AdminViewServerProps) => openForm('contactInfo', props)
