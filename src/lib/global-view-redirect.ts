import type { Config } from 'payload'

/**
 * Takes collections out of the multi-tenant plugin's redirect for one-record-per-site
 * ("isGlobal") collections, keeping everything else the plugin does for them — above all the
 * UNIQUE tenant, the database's one-per-site rule.
 *
 * WHY (Jason, 2026-12-11: "Update administrators fails to open the form"). The redirect looks for
 * the site's record without drafts. A school's list of administrators goes through approval, so
 * until the district approves it it is only a draft: the redirect did not find it, tried to make
 * another (refused — one per site), and sent the school manager home. "Which site?"
 * (`src/admin/SiteRecords`) and the manager's task (`SchoolFormView`) already decide which
 * list opens.
 *
 * Runs after the plugin (`plugins`, in `src/payload.config.ts`).
 */
const REDIRECT = '@payloadcms/plugin-multi-tenant/rsc#GlobalViewRedirect'

type Action = { path?: string; serverProps?: { globalSlugs?: string[] } & Record<string, unknown> }

export const withoutGlobalViewRedirect =
  (slugs: readonly string[]) =>
  (config: Config): Config => {
    const actions = config.admin?.components?.actions
    if (!actions?.some((a) => typeof a === 'object' && (a as Action).path === REDIRECT))
      return config
    return {
      ...config,
      admin: {
        ...config.admin,
        components: {
          ...config.admin?.components,
          actions: actions.map((action) => {
            const a = action as Action
            if (typeof action !== 'object' || a.path !== REDIRECT) return action
            return {
              ...a,
              serverProps: {
                ...a.serverProps,
                globalSlugs: (a.serverProps?.globalSlugs ?? []).filter((s) => !slugs.includes(s)),
              },
            } as typeof action
          }),
        },
      },
    }
  }

const SELECTOR = '@payloadcms/plugin-multi-tenant/rsc#TenantSelector'

/**
 * Takes out the plugin's "Filter by Tenant" box: the district picks a site in our own, which stays picked
 * (Jason, 2026-12-16; `src/admin/SitePicker/picked-site.ts`). The plugin's state underneath stays, as its lists
 * and forms use it. Runs after the plugin, which puts the box last in `beforeNav`.
 */
export const withoutTenantSelector = (config: Config): Config => {
  const beforeNav = config.admin?.components?.beforeNav
  if (!beforeNav) return config
  return {
    ...config,
    admin: {
      ...config.admin,
      components: {
        ...config.admin?.components,
        beforeNav: beforeNav.filter(
          (item) => !(typeof item === 'object' && (item as { path?: string }).path === SELECTOR),
        ),
      },
    },
  }
}
