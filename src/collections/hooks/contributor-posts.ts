import { Forbidden, ValidationError, type CollectionBeforeChangeHook } from 'payload'

import { boardMoveProblem, contributorBoards } from '@/access/contributor'
import { isContributor, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'

/**
 * A contributor's posts stay on the boards chosen for them (Jason, 2026-12-18). Access reads the
 * newest draft, so a post live on ANOTHER board, with a draft moving it to theirs, would pass it; the
 * stored post is read here too. Until the district approves that move, it is not theirs.
 */
export const contributorPostGate: CollectionBeforeChangeHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const user = (req?.user as AuthUser | null) ?? null
  if (!isContributor(user)) return data

  const theirs = contributorBoards(user)
  const site = relationshipIdOf((data?.tenant ?? originalDoc?.tenant) as never)
  if (theirs === null || site !== theirs.site) throw new Forbidden()

  const draft = relationshipIdOf(originalDoc?.board as never)
  const held: (string | null)[] = []
  if (operation === 'update') {
    const stored = await req.payload.findByID({
      collection: 'posts',
      id: originalDoc?.id as number,
      depth: 0,
      select: { board: true },
      overrideAccess: true,
      disableErrors: true,
      req,
    })
    held.push(draft, relationshipIdOf(stored?.board as never))
  }
  const to = data?.board === undefined ? draft : relationshipIdOf(data.board as never)
  const problem = boardMoveProblem({ boards: theirs.boards, held, to })
  if (problem !== null) throw new ValidationError({ errors: [{ path: 'board', message: problem }] })
  return data
}
