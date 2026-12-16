import { submissionStatus } from '@/admin/SchoolPlane/school-plane'
import { ROOT_SLUG } from '@/lib/slug'

/**
 * A site's pages, as the Pages panel lists them (`src/admin/Nav/PagesPanel.tsx`; Jason, 2026-11-18 and
 * 2026-12-16) — PURE: how the pages nest (`pageTree`), what each row says about itself
 * (`pageStatusLabels`), which are opened to show the page on screen (`ancestorsOf`), and where one may
 * move (`moveChoices`, `moveRequest`).
 *
 * Unlike `page-tree.ts` (public paths, published rows only), this is the ADMIN's tree: every
 * page of the site, drafts included, and none may go missing — a page whose parent is not listed
 * is shown at the top and marked, never dropped.
 */

const PAGE_FORM = /^\/admin\/collections\/pages\/(\d+)\/?$/

/** The page whose form is on the screen, from its address; null anywhere else. */
export const pageOnScreen = (pathname: string): string | null =>
  PAGE_FORM.exec(pathname)?.[1] ?? null

/** A page's form, its settings open (`PageToolbar`). */
export const SETTINGS_PARAM = 'settings'
export const pageSettingsHref = (id: string): string =>
  `/admin/collections/pages/${id}?${SETTINGS_PARAM}=open`

export type PageRow = {
  id: string | number
  title?: string | null
  slug?: string | null
  parent?: string | number | { id: string | number } | null
  _status?: 'draft' | 'published' | null
  reviewState?: string | null
}

export type PageNode = {
  id: string
  title: string
  /** The site's front page (`tenant-root-decision`): listed first, and nothing nests under it. */
  frontPage: boolean
  /** Its parent is not among the site's pages: shown at the top so it is never lost. */
  orphan: boolean
  /** On the site now, whatever its newest version says. */
  live: boolean
  /** Its newest version is not the one on the site. */
  changed: boolean
  /** With the district, or approved for later: not to be changed under them. */
  pending: boolean
  labels: string[]
  children: PageNode[]
}

const parentIdOf = (ref: PageRow['parent']): string | null => {
  if (ref === null || ref === undefined) return null
  return typeof ref === 'object' ? String(ref.id) : String(ref)
}

const byTitle = (a: PageNode, b: PageNode): number =>
  Number(b.frontPage) - Number(a.frontPage) ||
  a.title.localeCompare(b.title, 'en', { sensitivity: 'base' })

/**
 * What a row says about itself: live or not, then anything waiting on it. The rows are each page's
 * NEWEST version, so a live page with unpublished changes reads as a draft: `live` says it is on the
 * site all the same (2026-12-16: these said "Not live yet").
 */
export const pageStatusLabels = (
  row: Pick<PageRow, '_status' | 'reviewState'>,
  live = false,
): string[] => {
  const published = row._status === 'published'
  const pending = submissionStatus(row.reviewState)
  return [
    published || live ? 'Live' : 'Not live yet',
    ...(pending ? [pending] : live && !published ? ['Changes not published'] : []),
  ]
}

export const pageTree = (
  rows: readonly PageRow[],
  /** The ids of the pages on the site now. */
  onSite: ReadonlySet<string> = new Set(),
): PageNode[] => {
  const nodes = new Map<string, PageNode>()
  const parentOf = new Map<string, string | null>()
  for (const row of rows) {
    const id = String(row.id)
    nodes.set(id, {
      id,
      title: row.title?.trim() || 'Untitled page',
      frontPage: row.slug === ROOT_SLUG && parentIdOf(row.parent) === null,
      orphan: false,
      live: row._status === 'published' || onSite.has(id),
      changed: row._status !== 'published',
      pending: row.reviewState === 'submitted' || row.reviewState === 'scheduled',
      labels: pageStatusLabels(row, onSite.has(id)),
      children: [],
    })
    parentOf.set(id, parentIdOf(row.parent))
  }

  /** Whether following parents from `id` comes back to it — bounded by the number of pages. */
  const inCycle = (id: string): boolean => {
    let cursor = parentOf.get(id) ?? null
    for (let steps = 0; cursor !== null && steps <= nodes.size; steps++) {
      if (cursor === id) return true
      cursor = parentOf.get(cursor) ?? null
    }
    return false
  }

  const top: PageNode[] = []
  for (const [id, node] of nodes) {
    const parent = parentOf.get(id) ?? null
    const home = parent === null ? undefined : nodes.get(parent)
    if (home && !inCycle(id)) {
      home.children.push(node)
    } else {
      node.orphan = parent !== null
      top.push(node)
    }
  }

  const sort = (list: PageNode[]): PageNode[] => {
    list.sort(byTitle)
    list.forEach((n) => sort(n.children))
    return list
  }
  return sort(top)
}

/** The pages above this one, which must be open for it to be seen. */
export const ancestorsOf = (tree: readonly PageNode[], id: string | null): ReadonlySet<string> => {
  const walk = (nodes: readonly PageNode[], above: readonly string[]): readonly string[] | null => {
    for (const node of nodes) {
      if (node.id === id) return above
      const found = walk(node.children, [...above, node.id])
      if (found) return found
    }
    return null
  }
  return new Set(id === null ? [] : (walk(tree, []) ?? []))
}

/** '' is the top level. */
export type MoveChoice = { id: string; label: string }

/**
 * Where a page may move, each named by its path: anywhere but under itself or its own child pages, or
 * the front page (nothing sits under it), and not where it is now.
 */
export const moveChoices = (tree: readonly PageNode[], id: string): MoveChoice[] => {
  const choices: MoveChoice[] = []
  let atTop = false
  const walk = (nodes: readonly PageNode[], path: readonly string[], top: boolean) => {
    for (const node of nodes) {
      if (node.id === id) {
        // An orphan is shown at the top but is not there: the top is a move for it.
        if (top && !node.orphan) atTop = true
        continue
      }
      if (node.frontPage) continue
      const label = [...path, node.title]
      if (!node.children.some((child) => child.id === id))
        choices.push({ id: node.id, label: label.join(' › ') })
      walk(node.children, label, false)
    }
  }
  walk(tree, [], true)
  return atTop ? choices : [{ id: '', label: 'Top level' }, ...choices]
}

/**
 * The write that moves a page and NOTHING ELSE. A live page with no changes waiting moves on the site
 * at once. Any other moves in its draft: saving it live would publish what is not ready, and saving it
 * plainly would take a live page off the site.
 */
export const moveRequest = (
  page: Pick<PageNode, 'live' | 'changed'>,
  to: string,
): { query: string; data: { parent: number | null; _status?: 'published' } } => {
  const parent = to === '' ? null : Number(to)
  return page.live && !page.changed
    ? { query: 'depth=0', data: { parent, _status: 'published' } }
    : { query: 'draft=true&depth=0', data: { parent } }
}

export type SiteRow = { id: string | number; name?: string | null; type?: string | null }
export type SiteChoice = { id: string; name: string }

/** The "Choose a site" list: the district first, then the schools A–Z. */
export const siteChoices = (rows: readonly SiteRow[]): SiteChoice[] =>
  [...rows]
    .map((r) => ({
      id: String(r.id),
      name: r.name?.trim() || `Site ${String(r.id)}`,
      district: r.type === 'district',
    }))
    .sort(
      (a, b) =>
        Number(b.district) - Number(a.district) ||
        a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
    )
    .map(({ id, name }) => ({ id, name }))
