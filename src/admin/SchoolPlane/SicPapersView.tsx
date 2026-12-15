import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import type { AuthUser } from '@/access/types'

const LIST = '/admin/sic-meetings'

/**
 * A meeting's agenda and minutes (`/admin/sic-papers?meeting=12`; Jason, 2026-12-15). Draws nothing: it
 * opens their form, made empty the first time. Read and made AS THE USER, so a meeting that is not
 * their school's is not found, and leads back to their own.
 */
export const SicPapersView = async ({ initPageResult, searchParams }: AdminViewServerProps) => {
  const { req } = initPageResult
  const user = req.user as AuthUser | null
  if (!user) redirect('/admin/login')

  const asked = searchParams?.meeting
  const id = typeof asked === 'string' && /^\d+$/.test(asked) ? Number(asked) : null
  if (id === null) redirect(LIST)
  const as = { user, overrideAccess: false, depth: 0, req } as const

  const { docs: meetings } = await req.payload.find({
    collection: 'sic-meetings',
    where: { id: { equals: id } },
    limit: 1,
    ...as,
  })
  const meeting = meetings[0]
  if (!meeting) redirect(LIST)

  const { docs } = await req.payload.find({
    collection: 'sic-papers',
    where: { meeting: { equals: id } },
    draft: true,
    limit: 1,
    ...as,
  })
  const papers =
    docs[0] ??
    (await req.payload.create({
      collection: 'sic-papers',
      data: { tenant: meeting.tenant, meeting: id } as never,
      draft: true,
      ...as,
    }))
  redirect(`/admin/collections/sic-papers/${String(papers.id)}`)
}
