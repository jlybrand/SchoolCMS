import {
  folderTree,
  libraryHref,
  type FlatFolder,
  type FolderNode,
  type FolderRow,
} from '@/admin/Resources/file-library'
import { boardTree, type SiteNode } from '@/admin/Boards/board-tree'
import { feedNote } from '@/lib/feed-source'
import type { SiteChoice } from '@/admin/SitePages/site-pages'

/**
 * The "Choose a site" panel's drill-down (Jason, 2026-11-18) — PURE. Each level replaces the one
 * before it in the panel: Pages goes sites → the site's pages; Posts opens on every board (a
 * board opens on the Posts screen, the panel beside it);
 * Events on every calendar;
 * Files opens on All Files / Folders (Jason, 2026-12-07); Folders lists EVERY folder, under each
 * site's name, and a folder opens its files on the library screen. These say what each level asks
 * the REST API for (read AS THE USER, so access decides) and where a folder leads. The panel
 * itself is `SiteFlyout`.
 */

const query = (base: string, collection: string, entries: readonly [string, string][]): string =>
  `${base}/${collection}?${new URLSearchParams([...entries]).toString()}`

const select = (...fields: string[]): [string, string][] =>
  fields.map((f) => [`select[${f}]`, 'true'])

/** A site's pages, drafts included (a page not live yet is listed too). */
export const pagesQuery = (api: string, site: string): string =>
  query(api, 'pages', [
    ['where[tenant][equals]', site],
    ['draft', 'true'],
    ['depth', '0'],
    ['pagination', 'false'],
    ...select('title', 'slug', 'parent', '_status', 'reviewState'),
  ])

/** The ids of a site's pages that are on it now: the list above reads each one's newest version. */
export const livePagesQuery = (api: string, site: string): string =>
  query(api, 'pages', [
    ['where[and][0][tenant][equals]', site],
    ['where[and][1][_status][equals]', 'published'],
    ['depth', '0'],
    ['pagination', 'false'],
    ...select('_status'),
  ])

/** Which site a page is on, for opening the panel beside it. */
export const pageSiteQuery = (api: string, page: string): string =>
  `${api}/pages/${page}?${new URLSearchParams([['draft', 'true'], ['depth', '0'], ...select('tenant')]).toString()}`

/** Every site's library folders, with the site each is on. */
export const allFoldersQuery = (api: string): string =>
  query(api, 'resource-folders', [
    ['depth', '0'],
    ['pagination', 'false'],
    ...select('name', 'parent', 'tenant'),
  ])

export type SiteFolders = { site: SiteChoice; folders: FolderNode[] }

const idOf = (value: unknown): string | null => {
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  if (typeof value === 'object' && value !== null && 'id' in value)
    return String((value as { id: unknown }).id)
  return null
}

/**
 * The folders under each site's name, in the sites' order (the district first, then A–Z), each
 * site's nested by `folderTree`. EVERY site is listed, one with no folders too (Jason, 2026-12-07:
 * a site's top-level folder is added under its name); a folder on a site not in the list is not.
 */
export const foldersBySite = (
  rows: readonly (FolderRow & { tenant?: unknown })[],
  sites: readonly SiteChoice[],
): SiteFolders[] => {
  const bySite = new Map<string, FolderRow[]>()
  for (const row of rows) {
    const site = idOf(row.tenant)
    if (site === null) continue
    bySite.set(site, [...(bySite.get(site) ?? []), row])
  }
  return sites.map((site) => ({ site, folders: folderTree(bySite.get(site.id) ?? []) }))
}

/** Every announcement board folder, with its site (`post-folders`, not the file library's). */
export const boardFoldersQuery = (api: string): string =>
  query(api, 'post-folders', [['depth', '0'], ['pagination', 'false'], ...select('name', 'tenant')])

/** Every announcement board, with its folder and site. */
export const boardsQuery = (api: string): string =>
  query(api, 'post-boards', [
    ['depth', '0'],
    ['pagination', 'false'],
    ...select('name', 'folder', 'tenant'),
  ])

/**
 * Site → folder → board (`boardTree`), in the sites' order — the district first, then A–Z. An
 * EMPTY folder is kept (Jason, 2026-12-07: its ⋯ menu is where it is given a board or deleted); a
 * site with no folders is left out.
 */
export const boardsBySite = (
  folders: readonly { id: unknown; name?: unknown; tenant?: unknown }[],
  boards: readonly { id: unknown; name?: unknown; folder?: unknown }[],
  sites: readonly SiteChoice[],
): SiteNode[] => {
  const tree = new Map(boardTree(sites, folders, boards).map((site) => [site.id, site]))
  return sites.flatMap((site) => {
    const node = tree.get(site.id)
    return node && node.folders.length > 0 ? [node] : []
  })
}

/** Every calendar, with its site, whether it is the main one, and where an imported one comes from. */
export const calendarsQuery = (api: string): string =>
  query(api, 'calendars', [
    ['depth', '0'],
    ['pagination', 'false'],
    ...select('name', 'isMain', 'tenant', 'source', 'feedUrl'),
  ])

export type CalendarChoice = {
  id: string
  name: string
  main: boolean
  /** An imported calendar's "This calendar is a feed from …"; null for one added to here. */
  feed: string | null
}
export type SiteCalendars = { site: SiteChoice; calendars: CalendarChoice[] }

/**
 * The calendars under each site's name, in the sites' order, the site's main calendar first and
 * the rest A–Z. A site with none is left out, and so is a calendar on a site not in the list.
 */
export const calendarsBySite = (
  rows: readonly {
    id: unknown
    name?: unknown
    isMain?: unknown
    tenant?: unknown
    source?: unknown
    feedUrl?: unknown
  }[],
  sites: readonly SiteChoice[],
): SiteCalendars[] => {
  const bySite = new Map<string, CalendarChoice[]>()
  for (const row of rows) {
    const site = idOf(row.tenant)
    if (site === null) continue
    const name =
      typeof row.name === 'string' && row.name.trim() ? row.name : `Calendar ${String(row.id)}`
    bySite.set(site, [
      ...(bySite.get(site) ?? []),
      {
        id: String(row.id),
        name,
        main: row.isMain === true,
        feed: row.source === 'feed' ? feedNote(row.feedUrl) : null,
      },
    ])
  }
  return sites.flatMap((site) => {
    const own = bySite.get(site.id)
    if (!own) return []
    own.sort(
      (a, b) =>
        Number(b.main) - Number(a.main) ||
        a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
    )
    return [{ site, calendars: own }]
  })
}

/** A calendar's events: Payload's events list, filtered to it. */
export const calendarEventsHref = (calendar: string): string =>
  `/admin/collections/events?${new URLSearchParams([['where[calendar][equals]', calendar]]).toString()}`

/**
 * A folder's files open on the library screen, the panel docked beside them (Jason, 2026-12-07:
 * "when a folder is selected … files from that folder should be shown in the screen"). The
 * folder brings its own site.
 */
export const folderFilesHref = (folder: string): string =>
  libraryHref({ site: null, folder, q: '', kind: null, page: 1, file: null }, {})

/** Every folder, flat, with its site — what the folder dialogs check against. */
export const flatFolders = (
  rows: readonly { id: unknown; name?: unknown; parent?: unknown; tenant?: unknown }[],
): FlatFolder[] =>
  rows.flatMap((row) => {
    const site = idOf(row.tenant)
    if (site === null) return []
    const id = String(row.id)
    return [
      {
        id,
        name: typeof row.name === 'string' && row.name.trim() !== '' ? row.name : id,
        parent: idOf(row.parent),
        site,
      },
    ]
  })
