import { Forbidden, ValidationError, type CollectionBeforeChangeHook } from 'payload'

import { contributorPages, pageMoveProblem } from '@/access/contributor'
import { isContributor, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'

/**
 * Where a contributor may put a page (Jason, 2026-12-18): under the pages they look after, and nowhere
 * else. Access decides which pages they reach; only a hook sees the stored page a save would MOVE. It
 * also checks the page itself again, so neither layer is the only one (as `publishGate`).
 */
export const contributorPageGate: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const user = (req?.user as AuthUser | null) ?? null
  if (!isContributor(user)) return data

  const scope = await contributorPages(req, user)
  if (scope === null) throw new Forbidden()

  const site = relationshipIdOf((data?.tenant ?? originalDoc?.tenant) as never)
  if (site !== scope.site) throw new Forbidden()

  const stored = relationshipIdOf(originalDoc?.parent as never)
  const problem = pageMoveProblem({
    scope,
    id: operation === 'create' ? null : String(originalDoc?.id),
    before: stored,
    after: data?.parent === undefined ? stored : relationshipIdOf(data.parent as never),
  })
  if (problem !== null)
    throw new ValidationError({ errors: [{ path: 'parent', message: problem }] })
  return data
}
