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

export type NewBoardInput = {
  site: unknown
  /** A folder id of the site, or `new`. */
  folder: unknown
  newFolder: unknown
  name: unknown
}

type NewBoardField = 'site' | 'folder' | 'newFolder' | 'name'

export type NewBoardCheck =
  | { ok: true; site: string; folder: { id: string } | { name: string }; name: string }
  | { ok: false; errors: Partial<Record<NewBoardField, string>> }

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/**
 * What a new board needs (Jason, 2026-12-02): a site the viewer has, one of THAT site's folders
 * or a new one named, and a name not already used in the folder. Every problem at once, in the
 * words the form shows. The collection's own hook still refuses a folder of another site — this
 * is the editor's answer, not the guarantee.
 */
export const checkNewBoard = (input: NewBoardInput, tree: readonly SiteNode[]): NewBoardCheck => {
  const site = tree.find((s) => s.id === text(input.site))
  if (!site) return { ok: false, errors: { site: 'Choose a site.' } }

  const errors: Partial<Record<NewBoardField, string>> = {}
  const name = text(input.name)
  const choice = text(input.folder)
  const newFolder = text(input.newFolder)
  const folder = choice === 'new' ? null : site.folders.find((f) => f.id === choice)

  if (choice === 'new') {
    if (newFolder === '') errors.newFolder = 'Name the new folder.'
  } else if (!folder) {
    errors.folder = 'Choose a folder, or make a new one.'
  }

  if (name === '') {
    errors.name = 'Give the board a name.'
  } else if (folder?.boards.some((b) => b.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    errors.name = 'This folder already has a board called that.'
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors }
  return {
    ok: true,
    site: site.id,
    folder: folder ? { id: folder.id } : { name: newFolder },
    name,
  }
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
