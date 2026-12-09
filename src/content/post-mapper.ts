import { relationshipIdOf, tenantIdOf } from '@/access/predicates'

import { NO_PAGE_PATHS, pageIdOf, type PagePaths } from './page-tree'
import { toRichText } from './rich-text'
import type { ImageAsset, Post } from './types'

/**
 * A Payload `posts` row to a DD2 `Post` (`02` §11). Pure, so the Phase 9 migration mappers can
 * run it with no CMS (`10` §5).
 *
 * Returns null for a row it cannot use — no id, tenant, title or slug — and the caller drops it.
 * Nothing about review or syndication crosses: the renderer is handed what to show, never how
 * it got there.
 */

const text = (value: unknown): string | null => {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  return trimmed === '' ? null : trimmed
}

/** No images to hand over — a caller that renders none. */
export const NO_IMAGES: ReadonlyMap<string, ImageAsset> = new Map()

/**
 * `paths` is the post's HOME site's page id -> current path, for links to a page in its words
 * (Jason, 2026-10-29). Only `getPostBySlug` passes it — it is the one caller that renders the
 * body, and it renders it on the home site, where those paths are.
 *
 * `images` is library file id -> image, read by the content layer (`imagesFor` in posts.ts), so
 * this stays pure. A file it does not hold — gone, or not an image — is no image.
 */
export const toPost = (
  row: unknown,
  paths: PagePaths = NO_PAGE_PATHS,
  images: ReadonlyMap<string, ImageAsset> = NO_IMAGES,
): Post | null => {
  if (typeof row !== 'object' || row === null) return null
  const doc = row as Record<string, unknown>

  const id = doc.id === undefined || doc.id === null ? null : String(doc.id)
  const tenantId = tenantIdOf(doc.tenant as never)
  const title = text(doc.title)
  const slug = text(doc.slug)
  if (id === null || tenantId === null || title === null || slug === null) return null

  return {
    id,
    tenantId,
    title,
    slug,
    excerpt: text(doc.excerpt),
    body: toRichText(doc.body, paths),
    publishedDate: text(doc.publishedDate),
    boardId: relationshipIdOf(doc.board as never),
    tagIds: Array.isArray(doc.tags)
      ? doc.tags.map((t) => relationshipIdOf(t as never)).filter((t): t is string => t !== null)
      : [],
    image: images.get(relationshipIdOf(doc.heroImage as never) ?? '') ?? null,
    // Filled by the content layer, which reads the tenants; this mapper is pure.
    homeHostname: null,
    ...(doc.requiresTranslationReview === true ? { requiresTranslationReview: true as const } : {}),
    ...(doc.linkMode === 'redirect'
      ? { sendsReadersTo: { path: pathOf(doc.linkTarget, paths) } }
      : {}),
  }
}

/** The address of the page a post sends readers to, from its home site's paths, or null. */
const pathOf = (target: unknown, paths: PagePaths): string | null => {
  const id = pageIdOf(target)
  return id === null ? null : (paths.get(id) ?? null)
}
