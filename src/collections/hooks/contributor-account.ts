import { ValidationError, type CollectionBeforeValidateHook } from 'payload'

import { pageSectionIds, postBoardIds } from '@/access/contributor'
import { assignedTenantIds, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { ROOT_SLUG } from '@/lib/slug'

/**
 * A contributor's chosen pages and boards are their own site's, and never its home page (Jason,
 * 2026-12-18). The access rules ignore any other whatever is stored; this is the save saying so in
 * words.
 *
 * Checked only when the save sends them, so a password change is never stopped by one that has since
 * been deleted.
 */
export const contributorPicksAreThisSites: CollectionBeforeValidateHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data) return data
  const sites = assignedTenantIds({ tenants: data.tenants ?? originalDoc?.tenants })
  const ofTheirSite = (doc: { tenant?: unknown }) =>
    sites.includes(relationshipIdOf(doc.tenant as never) ?? '')
  const read = { pagination: false, depth: 0, overrideAccess: true, req } as const

  const pages = data.pageSections === undefined ? [] : pageSectionIds(data as AuthUser)
  if (pages.length > 0) {
    const { docs } = await req.payload.find({
      collection: 'pages',
      where: { id: { in: pages } },
      ...read,
    })
    const fits = docs.filter(
      (page) =>
        ofTheirSite(page) &&
        !(page.slug === ROOT_SLUG && relationshipIdOf(page.parent as never) === null),
    )
    if (fits.length !== new Set(pages).size) {
      const message = 'Choose pages from this person’s site, not its home page.'
      throw new ValidationError({ errors: [{ path: 'pageSections', message }] })
    }
  }

  const boards = data.postBoards === undefined ? [] : postBoardIds(data as AuthUser)
  if (boards.length > 0) {
    const { docs } = await req.payload.find({
      collection: 'post-boards',
      where: { id: { in: boards } },
      ...read,
    })
    if (docs.filter(ofTheirSite).length !== new Set(boards).size) {
      const message = 'Choose boards from this person’s site.'
      throw new ValidationError({ errors: [{ path: 'postBoards', message }] })
    }
  }
  return data
}
