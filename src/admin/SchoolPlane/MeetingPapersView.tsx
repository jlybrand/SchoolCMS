import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import type { AuthUser } from '@/access/types'

const LIST = '/admin/meetings'

/**
 * A meeting's agenda and minutes (`/admin/meeting-papers?meeting=12`; Jason, 2026-12-15). Draws nothing: it
 * opens their form, made empty the first time. Read and made AS THE USER, so a meeting that is not
 * their school's is not found, and leads back to their own.
 */
export const MeetingPapersView = async ({ initPageResult, searchParams }: AdminViewServerProps) => {
  const { req } = initPageResult
  const user = req.user as AuthUser | null
  if (!user) redirect('/admin/login')

  const asked = searchParams?.meeting
  const id = typeof asked === 'string' && /^\d+$/.test(asked) ? Number(asked) : null
  if (id === null) redirect(LIST)
  const as = { user, overrideAccess: false, depth: 0, req } as const

  const { docs: meetings } = await req.payload.find({
    collection: 'meetings',
    where: { id: { equals: id } },
    limit: 1,
    ...as,
  })
  const meeting = meetings[0]
  if (!meeting) redirect(LIST)

  const { docs } = await req.payload.find({
    collection: 'meeting-papers',
    where: { meeting: { equals: id } },
    draft: true,
    limit: 1,
    ...as,
  })
  const papers =
    docs[0] ??
    (await req.payload.create({
      collection: 'meeting-papers',
      data: { tenant: meeting.tenant, meeting: id } as never,
      draft: true,
      ...as,
    }))
  redirect(`/admin/collections/meeting-papers/${String(papers.id)}`)
}
