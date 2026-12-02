/**
 * New board (Jason, 2026-12-02), district only — `NewBoardView`. With a site named (or chosen in
 * "Filter by Tenant") it asks for the folder and name; otherwise for the site first.
 */
export const newBoardHref = (site?: string | null): string =>
  site ? `/admin/new-board?site=${site}` : '/admin/new-board'

/** The site named in the address — one plain number, or nothing. */
export const siteFromQuery = (query: unknown): string | null => {
  if (typeof query !== 'object' || query === null) return null
  const site = (query as { site?: unknown }).site
  return typeof site === 'string' && /^\d+$/.test(site) ? site : null
}
