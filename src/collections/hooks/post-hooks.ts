import {
  APIError,
  ValidationError,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeValidateHook,
} from 'payload'

import { isDistrictAdmin, relationshipIdOf } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { NEEDS_PAGE, NEEDS_WORDS } from '@/admin/SendForApproval/review-status'
import { toRichText } from '@/content/rich-text'
import { validateLinkTarget } from '@/lib/linked-page'
import { nextFreeSlug, slugify } from '@/lib/slug'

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

  if (operation === 'create') return { ...data, slug: nextFreeAddress(slug, taken) }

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

  /**
   * Sending readers to a page (Jason, 2026-12-08): no words of its own needed — the page is the
   * content — but the page is. Which page is allowed is `postLinkTargetIsThisSites`.
   */
  const pick = (key: string): unknown => (key in data ? data[key] : originalDoc?.[key])
  if (pick('linkMode') === 'redirect') {
    if (relationshipIdOf(pick('linkTarget') as never) !== null) return data
    throw new ValidationError({
      errors: [{ path: 'linkTarget', message: NEEDS_PAGE }],
    })
  }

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

/**
 * A post sends readers only to a page on ITS OWN SITE (Jason, 2026-12-08), live or not, and not to
 * one that itself sends visitors elsewhere. The rules are pages' own (`validateLinkTarget`,
 * `src/lib/linked-page.ts`); this looks up the chosen page as the platform, on every save that
 * names one — the tenant plugin's "this site only" filter on the picker is the first layer, not
 * the only one. A post showing its own words ignores whatever page was left chosen.
 */
export const postLinkTargetIsThisSites: CollectionBeforeValidateHook = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data) return data
  const pick = (key: string): unknown => (key in data ? data[key] : originalDoc?.[key])
  if (pick('linkMode') !== 'redirect') return data
  const targetId = relationshipIdOf(pick('linkTarget') as never)
  if (targetId === null) return data

  const doc = (await req.payload.findByID({
    collection: 'pages',
    id: targetId,
    depth: 0,
    draft: true,
    overrideAccess: true,
    disableErrors: true,
    req,
  })) as { id?: unknown; tenant?: unknown; linkMode?: unknown } | null
  const verdict = validateLinkTarget(
    {
      mode: 'redirect',
      linkTo: 'site',
      // A post is never one of the pages it could point at.
      pageId: null,
      pageTenant: relationshipIdOf(pick('tenant') as never),
      targetId,
    },
    doc
      ? {
          id: String(doc.id),
          tenant: relationshipIdOf(doc.tenant as never),
          tenantType: null,
          linkMode: doc.linkMode === 'redirect' || doc.linkMode === 'reuse' ? doc.linkMode : 'none',
        }
      : null,
  )
  if (verdict === true) return data
  throw new ValidationError({ errors: [{ path: 'linkTarget', message: verdict }] })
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

const NEEDS_HEADLINE = 'Give this post a headline so it can have an address.'

/**
 * The post's address, checked (Jason, 2026-12-02: headline and body on one screen, created on the
 * first save). On a NEW post it may be blank while there is a headline — `deriveSlugFromTitle`
 * makes it from the headline as the post is created. On a saved post nothing fills it in again,
 * so blank stays refused.
 */
export const checkPostSlug = (
  value: unknown,
  { title, creating }: { title: unknown; creating: boolean },
): true | string => {
  if (typeof value !== 'string' || value.trim() === '') {
    const headline = typeof title === 'string' && title.trim() !== ''
    return creating && headline ? true : NEEDS_HEADLINE
  }
  const parts = value.split('/')
  if (parts.length > 3 || parts.some((part) => part === '' || slugify(part) !== part)) {
    return `The address can only use lowercase letters, numbers and hyphens, in up to three parts split by "/". Try "${slugifyPostAddress(value).split('/').slice(-3).join('/')}".`
  }
  return true
}

/** Each "/" part made address-safe, empty parts dropped. */
export const slugifyPostAddress = (value: string): string =>
  value
    .split('/')
    .map((part) => slugify(part))
    .filter((part) => part !== '')
    .join('/')

/**
 * A new post's address after `/news/` (Jason, 2026-12-02): its folder, its board and its headline,
 * `district/news/picture-day`. Made once, when the post is created — a later change of headline
 * or board leaves it, so links keep working. A part with nothing address-safe in it is left out;
 * no headline, no address.
 */
export const postAddressFor = ({
  folder,
  board,
  title,
}: {
  folder: unknown
  board: unknown
  title: unknown
}): string => {
  const text = (value: unknown) => (typeof value === 'string' ? slugify(value) : '')
  const headline = text(title)
  if (headline === '') return ''
  return [text(folder), text(board), headline].filter((part) => part !== '').join('/')
}

/** The board named in the create form's address (`?board=<id>`) — its default, or nothing. */
export const boardFromCreateQuery = (query: unknown): number | undefined => {
  if (typeof query !== 'object' || query === null) return undefined
  const board = (query as { board?: unknown }).board
  return typeof board === 'string' && /^\d+$/.test(board) ? Number(board) : undefined
}

/**
 * The site a post is saved to. Payload's tenant box gives a new post whichever site was opened
 * last; the DISTRICT starting a post on another site's board would then be refused. So for the
 * district, on create, the site follows the board. A school manager has one school and is left
 * alone — `boardIsThisSchools` refuses another school's board as ever.
 */
export const siteForNewPost = ({
  district,
  creating,
  site,
  boardSite,
}: {
  district: boolean
  creating: boolean
  site: unknown
  boardSite: unknown
}): unknown =>
  district && creating && boardSite !== null && boardSite !== undefined ? boardSite : site

/** `siteForNewPost`, as a hook — BEFORE `boardIsThisSchools`, which compares the two. */
export const districtPostSiteFollowsBoard: CollectionBeforeValidateHook = async ({
  data,
  operation,
  req,
}) => {
  if (!data || operation !== 'create' || !isDistrictAdmin(req.user as AuthUser | null)) return data
  const boardId = relationshipIdOf(data.board as never)
  if (boardId === null) return data
  const board = await req.payload.findByID({
    collection: 'post-boards',
    id: boardId,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    req,
  })
  const boardSite = board ? relationshipIdOf((board as { tenant?: unknown }).tenant as never) : null
  const site = siteForNewPost({ district: true, creating: true, site: data.tenant, boardSite })
  return site === data.tenant
    ? data
    : { ...data, tenant: Number.isNaN(Number(site)) ? site : Number(site) }
}

/**
 * A post's address, as a hook (in place of `deriveSlugFromTitle`, which pages keep). One typed by
 * hand is made address-safe, its "/" parts kept. A NEW post with none takes `postAddressFor` its
 * folder, board and headline; a saved post's is never rebuilt (Jason, 2026-12-02: set once).
 */
export const derivePostAddress: CollectionBeforeValidateHook = async ({ data, operation, req }) => {
  if (!data) return data
  const typed = typeof data.slug === 'string' ? data.slug.trim() : ''
  if (typed !== '') return { ...data, slug: slugifyPostAddress(typed) }
  if (operation !== 'create' || typeof data.title !== 'string') return data

  const boardId = relationshipIdOf(data.board as never)
  const board =
    boardId === null
      ? null
      : ((await req.payload.findByID({
          collection: 'post-boards',
          id: boardId,
          depth: 1,
          overrideAccess: true,
          disableErrors: true,
          req,
        })) as { name?: unknown; folder?: unknown } | null)
  const folder = board?.folder as { name?: unknown } | null | undefined
  const slug = postAddressFor({ folder: folder?.name, board: board?.name, title: data.title })
  return slug === '' ? data : { ...data, slug }
}

/**
 * The first free address like `slug`, numbering only its LAST part — `district/news/picture-day-2`
 * — so a long folder and board never push the number off the end.
 */
export const nextFreeAddress = (slug: string, taken: readonly string[]): string => {
  const cut = slug.lastIndexOf('/')
  if (cut === -1) return nextFreeSlug(slug, taken)
  const prefix = slug.slice(0, cut + 1)
  const lasts = taken.filter((t) => t.startsWith(prefix)).map((t) => t.slice(prefix.length))
  return prefix + nextFreeSlug(slug.slice(cut + 1), lasts)
}

/** A duplicated post's headline, marked a clone (Jason, 2026-12-02). */
export const cloneTitle = <T>(title: T): T | string =>
  typeof title === 'string' && title.trim() !== '' ? `${title.trim()} (clone)` : title

/**
 * A duplicated post's address, its last part marked "-clone" — `district/news/field-trip-clone`
 * (Jason, 2026-12-02). `uniquePostSlug` numbers it if a clone is cloned again.
 */
export const cloneAddress = <T>(slug: T): T | string =>
  typeof slug === 'string' && slug !== '' ? `${slug}-clone` : slug
