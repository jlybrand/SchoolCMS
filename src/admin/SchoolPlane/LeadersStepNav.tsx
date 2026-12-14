'use client'

import { useAuth, useStepNav } from '@payloadcms/ui'
import { useEffect } from 'react'

import type { AuthUser } from '@/access/types'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'

/**
 * A school manager's breadcrumb on their list of administrators (Jason, 2026-12-11): just
 * "Administrators". Payload's own reads "Add manually / …", and "Add manually" — the district's
 * place for it — would send a manager home. Draws nothing; it only sets the breadcrumb, again if
 * Payload sets its own after.
 */
const OURS = [{ label: 'Administrators' }]

export const LeadersStepNav = () => {
  const { user } = useAuth()
  const { stepNav, setStepNav } = useStepNav()
  const manager = sendsForApproval(user as AuthUser | null)
  const ours = stepNav.length === 1 && stepNav[0]?.label === OURS[0]!.label && !stepNav[0]?.url

  useEffect(() => {
    if (manager && !ours) setStepNav(OURS)
  }, [manager, ours, setStepNav])

  return null
}
