'use client'

import { RadioGroupField, useAuth, useField } from '@payloadcms/ui'
import type { RadioFieldClientComponent } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { titlesOffered } from '@/lib/school-leaders'

/**
 * A person's title — Payload's own radio group, with Superintendent offered only to the district
 * (Jason, 2026-12-15; `titlesOffered`).
 */
export const LeaderTitleField: RadioFieldClientComponent = (props) => {
  const { user } = useAuth()
  const { value } = useField<string>({ path: props.path })
  const titles = props.field.options.filter((option) => typeof option !== 'string')
  const options = titlesOffered(titles, {
    district: isDistrictAdmin(user as unknown as AuthUser | null),
    current: value,
  })
  return <RadioGroupField {...props} field={{ ...props.field, options }} />
}
