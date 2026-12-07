import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  CollectionConfig,
} from 'payload'
import { ValidationError } from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { schoolListReadAccess } from '@/access/post-structure'
import { isDistrictAdmin } from '@/access/predicates'
import { districtOnly } from '@/access/tenant-scoped'
import type { AuthUser } from '@/access/types'
import { moveInListEndpoint } from '@/collections/endpoints/board-order'
import { refuseDeletingBoardWithPosts } from '@/collections/hooks/board-delete'
import { boardLabel, boardTitle } from '@/collections/hooks/post-hooks'
import { revalidateAllSites } from '@/collections/hooks/revalidate-on-publish'

/**
 * `post-boards` — where an announcement is filed (Jason, 2026-10-28): one board per post, each
 * board in one of its site's folders. The district makes them; a school manager picks one when
 * posting ("Which board is this for?"). A feed narrows by boards (`feedConstraint`); a board
 * never widens who sees a post — that is the post's own sharing.
 *
 * `title` is "Folder → Board" (a school's picker, the approval diff) and `label` is
 * "Site · Folder → Board" (the district's), both kept by these hooks and by `PostFolders`.
 */

/** The folder is this site's, and the title follows it. */
const placeInFolder: CollectionBeforeChangeHook = async ({ data, originalDoc, req }) => {
  const folderId = relationshipIdOf((data.folder ?? originalDoc?.folder) as never)
  const tenant = relationshipIdOf((data.tenant ?? originalDoc?.tenant) as never)
  const folder =
    folderId === null
      ? null
      : await req.payload.findByID({
          collection: 'post-folders',
          id: folderId,
          depth: 0,
          overrideAccess: true,
          disableErrors: true,
          req,
        })
  if (!folder || relationshipIdOf((folder as { tenant?: unknown }).tenant as never) !== tenant) {
    throw new ValidationError({
      errors: [{ path: 'folder', message: 'Choose one of this site’s folders.' }],
    })
  }
  const title = boardTitle((folder as { name?: unknown }).name, data.name ?? originalDoc?.name)
  const site = await req.payload.findByID({
    collection: 'tenants',
    id: tenant!,
    depth: 0,
    overrideAccess: true,
    disableErrors: true,
    req,
  })
  return { ...data, title, label: boardLabel((site as { name?: unknown } | null)?.name, title) }
}

/**
 * A board's list order changed (Jason, 2026-12-03): refresh every site. A feed on any site may
 * show any board, and which feeds show which board is page content — 28 layout revalidations
 * are cheaper than working it out, as for alerts.
 */
const revalidateOnReorder: CollectionAfterChangeHook = async ({ doc, previousDoc, req }) => {
  if (JSON.stringify(doc.postOrder ?? null) !== JSON.stringify(previousDoc?.postOrder ?? null)) {
    await revalidateAllSites(req, `board ${String(doc.id)} order`)
  }
  return doc
}

export const PostBoards: CollectionConfig = {
  slug: 'post-boards',
  labels: { singular: 'Board', plural: 'Post boards' },
  graphQL: { singularName: 'PostBoard', pluralName: 'PostBoards' },
  admin: {
    /**
     * "Site · Folder → Board": the district picks boards for a feed across every site, where
     * "Athletics → Scores" alone could be any of 28. Schools see `title`, which is their own.
     * A renamed SITE is not carried into existing labels until each board is saved again.
     */
    useAsTitle: 'label',
    defaultColumns: ['label'],
    group: 'Content',
    hidden: ({ user }) => !isDistrictAdmin(user as AuthUser | null),
    /**
     * Managed on the Posts screen (Jason, 2026-12-03) — choosing, renaming, moving, deleting — so
     * these addresses send the district there (`ToPostsScreen`).
     */
    components: {
      views: {
        list: { Component: '/admin/Boards/ToPostsScreen#ListToPostsScreen' },
        edit: { root: { Component: '/admin/Boards/ToPostsScreen#DocumentToPostsScreen' } },
      },
    },
  },
  access: {
    read: schoolListReadAccess,
    create: districtOnly,
    update: districtOnly,
    delete: districtOnly,
  },
  hooks: {
    beforeChange: [placeInFolder],
    afterChange: [revalidateOnReorder],
    beforeDelete: [refuseDeletingBoardWithPosts],
  },
  endpoints: [moveInListEndpoint],
  fields: [
    {
      name: 'folder',
      type: 'relationship',
      relationTo: 'post-folders',
      required: true,
      // The site's own folders only — the hook refuses the rest.
      filterOptions: ({ data }) => {
        const tenant = (data as { tenant?: unknown } | undefined)?.tenant
        return tenant === undefined || tenant === null ? true : { tenant: { equals: tenant } }
      },
    },
    {
      name: 'name',
      type: 'text',
      required: true,
      admin: { description: 'What this board is called inside its folder, e.g. "News".' },
    },
    { name: 'title', type: 'text', admin: { hidden: true } },
    { name: 'label', type: 'text', admin: { hidden: true } },
    {
      /**
       * The board's list order (Jason, 2026-12-03): post ids, top first, set by Move up / Move
       * down on the Posts screen (`POST /api/post-boards/:id/move`). A post it does not name goes
       * on top. Null until the district first arranges the board: newest first.
       */
      name: 'postOrder',
      type: 'json',
      admin: { hidden: true },
    },
  ],
}
