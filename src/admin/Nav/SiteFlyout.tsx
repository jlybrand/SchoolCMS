'use client'

import { useConfig } from '@payloadcms/ui'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import { boardTree } from '@/admin/Boards/board-tree'
import { LIBRARY_PATH } from '@/admin/Resources/file-library'
import { pageTree, type SiteChoice } from '@/admin/SitePages/site-pages'

import type { PanelKind } from './action-menu'
import { BoardsPanel } from './BoardsPanel'
import { FeedCalendarDialog } from './FeedCalendarDialog'
import { FilesPanel } from './FilesPanel'
import styles from './Nav.module.css'
import { PagesPanel } from './PagesPanel'
import {
  allFoldersQuery,
  boardFoldersQuery,
  boardsBySite,
  boardsQuery,
  calendarEventsHref,
  calendarsBySite,
  calendarsQuery,
  type CalendarChoice,
  flatFolders,
  foldersBySite,
  livePagesQuery,
  pageSiteQuery,
  pagesQuery,
} from './site-flyout'

export type Plane = 'district' | 'school'

type Named = { id: string; name: string }
type Step =
  | { level: 'sites' }
  | { level: 'pages'; site: Named }
  | { level: 'posts' }
  | { level: 'boards' }
  | { level: 'calendars' }
  | { level: 'files' }
  | { level: 'folders' }
  | { level: 'pick' }

type Row = { id: unknown; name?: unknown; tenant?: unknown; folder?: unknown; parent?: unknown }
/** Each address's rows; null when it failed. A level already read is kept, so Back is instant. */
type Loaded = Readonly<Record<string, unknown[] | null>>

const TITLE_ID = 'site-flyout-title'

/** The site whose page was last opened from the panel, for the panel built again beside that page. */
let pagesSite: string | null = null

/** What a level's heading says, and the line under it. */
const headingOf = (step: Step): { title: string; subtitle: string | null } => {
  switch (step.level) {
    case 'sites':
      return { title: 'Choose a site', subtitle: 'for Pages' }
    case 'pages':
      return { title: `Pages — ${step.site.name}`, subtitle: null }
    case 'posts':
      return { title: 'Posts', subtitle: null }
    case 'boards':
      return { title: 'Boards', subtitle: 'Folders and their boards' }
    case 'calendars':
      return { title: 'Events', subtitle: 'Choose a calendar' }
    case 'files':
      return { title: 'Files', subtitle: null }
    case 'folders':
      return { title: 'Folders', subtitle: 'Choose a folder' }
    case 'pick':
      return { title: 'Choose a site', subtitle: 'It stays chosen until you change it' }
  }
}

const calendarLabel = (calendar: CalendarChoice): ReactNode => (
  <>
    {calendar.name}
    {calendar.main ? <span className={styles.siteNote}> Main calendar</span> : null}
  </>
)

/**
 * Where each panel starts. One site — a school manager's — and Pages opens on its pages. Posts
 * opens on All Posts / Boards, or on the boards when a board's posts are on the screen already;
 * Files the same, on All Files / Folders, or on the folders when a folder's files are showing.
 */
const firstStep = (
  kind: PanelKind,
  sites: readonly SiteChoice[],
  currentBoard: string | null,
  /** A folder's files are showing, or the library asked for the folders. */
  atFolders: boolean,
  /** Built again beside a page just opened from it. */
  resumed: boolean,
  /** The site the district has picked: Pages opens on its pages. */
  picked: string | null,
): Step => {
  if (kind === 'sites') return { level: 'pick' }
  if (kind === 'boards') return currentBoard ? { level: 'boards' } : { level: 'posts' }
  if (kind === 'calendars') return { level: 'calendars' }
  if (kind === 'files') return atFolders ? { level: 'folders' } : { level: 'files' }
  const site =
    sites.length === 1
      ? sites[0]
      : (resumed && sites.find((s) => s.id === pagesSite)) || sites.find((s) => s.id === picked)
  return site ? { level: 'pages', site } : { level: 'sites' }
}

/**
 * The levels of the panel beside the menu (Jason, 2026-11-18): each one REPLACES the one before
 * it in the panel.
 * - Pages: the sites → a site's pages (`PagesPanel`; Jason, 2026-12-16): collapsed, each opening its
 *   form with the panel docked beside it, and added, moved and removed from their ⋯ buttons. Opened
 *   while a page's form is on the screen, it starts on that page's site.
 * - Posts (Jason, 2026-12-07): "All Posts" — every post, newest first, on the Posts screen — and
 *   "Boards", which replaces the panel with every folder and its boards (`BoardsPanel`), where
 *   folders and boards are added, renamed, moved and deleted from their ⋯ buttons. A board is a
 *   LINK to its posts on the Posts screen. Either way the panel STAYS, docked beside the screen
 *   (Jason, 2026-12-03: "keep the folders and boards visible") — `onStay`.
 * - Events: every calendar, under its site's name, the main one first (Jason: "a drawer with all
 *   calendars too"), each opening its events; "Add an event" above them. An imported calendar
 *   opens a dialog instead, "This calendar is a feed from …" (`FeedCalendarDialog`; Jason,
 *   2026-11-18: not in the list itself), with its events a link away.
 * - Files (Jason, 2026-12-07, as Posts): "All Files" — every file, newest first, on the library
 *   screen — and "Folders", which replaces the panel with every folder under its site's name
 *   (`FilesPanel`), where folders are added, changed and deleted from their ⋯ buttons. A folder
 *   is a LINK to its files on the library screen. Either way the panel stays, docked — `onStay`.
 *
 * Drilling in is a BUTTON (it changes the panel); leaving is a LINK (it changes the address, so
 * Back works). The heading names the level and takes focus on each change. Each level is read
 * over REST as the user (`site-flyout.ts`) — access decides, so a school manager sees their own
 * school's — with "Loading…" in a status until it arrives. Remounted per kind by its parent.
 */
export const SiteFlyout = ({
  kind,
  plane,
  sites: allSites,
  picked = null,
  onPick,
  current,
  currentBoard,
  currentFolder = null,
  currentPage = null,
  startAtFolders = false,
  onPostsScreen = false,
  onLibraryScreen = false,
  onLeave,
  onStay,
  resumed = false,
  docked = false,
  onClose,
}: {
  kind: PanelKind
  plane: Plane
  sites: readonly SiteChoice[]
  /** The picked site: only its boards, calendars and folders are listed; null lists every site's. */
  picked?: string | null
  onPick: (site: string | null) => void
  current: string | null
  /** The board whose posts are on the screen now, marked in the list. */
  currentBoard: string | null
  /** The folder whose files are on the library screen now, marked in the list. */
  currentFolder?: string | null
  /** The page whose form is on the screen now, marked in the list. */
  currentPage?: string | null
  /** Files: start on the folders ("Choose a folder" on the library). */
  startAtFolders?: boolean
  /** The Posts screen is showing (All Posts when no board is chosen). */
  onPostsScreen?: boolean
  /** The file library is showing (All Files when no folder is chosen). */
  onLibraryScreen?: boolean
  /** A board was chosen: its posts open on the screen and the panel stays beside them. */
  onStay: () => void
  /**
   * Opened again on the Posts screen after a board was chosen (the menu was rebuilt): focus goes
   * back to the chosen board, where the user was, not to the heading.
   */
  resumed?: boolean
  /** A link inside was followed: shut the panel as the address changes. */
  onLeave: () => void
  /** Beside its own screen: its button says Hide, and a tab brings it back. */
  docked?: boolean
  onClose: () => void
}) => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const [step, setStep] = useState<Step>(() =>
    firstStep(
      kind,
      allSites,
      currentBoard,
      startAtFolders || currentFolder !== null,
      resumed,
      // On a page's form it starts on THAT page's site, looked up below.
      currentPage === null ? picked : null,
    ),
  )
  const [loaded, setLoaded] = useState<Loaded>({})
  /** The imported calendar whose dialog is open. */
  const [feed, setFeed] = useState<CalendarChoice | null>(null)
  const closeFeed = useCallback(() => {
    const id = feed?.id
    setFeed(null)
    if (id) document.getElementById(`flyout-calendar-${id}`)?.focus()
  }, [feed])
  const heading = useRef<HTMLHeadingElement>(null)
  const onOneSite = allSites.length === 1
  const sites = picked === null ? allSites : allSites.filter(({ id }) => id === picked)

  const urls: readonly string[] =
    step.level === 'pages'
      ? [pagesQuery(api, step.site.id), livePagesQuery(api, step.site.id)]
      : step.level === 'boards'
        ? [boardFoldersQuery(api), boardsQuery(api)]
        : step.level === 'calendars'
          ? [calendarsQuery(api)]
          : step.level === 'folders'
            ? [allFoldersQuery(api)]
            : []
  const wanted = urls.join(' ')

  useEffect(() => {
    const missing = wanted === '' ? [] : wanted.split(' ').filter((url) => !(url in loaded))
    if (missing.length === 0) return
    let live = true
    for (const url of missing) {
      fetch(url, { credentials: 'include' })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
        .then(
          (body: { docs?: unknown[] }) =>
            live && setLoaded((l) => ({ ...l, [url]: body.docs ?? [] })),
        )
        .catch(() => live && setLoaded((l) => ({ ...l, [url]: null })))
    }
    return () => {
      live = false
    }
  }, [wanted, loaded])

  /** Reads lists again, keeping what is shown until each answer comes. */
  const readAgain = useCallback((again: readonly string[]) => {
    for (const url of again) {
      fetch(url, { credentials: 'include' })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
        .then((body: { docs?: unknown[] }) => setLoaded((l) => ({ ...l, [url]: body.docs ?? [] })))
        .catch(() => setLoaded((l) => ({ ...l, [url]: null })))
    }
  }, [])

  /**
   * Something in the list changed (a ⋯ dialog wrote): read this level again, KEEPING what is
   * shown until the new rows arrive — clearing it would swap the list for "Loading…" and lose the
   * button focus goes back to. A level not read again is dropped, so it is fresh when opened.
   */
  const reload = () => {
    const now = wanted === '' ? [] : wanted.split(' ')
    setLoaded((l) => Object.fromEntries(Object.entries(l).filter(([url]) => now.includes(url))))
    readAgain(now)
  }

  // Opened on a page's form: straight to that page's site, once. "All sites" still goes back.
  const looked = useRef(false)
  useEffect(() => {
    if (kind !== 'pages' || currentPage === null || step.level !== 'sites' || looked.current) return
    looked.current = true
    fetch(pageSiteQuery(api, currentPage), { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((page: { tenant?: unknown } | null) => {
        const site = allSites.find((s) => s.id === String(page?.tenant))
        if (site) setStep((now) => (now.level === 'sites' ? { level: 'pages', site } : now))
      })
      .catch(() => undefined)
  }, [allSites, api, currentPage, kind, step.level])

  // Another page's form opened beside the list: what changed on the last one shows.
  const seenPage = useRef(currentPage)
  useEffect(() => {
    if (seenPage.current === currentPage) return
    seenPage.current = currentPage
    if (step.level === 'pages') readAgain(wanted.split(' '))
  }, [currentPage, readAgain, step.level, wanted])

  // Each level: focus its heading, so where the panel now is is what is read next.
  const key = JSON.stringify(step)
  useEffect(() => {
    if (!resumed) heading.current?.focus()
  }, [key, resumed])

  const results = urls.map((url) => loaded[url])
  const loading = results.some((r) => r === undefined)
  const failed = results.some((r) => r === null)
  const docs = (i = 0) => (results[i] ?? []) as Row[]

  const { title, subtitle } = headingOf(step)

  // Resumed: once the boards are listed, focus the chosen one (once).
  const refocused = useRef(false)
  useEffect(() => {
    if (!resumed || loading || refocused.current) return
    const chosen = heading.current
      ?.closest('[role=region]')
      ?.querySelector<HTMLElement>('a[aria-current="page"]')
    refocused.current = true
    ;(chosen ?? heading.current)?.focus()
  }, [resumed, loading])

  const back =
    step.level === 'pages' && !onOneSite ? (
      <button
        className={styles.flyoutBack}
        onClick={() => setStep({ level: 'sites' })}
        type="button"
      >
        All sites
      </button>
    ) : step.level === 'boards' ? (
      <button
        className={styles.flyoutBack}
        onClick={() => setStep({ level: 'posts' })}
        type="button"
      >
        Posts
      </button>
    ) : step.level === 'folders' ? (
      <button
        className={styles.flyoutBack}
        onClick={() => setStep({ level: 'files' })}
        type="button"
      >
        Files
      </button>
    ) : null

  const leave = (href: string, children: ReactNode, className = styles.site) => (
    <Link className={className} href={href} onClick={onLeave} prefetch={false}>
      {children}
    </Link>
  )

  const rows = (): ReactNode => {
    if (step.level === 'posts') {
      return (
        <ul className={styles.sites}>
          <li>
            <Link
              aria-current={onPostsScreen && currentBoard === null ? 'page' : undefined}
              className={styles.site}
              href="/admin/collections/posts"
              id="flyout-all-posts"
              onClick={onStay}
              prefetch={false}
            >
              All Posts
            </Link>
          </li>
          <li>
            <button
              className={`${styles.site} ${styles.siteButton}`}
              id="flyout-boards"
              onClick={() => setStep({ level: 'boards' })}
              type="button"
            >
              Boards
            </button>
          </li>
        </ul>
      )
    }
    if (step.level === 'files') {
      return (
        <ul className={styles.sites}>
          <li>
            <Link
              aria-current={onLibraryScreen && currentFolder === null ? 'page' : undefined}
              className={styles.site}
              href={LIBRARY_PATH}
              id="flyout-all-files"
              onClick={onStay}
              prefetch={false}
            >
              All Files
            </Link>
          </li>
          <li>
            <button
              className={`${styles.site} ${styles.siteButton}`}
              id="flyout-folders"
              onClick={() => setStep({ level: 'folders' })}
              type="button"
            >
              Folders
            </button>
          </li>
        </ul>
      )
    }
    if (step.level === 'pick') {
      return (
        <ul className={styles.sites}>
          {[{ id: null, name: 'All sites' }, ...allSites].map((site) => (
            <li key={site.id ?? 'all'}>
              <button
                aria-current={picked === site.id ? 'true' : undefined}
                className={`${styles.site} ${styles.siteButton}`}
                onClick={() => onPick(site.id)}
                type="button"
              >
                {site.name}
              </button>
            </li>
          ))}
        </ul>
      )
    }
    if (step.level === 'sites') {
      if (allSites.length === 0) return <p className={styles.flyoutFor}>There are no sites yet.</p>
      return (
        <ul className={styles.sites}>
          {allSites.map((site) => (
            <li key={site.id}>
              <button
                aria-current={(picked ?? current) === site.id ? 'true' : undefined}
                className={`${styles.site} ${styles.siteButton}`}
                // Only looking: the picked site changes in its box alone (Jason, 2026-12-16).
                onClick={() => setStep({ level: 'pages', site })}
                type="button"
              >
                {site.name}
              </button>
            </li>
          ))}
        </ul>
      )
    }
    if (loading)
      return (
        <p className={styles.flyoutFor} role="status">
          Loading…
        </p>
      )
    if (failed)
      return (
        <p className={styles.flyoutFor} role="alert">
          This list could not be loaded. Close it and try again.
        </p>
      )

    if (step.level === 'pages') {
      const { site } = step
      const onSite = new Set(docs(1).map((row) => String(row.id)))
      return (
        <PagesPanel
          currentPage={currentPage}
          district={plane === 'district'}
          onChanged={reload}
          onLeave={onLeave}
          onStay={() => {
            pagesSite = site.id
            onStay()
          }}
          site={site}
          tree={pageTree(docs() as Parameters<typeof pageTree>[0], onSite)}
        />
      )
    }

    if (step.level === 'boards') {
      return (
        <BoardsPanel
          allSites={boardTree(sites, docs(0), docs(1))}
          currentBoard={currentBoard}
          district={plane === 'district'}
          onChanged={reload}
          onLeave={onLeave}
          onStay={onStay}
          tree={boardsBySite(docs(0), docs(1), sites)}
        />
      )
    }

    if (step.level === 'calendars') {
      const groups = calendarsBySite(docs(), sites)
      return (
        <>
          {plane === 'district'
            ? leave('/admin/collections/events/create', 'Add an event', styles.flyoutAction)
            : leave('/admin/new-event', 'Add an event', styles.flyoutAction)}
          {/* Add, rename or import one: the district's (Jason, 2026-12-16). */}
          {plane === 'district'
            ? leave('/admin/collections/calendars', 'Manage calendars', styles.flyoutAction)
            : null}
          {groups.length === 0 ? (
            <p className={styles.flyoutFor}>There are no calendars yet.</p>
          ) : (
            groups.map(({ site, calendars }) => (
              <section
                aria-labelledby={`flyout-site-${site.id}`}
                className={styles.group}
                key={site.id}
              >
                <h3 className={styles.groupTitle} id={`flyout-site-${site.id}`}>
                  {site.name}
                </h3>
                <ul className={styles.sites}>
                  {calendars.map((calendar) => (
                    <li key={calendar.id}>
                      {calendar.feed === null ? (
                        leave(calendarEventsHref(calendar.id), calendarLabel(calendar))
                      ) : (
                        // Imported: say so in a dialog once chosen (Jason, 2026-11-18).
                        <button
                          aria-haspopup="dialog"
                          className={`${styles.site} ${styles.siteButton}`}
                          id={`flyout-calendar-${calendar.id}`}
                          onClick={() => setFeed(calendar)}
                          type="button"
                        >
                          {calendarLabel(calendar)}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )
    }

    // Folders (the last level).
    const rows = docs() as Parameters<typeof foldersBySite>[0]
    return (
      <FilesPanel
        currentFolder={currentFolder}
        flat={flatFolders(rows)}
        onChanged={reload}
        onStay={onStay}
        tree={foldersBySite(rows, sites)}
      />
    )
  }

  return (
    <>
      <div className={styles.flyoutHeader}>
        <h2 className={styles.flyoutTitle} id={TITLE_ID} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        {subtitle ? <p className={styles.flyoutFor}>{subtitle}</p> : null}
        <button className={styles.flyoutClose} onClick={onClose} type="button">
          {docked ? 'Hide' : 'Close'}
        </button>
      </div>
      {back}
      {rows()}
      {feed?.feed ? (
        <FeedCalendarDialog
          eventsHref={calendarEventsHref(feed.id)}
          name={feed.name}
          note={feed.feed}
          onClosed={closeFeed}
          onLeave={onLeave}
        />
      ) : null}
    </>
  )
}
