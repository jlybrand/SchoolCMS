import {
  APIError,
  ValidationError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeValidateHook,
} from 'payload'

import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { NEEDS_WORDS } from '@/admin/SendForApproval/review-status'
import { toRichText } from '@/content/rich-text'
import { nextFreeSlug } from '@/lib/slug'

/**
 * The `posts` hooks that `pages` has no counterpart for (`03` §2). Slug DERIVATION is shared —
 * `deriveSlugFromTitle` in ./page-slug.ts runs first — and so are the publish gate and the
 * review state.
 */

/**
 * One address per post within its school.
 *
 * A post's URL is its school plus its slug, so two posts on one slug are two posts at one URL.
 * A NEW post is numbered (`picture-day-2`): a title repeating each year is ordinary for news,
 * and a school manager never sees a slug to fix. An UPDATE that collides is refused instead —
 * only the district edits a post's address, and renumbering the one they typed would publish a
 * URL nobody chose.
 */
export const uniquePostSlug: CollectionBeforeValidateHook = async ({
  data,
  originalDoc,
  operation,
  req,
}) => {
  const slug = typeof data?.slug === 'string' ? data.slug.trim() : ''
  if (!data || slug === '') return data

  const tenant = relationshipIdOf((data.tenant ?? originalDoc?.tenant) as never)

  const { docs } = await req.payload.find({
    collection: 'posts',
    where: {
      and: [{ tenant: { equals: tenant } }, { slug: { like: slug } }],
    },
    pagination: false,
    depth: 0,
    // The platform checking its own invariant, scoped by the tenant clause above.
    overrideAccess: true,
    req,
  })

  const selfId = originalDoc?.id === undefined ? null : String(originalDoc.id)
  const taken = docs
    .filter((doc) => String((doc as { id: unknown }).id) !== selfId)
    .map((doc) => String((doc as { slug?: unknown }).slug))

  if (operation === 'create') return { ...data, slug: nextFreeSlug(slug, taken) }

  if (taken.includes(slug)) {
    throw new ValidationError({
      errors: [
        {
          path: 'slug',
          message: `Another post at this school already uses the address "${slug}". Posts need different addresses, because they would otherwise share a URL.`,
        },
      ],
    })
  }
  return data
}

/**
 * The date a post shows, set the first time it publishes (`03` §2 `publishedDate`).
 *
 * DISPLAY ONLY. Nothing hides a post until this date: a date a school manager could set that
 * withheld a post would be a scheduled publish, which only the district may make (CLAUDE.md
 * rule 3). The field itself is district-only; this fills it when nobody did.
 *
 * An edit to a published post keeps its date — a corrected typo is not news.
 */
export const stampPublishedDate = ({
  data,
  originalDoc,
  now = () => new Date().toISOString(),
}: {
  data: Record<string, unknown>
  originalDoc?: Record<string, unknown> | undefined
  now?: () => string
}): Record<string, unknown> => {
  if (data._status !== 'published') return data
  if (data.publishedDate || originalDoc?.publishedDate) return data
  return { ...data, publishedDate: now() }
}

export const stampPublishedDateHook: CollectionBeforeChangeHook = ({ data, originalDoc }) =>
  stampPublishedDate({ data, originalDoc })

/**
 * An announcement needs words before it is sent or published.
 *
 * Not `required` on the field: "Post an announcement" creates the post from its headline alone,
 * so autosave covers it from the first keystroke (`04` §2.3), as "Add a page" does — and a
 * required body would refuse that create. So the words are required at the two moments that
 * matter: when the school sends it, and when anyone publishes it.
 *
 * A save on a post already waiting is let through; it was checked when it was sent, and a
 * school clearing the words of a waiting post leaves the district a diff that shows exactly that.
 */
export const postNeedsWords = ({
  data,
  originalDoc,
}: {
  data: Record<string, unknown>
  originalDoc?: Record<string, unknown> | undefined
}): Record<string, unknown> => {
  const sending = data.reviewState === 'submitted' && originalDoc?.reviewState !== 'submitted'
  const publishing = data._status === 'published'
  if (!sending && !publishing) return data

  const body = 'body' in data ? data.body : originalDoc?.body
  if (toRichText(body).length > 0) return data

  throw new ValidationError({
    errors: [
      {
        path: 'body',
        message: NEEDS_WORDS,
      },
    ],
  })
}

export const postNeedsWordsHook: CollectionBeforeChangeHook = ({ data, originalDoc }) =>
  postNeedsWords({ data, originalDoc })

/**
 * A post's board is its own school's (Jason, 2026-10-28: boards are per site).
 *
 * NOT THE ONLY LAYER. Payload also validates the `board` field against its `filterOptions` on the
 * server, for every writer including trusted code (measured 2026-10-28), and a school manager
 * cannot read another school's boards at all. This hook is the second layer: it says why in
 * words ("The following field is invalid: Board" is Payload's), and it does not depend on
 * `filterOptions` keeping its shape. Read as the platform: the post's own school decides.
 */
export const boardIsThisSchools: CollectionBeforeValidateHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data || data.board === undefined || data.board === null) return data
  const boardId = relationshipIdOf(data.board as never)
  const tenant = relationshipIdOf((data.tenant ?? originalDoc?.tenant) as never)
  const board =
    boardId === null
      ? null
      : await req.payload.findByID({
          collection: 'post-boards',
          id: boardId,
          depth: 0,
          overrideAccess: true,
          disableErrors: true,
          req,
        })
  if (
    board &&
    tenant !== null &&
    relationshipIdOf((board as { tenant?: unknown }).tenant as never) === tenant
  ) {
    return data
  }
  throw new ValidationError({
    errors: [{ path: 'board', message: 'Choose one of this school’s boards.' }],
  })
}

/** How a board is named wherever one is picked or shown: "Folder → Board". */
export const boardTitle = (folder: unknown, board: unknown): string => {
  const f = typeof folder === 'string' ? folder.trim() : ''
  const b = typeof board === 'string' ? board.trim() : ''
  return f === '' ? b : `${f} → ${b}`
}

/** How the DISTRICT sees a board, picking across every site: "Site · Folder → Board". */
export const boardLabel = (site: unknown, title: string): string => {
  const s = typeof site === 'string' ? site.trim() : ''
  return s === '' ? title : `${s} · ${title}`
}

/**
 * Why a school manager may not delete this post, or null (Jason, 2026-12-02). Only a post that
 * has never been live goes: one that was on the website — even if taken down since — or that the
 * district approved for later is a publishing matter, and stays the district's (rule 3).
 */
export const schoolDeleteRefusal = ({
  everPublished,
  reviewState,
}: {
  everPublished: boolean
  reviewState: unknown
}): string | null => {
  if (everPublished) {
    return 'This post has been on the website, so only the district web team can delete it. Ask them to take it down.'
  }
  if (reviewState === 'scheduled') {
    return 'The district approved this post to go live later, so only the district web team can delete it now.'
  }
  return null
}

/**
 * The second gate on a school manager's delete (`postsDeleteAccess` is the first). The access
 * rule reads the post's main row; an approval for later, and a publish since covered by a newer
 * draft, live in its versions — read here. The district, and Payload's own calls with no user,
 * pass straight through.
 */
export const schoolDeletesOnlyNeverLive: CollectionBeforeDeleteHook = async ({ req, id }) => {
  const user = req.user as AuthUser | null
  if (!user || isDistrictAdmin(user)) return

  const [latest, published] = await Promise.all([
    req.payload.findByID({
      collection: 'posts',
      id,
      draft: true,
      depth: 0,
      overrideAccess: true,
      req,
      select: { reviewState: true },
    }),
    req.payload.findVersions({
      collection: 'posts',
      where: { and: [{ parent: { equals: id } }, { 'version._status': { equals: 'published' } }] },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    }),
  ])
  const refusal = schoolDeleteRefusal({
    everPublished: published.totalDocs > 0,
    reviewState: (latest as { reviewState?: unknown }).reviewState,
  })
  if (refusal) throw new APIError(refusal, 403, null, true)
}
