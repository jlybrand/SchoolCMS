import { APIError, type CollectionAfterChangeHook, type CollectionBeforeDeleteHook } from 'payload'

import { isDeletingSite } from './tenant-delete'

/**
 * File library folders (Jason, 2026-12-07). Every file is in a folder (`folderProblems`), so a
 * folder that still holds files cannot be deleted — nor one with folders inside it. Refused here,
 * in the hook, so no route gets round it: the Files panel, REST, GraphQL, or a script with access
 * overridden. The refusal says what to do first.
 *
 * Deleting a SITE removes its folders once its files are gone (`tenant-delete.ts`), in no
 * particular order, so a folder inside another one does not stand in its way there.
 */

const counted = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export const refuseDeletingFileFolderInUse: CollectionBeforeDeleteHook = async ({ id, req }) => {
  if (isDeletingSite(req)) return
  const count = (collection: 'resources' | 'resource-folders', field: 'folder' | 'parent') =>
    req.payload
      .count({ collection, where: { [field]: { equals: id } }, overrideAccess: true, req })
      .then((r) => r.totalDocs)
  const [files, folders] = await Promise.all([
    count('resources', 'folder'),
    count('resource-folders', 'parent'),
  ])
  if (files + folders === 0) return
  const held = [
    files > 0 ? counted(files, 'file', 'files') : null,
    folders > 0 ? counted(folders, 'folder', 'folders') : null,
  ]
    .filter(Boolean)
    .join(' and ')
  const inside = folders > 0 ? ' inside it' : ''
  const them = files + folders === 1 ? 'it' : 'them'
  // Public, so its own words reach the panel (as `refuseDeletingBoardWithPosts`).
  throw new APIError(
    `This folder has ${held}${inside}. Move or delete ${them} first.`,
    409,
    null,
    true,
  )
}

/**
 * A folder's `label` is its whole path ("Forms › Enrollment"), worked out as it is saved. Renamed
 * or moved, the folders inside it are saved again, so their paths follow — each in turn carrying
 * it further down.
 */
export const relabelFoldersInside: CollectionAfterChangeHook = async ({
  doc,
  previousDoc,
  operation,
  req,
}) => {
  if (operation !== 'update') return doc
  if (doc.label === previousDoc?.label) return doc
  const { docs } = await req.payload.find({
    collection: 'resource-folders',
    where: { parent: { equals: doc.id } },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    select: { name: true },
    req,
  })
  for (const child of docs) {
    await req.payload.update({
      collection: 'resource-folders',
      id: child.id,
      data: { name: child.name },
      depth: 0,
      overrideAccess: true,
      req,
    })
  }
  return doc
}
