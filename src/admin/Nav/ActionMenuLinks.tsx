'use client'

import { useNav } from '@payloadcms/ui'
import { useTenantSelection } from '@payloadcms/plugin-multi-tenant/client'
import { ChevronDown } from 'lucide-react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

import { LIBRARY_PATH } from '@/admin/Resources/file-library'
import { pageOnScreen, type SiteChoice } from '@/admin/SitePages/site-pages'

import {
  DISTRICT_MENU,
  OPEN_PANEL_EVENT,
  SCHOOL_MENU,
  isCurrent,
  type MenuItem,
  type PanelKind,
} from './action-menu'
import { isRecordScreen } from '@/admin/SitePicker/picked-site'
import pickerStyles from '@/admin/SitePicker/SitePicker.module.css'
import { pluginSite, usePickSite } from '@/admin/SitePicker/use-pick-site'

import styles from './Nav.module.css'
import { SiteFlyout, type Plane } from './SiteFlyout'

const PANEL = 'site-flyout'
/** The tab that brings a hidden panel back. */
const SHOW = 'panel-show'
const KINDS: readonly PanelKind[] = ['pages', 'boards', 'calendars', 'files', 'sites']

/**
 * The menu's links (`ActionMenu` reads the sites). Payload's `nav__link` class, so they sit with
 * the rest of the navigation; the current one is `aria-current`, as Payload marks its own.
 *
 * Pages, Announcements, Events and Files are BUTTONS: they slide out a list beside the menu (Jason,
 * 2026-11-18: a scrollable list, not a page with a select) that drills down in place
 * (`SiteFlyout`). A disclosure, not a modal: the button says whether it is open
 * (`aria-expanded`), the panel is a region labelled by its heading. Escape, a click outside, or
 * Close shut it and give focus back to whatever opened it; following a link out of it shuts it.
 *
 * DOCKED (Jason, 2026-12-03): choosing a board opens its posts on the Posts screen and the panel
 * STAYS, beside the screen rather than over it — the screen moves over by the panel's width
 * (`html[data-dd2-panel-docked]`, Nav.module.css) — so the boards stay in view while the posts
 * are worked on. Files the same (Jason, 2026-12-07): All Files or a folder opens on the library
 * screen, the folders beside it. And Pages (Jason, 2026-12-16): a page's form, the site's pages beside
 * it. Docked, a click on the screen does not shut it (nothing is
 * covered); Escape, Hide and the menu button still do, and leaving that screen does. Beside its own
 * screen the panel says HIDE, not Close, and a tab at the edge, "Show Pages", brings it back (Jason,
 * 2026-12-16); the tab is there too when such a screen is opened with no panel.
 *
 * The panel is PORTALLED to `<body>`: inside Payload's nav it would share the nav's stacking
 * context (and its `opacity: 0` while closed) and sit under the page. It starts at the nav's
 * inline end while the nav is open, at the window's edge while it is shut (`useNav`).
 *
 * A "Change site" / "Choose a folder" button on a screen opens the same panel
 * (`OpenPanelButton`, by `OPEN_PANEL_EVENT`).
 */
/** The Posts screen — where a chosen board's posts open, the panel docked beside them. */
const POSTS_SCREEN = '/admin/collections/posts'
/** Posts docks beside the Posts screen, Files beside the library, Pages beside any page's form. */
/** Where the panel is the whole width, so it cannot sit beside anything. */
const onPhone = (): boolean => window.matchMedia('(max-width: 768px)').matches

const docksHere = (kind: PanelKind | null, pathname: string): boolean =>
  (kind === 'boards' && pathname === POSTS_SCREEN) ||
  (kind === 'files' && pathname === LIBRARY_PATH) ||
  (kind === 'pages' && pageOnScreen(pathname) !== null)

/**
 * The docked panel, carried across a remount: Payload builds a new menu when the screen's template
 * changes (the dashboard → a list), so state alone would drop the panel just as the board's posts
 * open. A module variable — this page's own memory, not storage — set when a board is chosen and
 * cleared whenever the panel shuts.
 */
let carried: PanelKind | null = null

const noSubscription = () => () => undefined
const inBrowser = () => true
const onServer = () => false

export const ActionMenuLinks = ({
  plane,
  given: givenMenu,
  sites,
  picked: given = null,
  recordSite = null,
}: {
  plane: Plane
  /** A contributor's own items, in place of the plane's. */
  given?: readonly MenuItem[]
  sites: readonly SiteChoice[]
  /** The site the district has picked; null is every site (`src/admin/SitePicker/picked-site.ts`). */
  picked?: string | null
  /** With no site picked: the site of the one-per-site record on the screen, or null. */
  recordSite?: string | null
}) => {
  const pathname = usePathname()
  const params = useSearchParams()
  const current = params.get('site')
  const onPostsScreen = pathname === POSTS_SCREEN
  const onLibraryScreen = pathname === LIBRARY_PATH
  const currentBoard = onPostsScreen ? params.get('board') : null
  const currentFolder = onLibraryScreen ? params.get('folder') : null
  const [kind, setKind] = useState<PanelKind | null>(() =>
    docksHere(carried, pathname) ? carried : null,
  )
  const [docked, setDocked] = useState(() => docksHere(carried, pathname))
  /** Mounted already docked: the panel puts focus back on the chosen item, not its heading. */
  const [resumed] = useState(() => docksHere(carried, pathname))
  /** Files opened on its folders ("Choose a folder" on the library). */
  const [atFolders, setAtFolders] = useState(false)
  const opener = useRef<HTMLElement | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const { navOpen } = useNav()
  const menu = givenMenu ?? (plane === 'district' ? DISTRICT_MENU : SCHOOL_MENU)

  /**
   * A pick made on this screen, shown at once: on a record's the screen is not read again (`usePickSite`), so
   * what the server said when it opened is out of date. The next screen brings its own.
   */
  const [pickedHere, setPickedHere] = useState<{ site: string | null; on: string } | null>(null)
  const picked = pickedHere?.on === pathname ? pickedHere.site : given

  /**
   * THE PICK IS PUT BACK on leaving a record (Jason, 2026-12-16). The tenant plugin moves its own site to that of
   * whatever page or post is opened, and its lists filter by it: without this, a School B page opened
   * from Approvals would leave every list on School B. Once for each screen, not whenever the plugin's
   * changes: on a record's screen it is right to differ.
   */
  const { selectedTenantID, setTenant } = useTenantSelection()
  const onRecord = isRecordScreen(pathname)
  const pluginIsOn = useRef(selectedTenantID)
  useEffect(() => {
    pluginIsOn.current = selectedTenantID
  }, [selectedTenantID])
  useEffect(() => {
    if (plane !== 'district' || onRecord) return
    const want = pluginSite(picked)
    if (pluginIsOn.current !== want) setTenant({ id: want, refresh: true })
  }, [plane, onRecord, pathname, picked, setTenant])
  /**
   * A one-per-site record (Site settings, Menus…) opened with no site chosen: the plugin would choose the FIRST
   * site and read the screen again a moment later, and Payload then replaces everything in the form, so
   * what was ticked or typed in that moment was undone (found 2026-12-16). Told the record's own site
   * first, here because the menu is there before the form's fields are, it has nothing to choose. Its
   * cookie is taken back out: with none when the screen was asked for, the plugin takes one now for a
   * leftover and reads the screen again all the same.
   */
  useEffect(() => {
    if (recordSite === null || pluginIsOn.current !== undefined) return
    setTenant({ id: pluginSite(recordSite), refresh: false })
    document.cookie = 'payload-tenant=; path=/; max-age=0'
  }, [recordSite, setTenant])
  const pickSite = usePickSite()
  const pick = (site: string | null) => {
    setPickedHere({ site, on: pathname })
    pickSite(site)
  }
  /** ALWAYS THE PICK, on every screen: whose page or post is open is said on its own form (`SiteNameField`). */
  const siteName = sites.find(({ id }) => id === picked)?.name ?? 'All sites'

  /** Beside its own screen it opens docked; anywhere else over the screen, until something is chosen. */
  const open = useCallback(
    (next: PanelKind, folders = false) => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setAtFolders(folders)
      setKind(next)
      setDocked(docksHere(next, pathname) && !onPhone())
    },
    [pathname],
  )
  const close = useCallback((giveFocusBack: boolean) => {
    carried = null
    setKind(null)
    setDocked(false)
    if (giveFocusBack) opener.current?.focus()
  }, [])
  /** "Hide", while docked: focus goes to the tab that brings it back. */
  const hidden = useRef(false)
  const hide = useCallback(() => {
    hidden.current = true
    close(false)
  }, [close])
  useEffect(() => {
    if (kind !== null || !hidden.current) return
    hidden.current = false
    document.getElementById(SHOW)?.focus()
  }, [kind])

  // Docked beside its screen; leaving that screen (a post's form, another menu item) shuts it.
  // Adjusted as the address changes, while rendering — React's pattern for state that follows a
  // prop — not in an effect, which would paint the docked panel over the next screen first.
  const [seenPath, setSeenPath] = useState(pathname)
  if (seenPath !== pathname) {
    setSeenPath(pathname)
    if (docked && !docksHere(kind, pathname)) {
      setKind(null)
      setDocked(false)
    }
  }
  const isDocked = docked && docksHere(kind, pathname)
  /** The menu item whose panel belongs beside this screen. */
  const beside = menu.find((item) => docksHere(item.panel ?? null, pathname))
  /** `document` exists only in the browser; the first render is the server's. */
  const mounted = useSyncExternalStore(noSubscription, inBrowser, onServer)
  // Shut, however it shut: nothing to carry to the next menu.
  useEffect(() => {
    if (kind === null) carried = null
  }, [kind])
  useEffect(() => {
    const root = document.documentElement
    if (isDocked) root.dataset.dd2PanelDocked = 'true'
    else delete root.dataset.dd2PanelDocked
    return () => {
      delete root.dataset.dd2PanelDocked
    }
  }, [isDocked])

  // A "Change site" / "Choose a folder" button elsewhere on the screen.
  useEffect(() => {
    const onAsk = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail
      const asked =
        typeof detail === 'object' && detail !== null ? (detail as { kind?: unknown }) : null
      const named = asked ? asked.kind : detail
      if (KINDS.includes(named as PanelKind))
        open(named as PanelKind, (asked as { atFolders?: unknown } | null)?.atFolders === true)
    }
    window.addEventListener(OPEN_PANEL_EVENT, onAsk)
    return () => window.removeEventListener(OPEN_PANEL_EVENT, onAsk)
  }, [open])

  // Open (the panel focuses its own heading): Escape or a click outside shuts it.
  useEffect(() => {
    if (kind === null) return
    // Under one of Payload's drawers (Add Section, a link …) the panel is not drawn (`Nav.module.css`), and
    // Escape is the drawer's. Read on the way down: by the time `onKey` runs the drawer may be shut.
    let covered = false
    const onKeyFirst = () => {
      covered = panel.current !== null && getComputedStyle(panel.current).visibility === 'hidden'
    }
    const onKey = (event: KeyboardEvent) => {
      if (covered) return
      // A dialog over the whole screen (Page settings) takes its own Escape: the panel is inert behind
      // it, or it has just closed and said so.
      if (event.defaultPrevented || panel.current?.closest('[inert]')) return
      // An open dialog in the panel takes its own Escape; the panel stays.
      if (event.key === 'Escape' && !panel.current?.querySelector('dialog[open]')) {
        if (isDocked) hide()
        else close(true)
      }
    }
    const onPointer = (event: PointerEvent) => {
      const at = event.target as Node
      if (isDocked) return
      if (!panel.current?.contains(at) && !opener.current?.contains(at)) close(false)
    }
    document.addEventListener('keydown', onKeyFirst, true)
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKeyFirst, true)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [kind, close, hide, isDocked])

  return (
    <>
      {plane === 'district' ? (
        <button
          aria-controls={kind === 'sites' ? PANEL : undefined}
          aria-expanded={kind === 'sites'}
          className={pickerStyles.box}
          id="picked-site"
          onClick={() => (kind === 'sites' ? close(false) : open('sites'))}
          type="button"
        >
          <span className={pickerStyles.label}>Site</span>
          <span className={pickerStyles.name}>
            {siteName}
            <ChevronDown aria-hidden="true" size={18} />
          </span>
        </button>
      ) : null}
      <ul
        aria-label={plane === 'district' ? 'District' : givenMenu ? 'Your site' : 'Your school'}
        className={styles.menu}
        id="action-menu"
      >
        {menu.map((item) => {
          const opens = item.panel
          return (
            <li key={item.id}>
              {opens ? (
                <button
                  aria-controls={PANEL}
                  aria-current={isCurrent(item, pathname) ? 'page' : undefined}
                  aria-expanded={kind === opens}
                  className={`nav__link ${styles.menuItem} ${styles.menuButton}`}
                  id={item.id}
                  onClick={() => (kind === opens ? close(false) : open(opens))}
                  type="button"
                >
                  {item.label}
                </button>
              ) : (
                <Link
                  aria-current={isCurrent(item, pathname) ? 'page' : undefined}
                  className={`nav__link ${styles.menuItem}`}
                  href={item.href}
                  id={item.id}
                  prefetch={false}
                >
                  {item.label}
                </Link>
              )}
            </li>
          )
        })}
      </ul>

      {/* Hidden, or not opened yet, beside a screen it belongs to: a tab at its edge brings it. */}
      {mounted && kind === null && beside?.panel
        ? createPortal(
            <button
              className={styles.show}
              data-beside-nav={navOpen}
              id={SHOW}
              onClick={() => beside.panel && open(beside.panel)}
              type="button"
            >
              <span className={styles.showLabel}>Show {beside.label}</span>
            </button>,
            document.body,
          )
        : null}

      {kind === null
        ? null
        : createPortal(
            <div
              aria-labelledby={`${PANEL}-title`}
              className={styles.flyout}
              data-beside-nav={navOpen}
              id={PANEL}
              ref={panel}
              role="region"
            >
              <SiteFlyout
                current={current}
                currentBoard={currentBoard}
                currentFolder={currentFolder}
                currentPage={pageOnScreen(pathname)}
                onLibraryScreen={onLibraryScreen}
                onPostsScreen={onPostsScreen}
                key={`${kind}${atFolders ? '-folders' : ''}`}
                kind={kind}
                startAtFolders={atFolders}
                docked={isDocked}
                onClose={() => (isDocked ? hide() : close(true))}
                onLeave={() => close(false)}
                onStay={() => {
                  // On a phone the panel is the whole width: staying would hide what was chosen.
                  if (onPhone()) return close(false)
                  carried = kind
                  setDocked(true)
                }}
                resumed={resumed}
                onPick={(site) => {
                  pick(site)
                  if (kind === 'sites') close(true)
                }}
                picked={picked}
                plane={plane}
                sites={sites}
              />
            </div>,
            document.body,
          )}
    </>
  )
}
