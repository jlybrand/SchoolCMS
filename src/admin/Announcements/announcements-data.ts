import type { Payload } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { boardTree, type SiteNode } from '@/admin/Boards/board-tree'

/**
 * Site → Folder → Board, read AS THE VIEWER, so access decides what is listed: the district sees
 * every site, a school manager their own school. A site the viewer has nothing on is left out for
 * a school; the district sees every site, empty ones included.
 */
export const viewerBoardTree = async (payload: Payload, user: unknown): Promise<SiteNode[]> => {
  const asViewer = { user, overrideAccess: false, depth: 0, pagination: false } as const
  const [tenants, folders, boards] = await Promise.all([
    payload.find({ collection: 'tenants', ...asViewer, select: { name: true } }),
    payload.find({ collection: 'post-folders', ...asViewer }),
    payload.find({ collection: 'post-boards', ...asViewer }),
  ])
  const district = isDistrictAdmin(user as AuthUser | null)
  return boardTree(tenants.docs, folders.docs, boards.docs).filter(
    (site) => district || site.folders.length > 0,
  )
}
