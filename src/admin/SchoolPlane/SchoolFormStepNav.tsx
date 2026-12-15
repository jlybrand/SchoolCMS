'use client'

import { useAuth, useStepNav } from '@payloadcms/ui'
import { useEffect, useMemo } from 'react'

import type { AuthUser } from '@/access/types'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'

/**
 * A school manager's breadcrumb on a task form (Jason, 2026-12-11): just its name, "Administrators" —
 * or, for a form of many records, the way back to their list (SIC meetings, 2026-12-15). Payload's own
 * reads "Add manually / …", and "Add manually" — the district's place for it — would send a manager
 * home. Draws nothing; it only sets the breadcrumb, again if Payload sets its own after.
 */
export const SchoolFormStepNav = ({
  name,
  list,
}: {
  readonly name: string
  readonly list?: string
}) => {
  const { user } = useAuth()
  const { stepNav, setStepNav } = useStepNav()
  const manager = sendsForApproval(user as AuthUser | null)
  const wanted = useMemo(
    () =>
      list === undefined ? [{ label: name }] : [{ label: name, url: list }, { label: 'Meeting' }],
    [list, name],
  )
  const ours =
    stepNav.length === wanted.length &&
    stepNav.every((step, i) => step.label === wanted[i]!.label && !step.url === !wanted[i]!.url)

  useEffect(() => {
    if (manager && !ours) setStepNav(wanted)
  }, [manager, ours, setStepNav, wanted])

  return null
}
