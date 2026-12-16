import { ValidationError, type CollectionBeforeValidateHook } from 'payload'

import { hasTenant, isSchoolManager, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { contactProblem } from '@/lib/meeting-reminders'

const clean = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

/**
 * A meeting contact is one of that school's managers, or a name and an email, or nobody — never two of
 * them (Jason, 2026-12-16). On every route: the screen says so first.
 *
 * The same words for a manager of another school as for nobody at all, so this cannot be used to find
 * out who has an account.
 */
export const usableMeetingContact: CollectionBeforeValidateHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data) return data
  const merged = { ...originalDoc, ...data } as Record<string, unknown>
  const manager = relationshipIdOf(merged.manager as never)
  if (manager !== null) {
    const user = (await req.payload.findByID({
      collection: 'users',
      id: manager,
      depth: 0,
      overrideAccess: true,
      disableErrors: true,
      req,
    })) as AuthUser | null
    if (!isSchoolManager(user) || !hasTenant(user, merged.tenant as never))
      throw new ValidationError({
        errors: [{ path: 'manager', message: 'Choose one of this school’s managers.' }],
      })
    return { ...data, name: null, email: null }
  }
  const problem = contactProblem(merged)
  if (problem) throw new ValidationError({ errors: [problem] })
  return { ...data, name: clean(merged.name), email: clean(merged.email) }
}
