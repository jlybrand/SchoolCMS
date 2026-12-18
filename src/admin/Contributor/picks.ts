import type { PageNode } from '@/admin/SitePages/site-pages'

/**
 * Choosing a contributor's pages and boards (Jason, 2026-12-18) — PURE. A chosen page stands for every
 * page under it, so those are shown as covered and are not stored beside it.
 */
type Tree = readonly PageNode[]

const each = (
  nodes: Tree,
  visit: (node: PageNode, above: readonly PageNode[]) => void,
  above: readonly PageNode[] = [],
): void => {
  for (const node of nodes) {
    visit(node, above)
    each(node.children, visit, [...above, node])
  }
}

/** Page id → the title of the chosen page it is under. */
export const coveredBy = (tree: Tree, chosen: readonly string[]): Map<string, string> => {
  const covered = new Map<string, string>()
  each(tree, (node, above) => {
    const by = above.find(({ id }) => chosen.includes(id))
    if (by) covered.set(node.id, by.title)
  })
  return covered
}

export const togglePage = (
  tree: Tree,
  chosen: readonly string[],
  id: string,
  on: boolean,
): string[] => {
  const rest = chosen.filter((c) => c !== id)
  if (!on) return rest
  const under = coveredBy(tree, [id])
  return [...rest.filter((c) => !under.has(c)), id]
}

/** What is still on the site after its site is changed. */
export const keepOnly = (chosen: readonly string[], onSite: readonly string[]): string[] =>
  chosen.filter((id) => onSite.includes(id))

export type Choice = { id: string; label: string }

/** Their pages, each named by its path from their section down: where a new page may go. */
export const pagePaths = (tree: Tree, theirs: ReadonlySet<string>): Choice[] => {
  const found: Choice[] = []
  each(tree, (node, above) => {
    if (!theirs.has(node.id)) return
    const path = [...above.filter(({ id }) => theirs.has(id)), node]
    found.push({ id: node.id, label: path.map(({ title }) => title).join(' › ') })
  })
  return found
}

export const boardRows = (docs: readonly { id: unknown; title?: unknown }[]): Choice[] =>
  docs
    .map(({ id, title }) => ({
      id: String(id),
      label: typeof title === 'string' && title !== '' ? title : `Board ${String(id)}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en'))

export const toggleBoard = (chosen: readonly string[], id: string, on: boolean): string[] =>
  on ? [...new Set([...chosen, id])] : chosen.filter((c) => c !== id)
