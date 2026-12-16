/**
 * THE PICKED SITE (Jason, 2026-12-16): the district picks a site once and it stays picked everywhere until
 * they change it, in place of the tenant plugin's "Filter by Tenant".
 *
 * Kept in a cookie of OUR OWN. The plugin has one too (`payload-tenant`), which its lists filter by, but it
 * moves whenever any site's page or post is opened: a School B page opened from Approvals would leave
 * every list on School B. So the pick is here, and the plugin's is put back to it on leaving a record
 * (`ActionMenuLinks`). Nothing is secured by it: access decides what anyone may read, and this only
 * narrows what is shown.
 *
 * PURE.
 */
export const PICKED_SITE_COOKIE = 'dd2-site'

const YEAR = 60 * 60 * 24 * 365

/** The picked site, if it is one of these; null is every site. */
export const pickedFrom = (
  cookie: string | undefined,
  sites: readonly { readonly id: string }[],
): string | null => (cookie !== undefined && sites.some(({ id }) => id === cookie) ? cookie : null)

/** The cookie that picks a site, or (null) every site. */
export const pickedCookie = (site: string | null): string =>
  site !== null && /^\d+$/.test(site)
    ? `${PICKED_SITE_COOKIE}=${site}; path=/admin; max-age=${YEAR}; samesite=lax`
    : `${PICKED_SITE_COOKIE}=; path=/admin; max-age=0; samesite=lax`

/**
 * One record's own screen, new ones included: the plugin's site is that record's there, not the pick. And
 * the step before a new post, which sets it to the chosen board's (`OpenPostForm`).
 */
export const isRecordScreen = (pathname: string): boolean =>
  /^\/admin\/(collections\/[^/]+\/[^/]+|new-post$)/.test(pathname)
