import type { Payload, PayloadRequest } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { schoolsOf } from '@/admin/SchoolPlane/school-data'

import { BrandBand } from './BrandBand'

/**
 * The brand band across the top of the DASHBOARD, over Payload's bar with the breadcrumb (Jason,
 * 2026-12-18) — `admin.components.header`, the one slot above it. Payload draws that slot on every screen;
 * this answers only on the home screen, the one with nothing after `/admin` in its address.
 *
 * The platform's for the district; a school manager's or contributor's is their site's.
 */
export const DashboardHeader = async ({
  params,
  payload,
  user,
}: {
  params?: { segments?: string[] }
  payload: Payload
  user: PayloadRequest['user']
}) => {
  const me = user as AuthUser | null
  if (!me || (params?.segments ?? []).length > 0) return null
  const site = isDistrictAdmin(me) ? undefined : (await schoolsOf(payload, me))[0]
  return <BrandBand payload={payload} {...(site ? { school: site } : {})} />
}
