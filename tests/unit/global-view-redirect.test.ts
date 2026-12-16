import type { Config } from 'payload'
import { describe, expect, it } from 'vitest'

import { withoutGlobalViewRedirect, withoutTenantSelector } from '@/lib/global-view-redirect'

/**
 * The multi-tenant plugin's redirect for one-record-per-site collections looks for the site's record
 * WITHOUT drafts. A school's list of administrators goes through approval, so until the district
 * approves it, it is only a draft: the redirect did not find it, tried to make a second one (refused
 * — one per site), and sent the school manager home (Jason, 2026-12-11: "fails to open the form").
 *
 * So `school-leaders` keeps the plugin's one-per-site rule (the unique tenant) and leaves its
 * redirect; "Which site?" and the manager's task already decide which list opens.
 */
const REDIRECT = '@payloadcms/plugin-multi-tenant/rsc#GlobalViewRedirect'

const config = (globalSlugs: string[]) =>
  ({
    admin: {
      components: {
        actions: [
          { path: '/somewhere#Other' },
          { path: REDIRECT, serverProps: { globalSlugs, tenantFieldName: 'tenant' } },
        ],
      },
    },
  }) as unknown as Config

const slugsOf = (c: Config) =>
  (
    (c.admin?.components?.actions ?? []).find(
      (a) => typeof a === 'object' && (a as { path?: string }).path === REDIRECT,
    ) as { serverProps: { globalSlugs: string[] } }
  ).serverProps.globalSlugs

describe('withoutGlobalViewRedirect', () => {
  it('takes the named collections out of the redirect, and leaves the rest', () => {
    const out = withoutGlobalViewRedirect(['school-leaders'])(
      config(['navigation', 'settings', 'school-leaders']),
    )
    expect(slugsOf(out)).toEqual(['navigation', 'settings'])
    expect((out.admin?.components?.actions ?? [])[0]).toEqual({ path: '/somewhere#Other' })
  })

  it('changes nothing when there is no redirect', () => {
    const bare = { admin: { components: { actions: [] } } } as unknown as Config
    expect(withoutGlobalViewRedirect(['school-leaders'])(bare)).toEqual(bare)
  })
})

describe('withoutTenantSelector — our own site box is in its place (Jason, 2026-12-16)', () => {
  it('takes out the plugin’s box and nothing else', () => {
    const beforeNav = [
      '/admin/Nav/DashboardNavLink#DashboardNavLink',
      { path: '@payloadcms/plugin-multi-tenant/rsc#TenantSelector' },
    ]
    const out = withoutTenantSelector({
      admin: { components: { beforeNav } },
    } as unknown as Config)
    expect(out.admin?.components?.beforeNav).toEqual([beforeNav[0]])
  })

  it('changes nothing with no menu to change', () => {
    expect(withoutTenantSelector({} as Config)).toEqual({})
  })
})
