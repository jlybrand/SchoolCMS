import { expect, request as playwrightRequest, type Page } from '@playwright/test'

import { ADMIN_STORAGE_STATE, adminCredentials, adminTest } from './support/admin-session'
import { expectNoBlockingViolations } from './support/fixture-pages'
import { schoolTest, tenantIdFor } from './support/school-session'

/**
 * MENUS, COLORS, SITE SETTINGS — "Which site?" (Jason, 2026-12-09). Opened from the side menu or the
 * Dashboard, each used to reload onto whichever site the tenant box last held, or the first. Now
 * each asks which site, in the admin's frame, and opens THAT site's record — even when the box
 * holds another. The addresses and rows are unit-tested (`tests/unit/admin/site-records.test.ts`).
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const recordId = async (baseURL: string | undefined, collection: string, hostname: string) => {
  const district = await playwrightRequest.newContext({
    ...(baseURL ? { baseURL } : {}),
    storageState: ADMIN_STORAGE_STATE,
  })
  try {
    const tenant = await tenantIdFor(district, hostname)
    const res = await district.get(
      `/api/${collection}?where[tenant][equals]=${tenant}&limit=1&depth=0`,
    )
    const [doc] = (await res.json()).docs as { id: number }[]
    return doc ? String(doc.id) : null
  } finally {
    await district.dispose()
  }
}

/**
 * Chooses a site; pressed again if a press lands before the screen is ready (busy runs). With none
 * picked, or it would open the picked one's without asking (Jason, 2026-12-16).
 */
const choose = async (page: Page, chooser: string, site: string, landsOn: RegExp) => {
  await expect(async () => {
    if (!landsOn.test(page.url())) {
      await page.context().clearCookies({ name: 'dd2-site' })
      await page.goto(chooser)
      await page.locator('#choose-site').getByRole('link', { name: site, exact: true }).click()
    }
    await expect(page).toHaveURL(landsOn, { timeout: 5_000 })
  }).toPass({ timeout: 45_000 })
}

adminTest.describe('which site?', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y Menus asks first, in the frame, and opens the site chosen — not the one last held',
    async ({ page, baseURL }) => {
      const menusA = await recordId(baseURL, 'navigation', 'a.localhost')
      const menusB = await recordId(baseURL, 'navigation', 'b.localhost')
      expect(menusA && menusB, 'the seed gives School A and School B menus').toBeTruthy()

      // The side menu's link, the Dashboard's card: the list address asks "Which site?".
      await page.goto('/admin/collections/navigation')
      await expect(page).toHaveURL(/\/admin\/choose-site\?for=menus$/, { timeout: 20_000 })
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Which site’s menus?')
      await expect(page.getByRole('button', { name: /^(Open|Close) Menu$/ }).first()).toBeVisible()
      const sites = page.locator('#choose-site').getByRole('link')
      await expect(sites.first()).toHaveText('DD2 District')
      await expectNoBlockingViolations(page, '#choose-site')

      // School A, then School B: each opens its own, although the box then holds School A.
      await choose(
        page,
        '/admin/choose-site?for=menus',
        'School A',
        new RegExp(`/navigation/${menusA}$`),
      )
      await choose(
        page,
        '/admin/choose-site?for=menus',
        'School B',
        new RegExp(`/navigation/${menusB}$`),
      )
      await expect(page.getByRole('heading', { name: 'Main menu' })).toBeVisible()
      // …and stays there.
      await page.waitForTimeout(1_000)
      await expect(page).toHaveURL(new RegExp(`/navigation/${menusB}$`))
      // School B is picked now: asked again, its menus open with no question (Jason, 2026-12-16).
      await page.goto('/admin/choose-site?for=menus')
      await expect(page).toHaveURL(new RegExp(`/navigation/${menusB}$`), { timeout: 20_000 })
    },
  )

  adminTest(
    'Site settings have their own screen — and the old Colors address leads there',
    async ({ page }) => {
      // Colors joined Site settings (Jason, 2026-12-10): a bookmark to the old screen still works.
      for (const old of ['/admin/collections/theme', '/admin/collections/settings']) {
        await page.goto(old)
        await expect(page).toHaveURL(/\/admin\/site-settings$/, { timeout: 20_000 })
        await expect(page.getByRole('heading', { name: 'Which site?' })).toBeVisible()
      }
      // Asked for nothing it knows: home.
      await page.goto('/admin/choose-site?for=nothing')
      await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 })
    },
  )

  adminTest(
    '@a11y Add manually (a school’s administrators) asks too, and opens the site chosen',
    async ({ page, baseURL }) => {
      // Under Staff directory in the side menu (Jason, 2026-12-11); its list address asks first.
      await page.goto('/admin/collections/school-leaders')
      await expect(page).toHaveURL(/\/admin\/choose-site\?for=leaders$/, { timeout: 20_000 })
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        'Which site’s administrators?',
      )
      await expectNoBlockingViolations(page, '#choose-site')

      // School A's list, or the form for its first one when it has none yet.
      const listA = await recordId(baseURL, 'school-leaders', 'a.localhost')
      await choose(
        page,
        '/admin/choose-site?for=leaders',
        'School A',
        new RegExp(`/school-leaders/${listA ?? 'create'}$`),
      )
    },
  )
})

schoolTest('a school manager is sent home from "Which site?"', async ({ page }) => {
  await page.goto('/admin/choose-site?for=menus')
  await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 })
})
