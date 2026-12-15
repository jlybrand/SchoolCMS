'use client'

import { useAuth, useStepNav } from '@payloadcms/ui'
import { useEffect } from 'react'

import type { AuthUser } from '@/access/types'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'

/**
 * A school manager's breadcrumb on a task form (Jason, 2026-12-11): just its name, "Administrators".
 * Payload's own reads "Add manually / …", and "Add manually" — the district's place for it — would
 * send a manager home. Draws nothing; it only sets the breadcrumb, again if Payload sets its own
 * after.
 */
export const SchoolFormStepNav = ({ name }: { readonly name: string }) => {
  const { user } = useAuth()
  const { stepNav, setStepNav } = useStepNav()
  const manager = sendsForApproval(user as AuthUser | null)
  const ours = stepNav.length === 1 && stepNav[0]?.label === name && !stepNav[0]?.url

  useEffect(() => {
    if (manager && !ours) setStepNav([{ label: name }])
  }, [manager, name, ours, setStepNav])

  return null
}
