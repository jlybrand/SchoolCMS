import type { PayloadRequest } from 'payload'

import { contributorBoards, contributorPages } from '@/access/contributor'
import { isContributor } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { pageTree, type PageRow } from '@/admin/SitePages/site-pages'

import type { ContributorHas } from './contributor'
import { pagePaths, type Choice } from './picks'

/** What a contributor has been given right now; null for anyone else. */
export const contributorHas = async (
  req: Pick<PayloadRequest, 'payload'>,
  user: AuthUser | null,
): Promise<ContributorHas | null> =>
  isContributor(user)
    ? {
        pages: (await contributorPages(req, user)) !== null,
        boards: contributorBoards(user) !== null,
      }
    : null

/** The pages a contributor may put a new one under, by path; null for anyone else. */
export const contributorParents = async (req: PayloadRequest): Promise<Choice[] | null> => {
  const user = req.user as AuthUser | null
  if (!isContributor(user)) return null
  const theirs = await contributorPages(req, user)
  if (theirs === null) return []
  const { docs } = await req.payload.find({
    collection: 'pages',
    where: { id: { in: theirs.ids } },
    select: { title: true, slug: true, parent: true },
    draft: true,
    depth: 0,
    pagination: false,
    req,
    user: req.user,
    overrideAccess: false,
  })
  return pagePaths(pageTree(docs as PageRow[]), new Set(theirs.ids))
}
