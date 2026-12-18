import { ValidationError, type CollectionBeforeValidateHook } from 'payload'

import { pageSectionIds } from '@/access/contributor'
import { assignedTenantIds, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { ROOT_SLUG } from '@/lib/slug'

/**
 * A contributor's chosen pages are their own site's, and never its home page (Jason, 2026-12-18). The
 * access rules ignore any other page whatever is stored; this is the save saying so in words.
 *
 * Checked only when the save sends the pages, so a password change is never stopped by one that has
 * since been deleted.
 */
export const sectionsAreThisSites: CollectionBeforeValidateHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data || data.pageSections === undefined) return data
  const ids = pageSectionIds(data as AuthUser)
  if (ids.length === 0) return data

  const sites = assignedTenantIds({ tenants: data.tenants ?? originalDoc?.tenants })
  const { docs } = await req.payload.find({
    collection: 'pages',
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const fits = docs.filter(
    (page) =>
      sites.includes(relationshipIdOf(page.tenant as never) ?? '') &&
      !(page.slug === ROOT_SLUG && relationshipIdOf(page.parent as never) === null),
  )
  if (fits.length === new Set(ids).size) return data
  throw new ValidationError({
    errors: [
      { path: 'pageSections', message: 'Choose pages from this person’s site, not its home page.' },
    ],
  })
}
