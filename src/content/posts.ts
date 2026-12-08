import { getPayload, type Where } from 'payload'

import config from '@payload-config'

import { inListOrder, savedPostOrder } from '@/lib/list-order'
import { postPath } from '@/lib/post-url'

import { relationshipIdOf } from '@/access/predicates'

import { fillRichTextImages } from './rich-text-images'
import { fillRichTextLinks } from './rich-text-links'
import { listPagePathIndex } from './pages'
import { toPost } from './post-mapper'
import { getImageAssets } from './resources'
import { feedConstraint, type FeedFilter } from './syndication'
import type { ContentContext, FeedOrder, Post } from './types'

/**
 * News and announcements for one site (`02` §6, §11).
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * It may import the SDK. It returns DD2 domain types and nothing else.
 * ============================================================================
 *
 * THE ONE CROSS-TENANT READ (`03` §6.4 invariant 3). A site's posts are its own plus those
 * syndicated to it, and the query says so in two halves that are both required:
 *
 *   - `syndicationConstraint` — which tenants' posts reach this one (src/content/syndication.ts);
 *   - published AND public — stated there too, because access is overridden on this path (the
 *     platform rendering its own site, as in `pages.ts`).
 *
 * Both are in `feedConstraint`, which then narrows by the feed's boards and tags — a filter can
 * only take posts away (Jason, 2026-10-28).
 *
 * Drop the first and every school shows every school's news; drop the second and a syndicated
 * DRAFT is on 28 sites. tests/integration/content-layer.test.ts proves each half.
 *
 * Runs at build or revalidate time, never per visitor (`02` §5).
 */

/** A feed shows a handful; a news index pages. Nothing asks for more than this at once. */
const MAX_POSTS = 100

type PayloadClient = Awaited<ReturnType<typeof getPayload>>

/** The home site's hostname for each post, in one read. */
const withHomes = async (payload: PayloadClient, posts: Post[]): Promise<Post[]> => {
  const ids = [...new Set(posts.map((post) => post.tenantId))]
  if (ids.length === 0) return posts
  const { docs } = await payload.find({
    collection: 'tenants',
    where: { id: { in: ids } },
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { hostname: true },
  })
  const hosts = new Map(docs.map((t) => [String(t.id), t.hostname]))
  return posts.map((post) => ({ ...post, homeHostname: hosts.get(post.tenantId) ?? null }))
}

/**
 * The images the posts name (Jason, 2026-11-13), in one read. Files are public: read as the
 * platform, like a syndicated post's image from its home site's library.
 */
const imagesFor = (docs: readonly { heroImage?: unknown }[]) =>
  getImageAssets(
    docs
      .map((doc) => relationshipIdOf(doc.heroImage as never))
      .filter((id): id is string => id !== null),
  )

/** A site's own posts, published and public. Shared posts are listed elsewhere, never paged. */
const ownPublic = (ctx: ContentContext) => ({
  and: [
    { tenant: { equals: ctx.tenant.id } },
    { _status: { equals: 'published' } },
    { visibility: { equals: 'public' } },
  ],
})

/**
 * The announcement at `/news/{slug}` on this site, or null.
 *
 * ITS HOME SITE ONLY (Jason, 2026-10-28). A post shared here is listed here and links home, so
 * there is one address per announcement — one cached page, one search result, and no clash
 * with this site's own post of the same slug. A draft, a staff-only post and a missing one are
 * all null, and 404 alike (`03` §6.4).
 */
export const getPostBySlug = async (ctx: ContentContext, slug: string): Promise<Post | null> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'posts',
    where: { and: [...ownPublic(ctx).and, { slug: { equals: slug } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const [paths, images] = await Promise.all([listPagePathIndex(ctx), imagesFor(docs)])
  const post = toPost(docs[0], paths, images)
  if (!post) return null
  // Images in its words, filled in from the library (Jason, 2026-11-19).
  return fillRichTextLinks(await fillRichTextImages({ ...post, homeHostname: ctx.tenant.hostname }))
}

/** Every page path of this site's own published, public posts — for its sitemap. */
export const listPostPaths = async (ctx: ContentContext): Promise<string[]> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'posts',
    where: ownPublic(ctx),
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { slug: true, linkMode: true },
  })
  return (
    docs
      // A post that sends readers to a page has no page of its own to list (Jason, 2026-12-08).
      .filter((doc) => doc.linkMode !== 'redirect')
      .map((doc) => (typeof doc.slug === 'string' && doc.slug !== '' ? postPath(doc.slug) : null))
      .filter((path): path is string => path !== null)
  )
}

export const listPosts = async (
  ctx: ContentContext,
  {
    limit = 10,
    order = 'date',
    ...filter
  }: { limit?: number; order?: FeedOrder } & FeedFilter = {},
): Promise<Post[]> => {
  const payload = await getPayload({ config })
  const cap = Math.max(1, Math.min(limit, MAX_POSTS))
  const reach = feedConstraint(ctx.tenant.id, filter)
  const now = new Date().toISOString()
  const read = async (only: Where | null, max: number, sort: string[]) =>
    max <= 0
      ? []
      : (
          await payload.find({
            collection: 'posts',
            where: only ? { and: [reach, only] } : reach,
            sort,
            limit: max,
            depth: 0,
            overrideAccess: true,
          })
        ).docs
  // The id breaks ties so two posts dated (or titled) alike never swap between builds.
  const NEWEST = ['-publishedDate', '-id']

  const finish = async (docs: Awaited<ReturnType<typeof read>>) => {
    const images = await imagesFor(docs)
    return withHomes(
      payload,
      docs
        .map((doc) => toPost(doc, undefined, images))
        .filter((post): post is Post => post !== null),
    )
  }

  // By title (Jason, 2026-12-03): A–Z, featured posts in their place — a chosen order is the order.
  if (order === 'title') return finish(await read(null, cap, ['title', '-id']))

  /**
   * List order (Jason, 2026-12-03): as the district arranged each board (`inListOrder`). Every
   * matching post's id, board and date first — only those, and a board holds a few hundred at
   * most — then the boards' saved orders, then the chosen few in full. Featured posts in their place.
   */
  if (order === 'list') {
    const { docs: all } = await payload.find({
      collection: 'posts',
      where: reach,
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { board: true, publishedDate: true },
    })
    const listed = all.map((doc) => ({
      id: String(doc.id),
      boardId: String(relationshipIdOf(doc.board as never)),
      publishedDate: typeof doc.publishedDate === 'string' ? doc.publishedDate : null,
    }))
    const { docs: boards } = await payload.find({
      collection: 'post-boards',
      where: { id: { in: [...new Set(listed.map((post) => post.boardId))] } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { postOrder: true },
    })
    const orders = new Map(
      boards.map((board) => [String(board.id), savedPostOrder(board.postOrder)] as const),
    )
    const chosen = inListOrder(listed, orders)
      .slice(0, cap)
      .map((post) => post.id)
    if (chosen.length === 0) return []
    const { docs } = await payload.find({
      collection: 'posts',
      where: { id: { in: chosen } },
      pagination: false,
      depth: 0,
      overrideAccess: true,
    })
    const place = new Map(chosen.map((id, index) => [id, index]))
    return finish(
      [...docs].sort((a, b) => (place.get(String(a.id)) ?? 0) - (place.get(String(b.id)) ?? 0)),
    )
  }

  /**
   * Featured until (Jason, 2026-11-04): featured posts first, then the rest — each newest first.
   * Two reads rather than a sort, so a featured post is listed however old it is. The schedule
   * job refreshes the sites when a post's time passes (`sr./collections/endpoints/schedule.ts`).
   */
  const featured = await read({ featuredUntil: { greater_than: now } }, cap, NEWEST)
  const rest = await read(
    { or: [{ featuredUntil: { exists: false } }, { featuredUntil: { less_than_equal: now } }] },
    cap - featured.length,
    NEWEST,
  )

  return finish([...featured, ...rest])
}
