import type { SiteNode } from '@/admin/Boards/board-tree'

/**
 * The pure decisions under the announcements screen (Jason, 2026-11-04) — Finalsite's Posts
 * module: a site's folders, a folder's boards, a board's posts, and "Create post" at the top right
 * starting a post on that board. `AnnouncementsView` renders these; it decides nothing.
 */

const POSTS = '/admin/collections/posts'
const NEW_POST = '/admin/new-post'

/** The board named in the address — one plain number, or nothing. */
export const boardFromQuery = (query: unknown): string | null => {
  if (typeof query !== 'object' || query === null) return null
  const board = (query as { board?: unknown }).board
  return typeof board === 'string' && /^\d+$/.test(board) ? board : null
}

/** A board, open on the announcements screen. */
export const boardHref = (board: string): string => `${POSTS}?board=${board}`

/**
 * New announcement, on its own screen (Jason, 2026-12-02) — `NewPostView`. Started on a board it
 * shows only that board and asks for the headline; started anywhere else it asks for the board
 * first. Entering the headline creates the post on that board, so autosave covers the words from
 * the first keystroke; then its own form opens. Payload's create form is not used: it asks create
 * access with no site named, which a school manager is refused (by design — `postsCreateAccess`),
 * and it cannot autosave before the post's address exists.
 */
export const newPostHref = (board?: string | null): string =>
  board ? `${NEW_POST}?board=${board}` : NEW_POST

/**
 * The post's own form, opened to create a post on a board (Jason, 2026-12-02): the headline and
 * the words on one screen, and the post created on its first save. The board fills in from the
 * address (`boardFromCreateQuery`).
 */
export const createPostFormHref = (board: string): string => `${POSTS}/create?board=${board}`

/** An old "Create post" address (`?new=1`) — the screen sends it on to `newPostHref`. */
export const wantsNewPost = (query: unknown): boolean =>
  typeof query === 'object' && query !== null && (query as { new?: unknown }).new === '1'

export type FoundBoard = { site: string; folder: string; board: string; folderId: string }

/** The chosen board with its site and folder, or null when the viewer's tree does not hold it. */
export const findBoard = (tree: readonly SiteNode[], id: string | null): FoundBoard | null => {
  if (id === null) return null
  for (const site of tree) {
    for (const folder of site.folders) {
      const board = folder.boards.find((b) => b.id === id)
      if (board) {
        return { site: site.name, folder: folder.name, board: board.name, folderId: folder.id }
      }
    }
  }
  return null
}

/** The viewer's only board, if they have exactly one — the screen opens straight onto it. */
export const soleBoard = (tree: readonly SiteNode[]): string | null => {
  const all = tree.flatMap((site) => site.folders.flatMap((folder) => folder.boards))
  return all.length === 1 ? all[0]!.id : null
}

export type Audience = 'district' | 'school'

/**
 * Where a post stands, in one or two words. A waiting change comes first even on a published
 * post — it is what someone has to act on. A school is told in its own words: no "draft", no
 * "publish" (`04` §2.1).
 */
export const announcementStatus = (
  doc: { _status?: unknown; reviewState?: unknown },
  audience: Audience,
): string => {
  const school = audience === 'school'
  if (doc.reviewState === 'submitted') return school ? 'Sent for approval' : 'Waiting for approval'
  if (doc.reviewState === 'changes-requested') return school ? 'Needs changes' : 'Sent back'
  if (doc.reviewState === 'scheduled') return school ? 'Approved, goes live later' : 'Scheduled'
  if (doc._status === 'published') return school ? 'On the website' : 'Published'
  return school ? 'Not sent yet' : 'Draft'
}

/** The viewer's tree with only the sites and folders that hold a board — the choices to post on. */
const withBoards = (tree: readonly SiteNode[]): SiteNode[] =>
  tree.flatMap((site) => {
    const folders = site.folders.filter((folder) => folder.boards.length > 0)
    return folders.length > 0 ? [{ ...site, folders }] : []
  })

export type NewPostStep =
  | { step: 'write'; board: FoundBoard & { id: string } }
  | { step: 'choose'; tree: SiteNode[]; refused: boolean }
  | { step: 'none' }

/**
 * Which step of New announcement to show (Jason, 2026-12-02: the board comes first). The board
 * named in the address, if the viewer can see it; else their only board; else the choice — saying
 * so when a named board could not be opened.
 */
export const newPostStep = (tree: readonly SiteNode[], asked: string | null): NewPostStep => {
  const choices = withBoards(tree)
  if (choices.length === 0) return { step: 'none' }

  const id = asked ?? soleBoard(choices)
  const found = findBoard(choices, id)
  if (found && id !== null) return { step: 'write', board: { id, ...found } }

  return { step: 'choose', tree: choices, refused: asked !== null }
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** A check's answer: the value to save, or the one sentence the dialog shows. */
export type Checked<T> = ({ ok: true } & T) | { ok: false; error: string }

const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase()

/**
 * Renaming a board (Jason, 2026-12-03): a name, not another board's in its folder (any case).
 * Its own name in another case is a rename.
 */
export const checkBoardRename = (
  value: unknown,
  board: string,
  site: SiteNode,
): Checked<{ name: string }> => {
  const name = text(value)
  if (name === '') return { ok: false, error: 'Give the board a name.' }
  const folder = site.folders.find((f) => f.boards.some((b) => b.id === board))
  if (folder?.boards.some((b) => b.id !== board && same(b.name, name))) {
    return { ok: false, error: 'This folder already has a board called that.' }
  }
  return { ok: true, name }
}

/**
 * Add a folder (Jason, 2026-12-07: the Boards panel's "Add a folder"): one of the viewer's sites,
 * and a name not already one of its folders' (any case).
 */
export const checkNewFolder = (
  input: { site: unknown; name: unknown },
  tree: readonly SiteNode[],
): Checked<{ site: string; name: string }> => {
  const site = tree.find((s) => s.id === text(input.site))
  if (!site) return { ok: false, error: 'Choose a site.' }
  const name = text(input.name)
  if (name === '') return { ok: false, error: 'Give the folder a name.' }
  if (site.folders.some((f) => same(f.name, name))) {
    return { ok: false, error: 'This site already has a folder called that.' }
  }
  return { ok: true, site: site.id, name }
}

/** A folder's "Add a board": a name, not one of that folder's boards' (any case). */
export const checkBoardInFolder = (
  value: unknown,
  folder: string,
  site: SiteNode,
): Checked<{ name: string }> => {
  const name = text(value)
  if (name === '') return { ok: false, error: 'Give the board a name.' }
  if (site.folders.find((f) => f.id === folder)?.boards.some((b) => same(b.name, name))) {
    return { ok: false, error: 'This folder already has a board called that.' }
  }
  return { ok: true, name }
}

/**
 * Moving a board to another folder of its site, or a new one (Jason, 2026-12-03). Its posts go
 * with it. Not its own folder; not a new folder the site already has; not a folder with a board of
 * the same name.
 */
export const checkBoardMove = (
  input: { folder: unknown; newFolder: unknown },
  board: string,
  site: SiteNode,
): Checked<{ folder: { id: string } | { name: string } }> => {
  const choice = text(input.folder)
  const own = site.folders.find((f) => f.boards.some((b) => b.id === board))
  const moving = own?.boards.find((b) => b.id === board)
  if (choice === 'new') {
    const name = text(input.newFolder)
    if (name === '') return { ok: false, error: 'Name the new folder.' }
    if (site.folders.some((f) => same(f.name, name))) {
      return { ok: false, error: 'This site already has a folder called that. Choose it instead.' }
    }
    return { ok: true, folder: { name } }
  }
  const folder = site.folders.find((f) => f.id === choice)
  if (!folder) return { ok: false, error: 'Choose a folder, or make a new one.' }
  if (folder.id === own?.id)
    return { ok: false, error: 'It is already in this folder. Choose another.' }
  if (moving && folder.boards.some((b) => same(b.name, moving.name))) {
    return { ok: false, error: `That folder already has a board called “${moving.name}”.` }
  }
  return { ok: true, folder: { id: folder.id } }
}

/** Renaming a folder (Jason, 2026-12-03): a name, not another folder's of its site (any case). */
export const checkFolderRename = (
  value: unknown,
  folder: string,
  site: SiteNode,
): Checked<{ name: string }> => {
  const name = text(value)
  if (name === '') return { ok: false, error: 'Give the folder a name.' }
  if (site.folders.some((f) => f.id !== folder && same(f.name, name))) {
    return { ok: false, error: 'This site already has a folder called that.' }
  }
  return { ok: true, name }
}

/**
 * Whether to offer Delete on a post (Jason, 2026-12-02). The district deletes any post; a school
 * manager only one never live — no `publishedDate` (stamped on first publish, kept after), not
 * published now, not approved for later. The SERVER decides (`postsDeleteAccess` and
 * `schoolDeletesOnlyNeverLive`); this keeps a button off the screen that would be refused.
 */
export const canDeletePost = ({
  district,
  publishedDate,
  status,
  reviewState,
}: {
  district: boolean
  publishedDate: unknown
  status: unknown
  reviewState: unknown
}): boolean =>
  district ||
  ((publishedDate === null || publishedDate === undefined || publishedDate === '') &&
    status !== 'published' &&
    reviewState !== 'scheduled')

/**
 * A post's image beside its title in the Posts lists (Jason, 2026-12-07): the library's small
 * `thumbnail` size, else the image itself; nothing for a document or a missing file.
 */
export const thumbnailSrc = (
  doc: { kind?: unknown; url?: unknown; sizes?: { thumbnail?: { url?: unknown } } } | null,
): string | null => {
  if (!doc || doc.kind === 'document') return null
  const small = doc.sizes?.thumbnail?.url
  if (typeof small === 'string' && small !== '') return small
  return typeof doc.url === 'string' && doc.url !== '' ? doc.url : null
}
