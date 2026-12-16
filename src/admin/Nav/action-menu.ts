import { ADMIN_SETTINGS, ADMINISTRATION_PATH } from '@/admin/Administration/administration'
import { ALL_MEETINGS_PATH, MEETING_COLLECTIONS } from '@/admin/Meetings/all-meetings'
import { SITE_SETTING_COLLECTIONS, SITE_SETTINGS_PATH } from '@/admin/SiteSettings/site-settings'
import { STAFF_LISTS, STAFF_PATH } from '@/admin/Staff/staff'

/**
 * The short menus of actions at the top of the side navigation (Jason, 2026-11-13; scope settled
 * 2026-11-18) — PURE. Verbs, not collections: Payload's collection list is folded under
 * "Everything else" below. The district's, and a school manager's — the same, less what is the
 * district's (Jason, 2026-11-18: "school should get a similar workflow").
 *
 * `panel` items slide out a list beside the menu that drills down in place (`SiteFlyout`): a
 * site's pages, the boards, the calendars, or every folder and its files. The rest are links. The ids are the
 * ones Approvals and the file library already had, so links to them keep working.
 */

/** What the panel beside the menu lists: a site's pages, every board, calendar or folder, the sites. */
export type PanelKind = 'pages' | 'boards' | 'calendars' | 'files' | 'sites'

export type MenuItem = {
  id: string
  label: string
  href: string
  /** Also current on these paths (and anything under them). */
  also?: readonly string[]
  panel?: PanelKind
  /** The collection this item stands for, so "Everything else" does not list it again. */
  collection?: string
  /** Other collections managed from this item's screens — not listed in "Everything else" either. */
  covers?: readonly string[]
}

/**
 * The event a "Change site" / "Choose a folder" button on a screen sends, so it opens the same
 * panel the menu does: `new CustomEvent(OPEN_PANEL_EVENT, { detail: kind })` on `window` — or
 * `{ kind: 'files', atFolders: true }` to open Files on its folders.
 */
export const OPEN_PANEL_EVENT = 'dd2:open-panel'

const PAGES: MenuItem = {
  id: 'nav-menu-pages',
  label: 'Pages',
  href: '/admin/collections/pages',
  also: ['/admin/update-page', '/admin/new-page'],
  panel: 'pages',
  collection: 'pages',
}
const ANNOUNCEMENTS: MenuItem = {
  id: 'nav-menu-posts',
  label: 'Posts',
  href: '/admin/collections/posts',
  also: ['/admin/new-post'],
  panel: 'boards',
  collection: 'posts',
  // Boards and folders are managed on the Posts screen (Jason, 2026-12-03).
  covers: ['post-boards', 'post-folders'],
}
const EVENTS: MenuItem = {
  id: 'nav-menu-events',
  label: 'Events',
  href: '/admin/collections/events',
  also: ['/admin/new-event', '/admin/collections/calendars'],
  panel: 'calendars',
  collection: 'events',
  // Managed from the drawer, which lists them (Jason, 2026-12-16).
  covers: ['calendars'],
}
const FILES: MenuItem = {
  id: 'nav-file-library',
  label: 'Files',
  href: '/admin/file-library',
  also: ['/admin/collections/resources', '/admin/upload-file', '/admin/replace-file'],
  panel: 'files',
  collection: 'resources',
  // Added, renamed and deleted in the drawer.
  covers: ['resource-folders'],
}

/** Every site's meetings, with their agendas and minutes, on one screen (Jason, 2026-12-16). */
const MEETINGS: MenuItem = {
  id: 'nav-menu-meetings',
  label: 'Meetings',
  href: ALL_MEETINGS_PATH,
  also: ['/admin/meetings', ...MEETING_COLLECTIONS.map((slug) => `/admin/collections/${slug}`)],
  collection: 'meetings',
  covers: MEETING_COLLECTIONS,
}

/** The lists of people (Jason, 2026-12-16). */
const STAFF: MenuItem = {
  id: 'nav-menu-staff',
  label: 'Staff',
  href: STAFF_PATH,
  also: STAFF_LISTS.map(({ href }) => href),
  collection: 'people',
  covers: STAFF_LISTS.map(({ slug }) => slug),
}

/** The picked site's settings, all on one screen (Jason, 2026-12-16). */
const SITE_SETTINGS_ITEM: MenuItem = {
  id: 'nav-menu-site-settings',
  label: 'Site settings',
  href: SITE_SETTINGS_PATH,
  also: Object.keys(SITE_SETTING_COLLECTIONS).map((slug) => `/admin/collections/${slug}`),
  collection: 'settings',
  covers: Object.keys(SITE_SETTING_COLLECTIONS),
}

/** The district's settings, all on one screen (Jason, 2026-12-16); Users is one of them. */
const ADMINISTRATION_ITEM: MenuItem = {
  id: 'nav-menu-administration',
  label: 'Administration',
  href: ADMINISTRATION_PATH,
  also: ADMIN_SETTINGS.flatMap(({ href, also }) => [href, ...(also ? [also] : [])]),
  collection: 'users',
  covers: ADMIN_SETTINGS.map(({ slug }) => slug),
}

export const DISTRICT_MENU: readonly MenuItem[] = [
  { id: 'nav-approvals', label: 'Approvals', href: '/admin/approvals' },
  PAGES,
  ANNOUNCEMENTS,
  EVENTS,
  FILES,
  {
    id: 'nav-menu-alerts',
    label: 'Alerts',
    href: '/admin/collections/alerts',
    collection: 'alerts',
  },
  MEETINGS,
  STAFF,
  SITE_SETTINGS_ITEM,
  ADMINISTRATION_ITEM,
]

export const SCHOOL_MENU: readonly MenuItem[] = [PAGES, ANNOUNCEMENTS, EVENTS, FILES]

const under = (pathname: string, base: string): boolean =>
  pathname === base || pathname.startsWith(`${base}/`)

export const isCurrent = (item: MenuItem, pathname: string): boolean =>
  [item.href, ...(item.also ?? [])].some((base) => under(pathname, base))

type NavGroup<E extends { slug: string }> = { label: string; entities: E[] }

/**
 * Payload's groups, less every collection the menu above already opens (Jason, 2026-12-01: no
 * item twice in the side menu); a group left empty is dropped.
 */
export const everythingElse = <E extends { slug: string }, G extends NavGroup<E>>(
  groups: readonly G[],
  menu: readonly MenuItem[],
): G[] => {
  const inMenu = new Set(
    menu.flatMap((item) => [...(item.collection ? [item.collection] : []), ...(item.covers ?? [])]),
  )
  return groups
    .map((group) => ({ ...group, entities: group.entities.filter((e) => !inMenu.has(e.slug)) }))
    .filter((group) => group.entities.length > 0)
}
