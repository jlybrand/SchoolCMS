import { expect, type Page } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import {
  deletePage,
  expectNoBlockingViolations,
  makePage,
  uniqueTitle,
} from './support/fixture-pages'
import { dropPost, makePost } from './support/fixture-posts'
import { schoolTest, tenantIdFor } from './support/school-session'

/**
 * THE PICKED SITE, AND ITS SETTINGS (Jason, 2026-12-16): the district picks a site once and it stays picked
 * everywhere until they change it, or go home; Site settings is everything about it on one screen. The rules are
 * `tests/unit/admin/picked-site.test.ts` and `site-settings-screen.test.ts`.
 *
 * Each test has its own browser context, so its own pick: nothing here reaches another spec.
 */
const credentials = adminCredentials()
const SKIP = 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run the seed.'

const box = (page: Page) => page.locator('#picked-site')

const showMenu = async (page: Page) => {
  await expect(async () => {
    const usable = await page
      .locator('#nav-approvals')
      .click({ trial: true, timeout: 1_000 })
      .then(
        () => true,
        () => false,
      )
    if (!usable)
      await page
        .getByRole('button', { name: /^(Open|Close) Menu$/ })
        .first()
        .click()
    await page.locator('#nav-approvals').click({ trial: true, timeout: 1_000 })
  }).toPass({ timeout: 20_000 })
}

const pick = async (page: Page, site: string) => {
  await showMenu(page)
  await box(page).click()
  await page.locator('#site-flyout').getByRole('button', { name: site, exact: true }).click()
  await expect(box(page)).toContainText(site, { timeout: 20_000 })
  await expect(page.locator('#site-flyout')).toHaveCount(0)
}

adminTest.describe('the picked site', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y narrows the lists, stays picked past another school’s page, and the dashboard icon clears it',
    async ({ page, baseURL }) => {
      adminTest.setTimeout(120_000)
      const title = uniqueTitle('Book fair')
      const post = await makePost(baseURL, { title, published: true })
      const other = await makePage(baseURL, { title: uniqueTitle('Ours') })
      try {
        await page.goto('/admin/collections/posts')
        await showMenu(page)
        await expect(box(page)).toContainText('All sites')
        await expect(page.getByText('Filter by Tenant')).toHaveCount(0)
        const listed = page.getByRole('link', { name: title, exact: true })
        await expect(listed).toBeVisible({ timeout: 20_000 })

        // The list of sites: every site first, then each.
        await box(page).click()
        const panel = page.locator('#site-flyout')
        await expect(panel.getByRole('heading', { name: 'Choose a site' })).toBeFocused()
        await expect(panel.locator('li').first()).toHaveText('All sites')
        expect(await panel.locator('li').count()).toBeGreaterThan(3)
        await expectNoBlockingViolations(page, '#site-flyout')
        await expectNoBlockingViolations(page, '.nav')
        await page.keyboard.press('Escape')

        await pick(page, 'School B')
        await expect(page.getByRole('heading', { name: 'All Posts — School B' })).toBeVisible({
          timeout: 20_000,
        })
        await expect(listed).toHaveCount(0)

        // Payload's own list, the files, and the drawers follow it.
        await page.goto('/admin/collections/events')
        await expect(page.locator('[data-selected-tenant-id]')).toHaveAttribute(
          'data-selected-tenant-title',
          'School B',
          { timeout: 20_000 },
        )
        await page.goto('/admin/file-library')
        await expect(page.locator('#library-site')).toHaveText('School B', { timeout: 20_000 })
        await showMenu(page)
        await page.locator('#nav-menu-pages').click()
        await expect(panel.getByRole('heading', { name: 'Pages — School B' })).toBeVisible()
        await page.keyboard.press('Escape')

        // A page of School A's, found through the Pages drawer: only looking, so School B stays picked
        // throughout, and the page itself says whose it is (Jason, 2026-12-16).
        await showMenu(page)
        await page.locator('#nav-menu-pages').click()
        await panel.getByRole('button', { name: 'All sites' }).click()
        await panel.getByRole('button', { name: 'School A', exact: true }).click()
        await panel.getByRole('link', { name: new RegExp(`^${other.title}`) }).click()
        await expect(page).toHaveURL(new RegExp(`/admin/collections/pages/${other.id}$`), {
          timeout: 20_000,
        })
        await expect(page.locator('#doc-site')).toContainText('School A', { timeout: 20_000 })
        await expect(box(page)).toContainText('School B')
        await page.locator('#nav-menu-posts').click()
        await expect(box(page)).toContainText('School B')
        await page.locator('#flyout-all-posts').click()
        await expect(page.getByRole('heading', { name: 'All Posts — School B' })).toBeVisible({
          timeout: 20_000,
        })
        await expect(box(page)).toContainText('School B')
        await page.goto('/admin/collections/events')
        await expect(page.locator('[data-selected-tenant-id]')).toHaveAttribute(
          'data-selected-tenant-title',
          'School B',
          { timeout: 20_000 },
        )

        // Administration is the whole district's whatever is picked.
        await page.goto('/admin/collections/users')
        await expect(page.getByRole('link', { name: credentials!.email })).toBeVisible({
          timeout: 20_000,
        })

        await page.goto('/admin/collections/posts')
        await pick(page, 'All sites')
        await expect(listed).toBeVisible({ timeout: 20_000 })

        // The dashboard icon goes back to every site (Jason, 2026-12-16): from a list, from another
        // school's page, and from the dashboard itself.
        for (const from of [
          '/admin/collections/posts',
          `/admin/collections/pages/${other.id}`,
          '/admin',
        ]) {
          await page.goto('/admin/collections/events')
          await pick(page, 'School B')
          await page.goto(from)
          await showMenu(page)
          await expect(box(page)).toContainText('School B', { timeout: 20_000 })
          await page.locator('#nav-dashboard').click()
          await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 })
          await expect(box(page)).toContainText('All sites', { timeout: 20_000 })
        }
        await page.goto('/admin/collections/posts')
        await expect(listed).toBeVisible({ timeout: 20_000 })
      } finally {
        await dropPost(post)
        await deletePage(other.admin, other.id)
        await other.admin.dispose()
      }
    },
  )
})

adminTest.describe('Site settings', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y asks which site, then shows everything about it; a card opens one part, with a way back',
    async ({ page }) => {
      adminTest.setTimeout(120_000)
      await page.goto('/admin')
      await showMenu(page)
      await page.locator('#nav-menu-site-settings').click()
      await expect(page).toHaveURL(/\/admin\/site-settings$/, { timeout: 20_000 })
      const screen = page.locator('#site-settings')
      await expect(screen.getByRole('heading', { name: 'Which site?' })).toBeVisible()
      await expect(page).toHaveTitle(/\S/)
      await expectNoBlockingViolations(page, '#site-settings')
      await screen.getByRole('button', { name: 'School A', exact: true }).click()

      await expect(screen.getByRole('heading', { level: 1 })).toHaveText(
        'Site settings — School A',
        {
          timeout: 20_000,
        },
      )
      await expect(box(page)).toContainText('School A')
      await expect(screen.getByRole('heading', { level: 2 })).toHaveText([
        'How it looks',
        'Information',
        'Getting around',
        'For its managers',
      ])
      await expectNoBlockingViolations(page, '#site-settings')

      // One part: its fields, and no others.
      await screen.getByRole('link', { name: /^Colors/ }).click()
      await expect(page).toHaveURL(/\/admin\/collections\/settings\/\d+\?part=colors$/, {
        timeout: 20_000,
      })
      await expect(page.getByRole('heading', { level: 2, name: 'Colors' })).toBeVisible({
        timeout: 20_000,
      })
      await expect(page.locator('[name="primaryColor"]')).toBeVisible()
      await expect(page.locator('[name="siteTitle"]')).toBeHidden()
      await expect(page.locator('.step-nav')).toContainText('Site settings')
      await expect(page.locator('.step-nav')).toContainText('Colors')
      await expectNoBlockingViolations(page, '.document-fields')
      await page.getByRole('link', { name: 'Show every setting on one page' }).click()
      await expect(page.locator('[name="siteTitle"]')).toBeVisible({ timeout: 20_000 })

      // Back, and each record of its own opens School A's.
      await page.locator('#all-settings').click()
      for (const [card, address] of [
        ['Menus', /\/collections\/navigation\/(\d+|create)$/],
        ['Contact information', /\/collections\/contact-info\/(\d+|create)$/],
        ['State report card', /\/collections\/report-cards\/(\d+|create)$/],
      ] as const) {
        await screen.getByRole('link', { name: new RegExp(`^${card}`) }).click()
        await expect(page).toHaveURL(address, { timeout: 20_000 })
        await expect(page.locator('.step-nav')).toContainText(card, { timeout: 20_000 })
        await page.locator('#all-settings').click()
        await expect(screen.getByRole('heading', { level: 1 })).toContainText('School A', {
          timeout: 20_000,
        })
      }

      // Another site, from here; the district has no state report card.
      await page.locator('#site-settings-change').click()
      await page.locator('#site-flyout').getByRole('button', { name: 'DD2 District' }).click()
      await expect(screen.getByRole('heading', { level: 1 })).toContainText('DD2 District', {
        timeout: 20_000,
      })
      await expect(screen.getByRole('link', { name: /^State report card/ })).toHaveCount(0)
    },
  )

  /** Found 2026-12-16: with no site picked, the form was read again a moment after it opened. */
  adminTest(
    'the form is not read again once open, so nothing entered at once is undone',
    async ({ page }) => {
      const tenant = await tenantIdFor(page.request, 'b.localhost')
      const found = await page.request.get(`/api/settings?where[tenant][equals]=${tenant}&depth=0`)
      const { id } = ((await found.json()) as { docs: { id: number }[] }).docs[0]!
      const again: string[] = []
      page.on('request', (r) => {
        const h = r.headers()
        // Not a link's prefetch, which changes nothing on the screen.
        const reads = h['rsc'] && !h['next-router-prefetch']
        if (reads && new URL(r.url()).pathname.endsWith(`/settings/${id}`)) again.push(r.url())
      })
      await page.goto(`/admin/collections/settings/${id}?part=header`)
      const line = page.locator('[name="header.secondLine"]')
      await expect(line).toBeEnabled({ timeout: 20_000 })
      await line.fill('Typed at once')

      // Nor when a site is picked while writing: the box changes, the form does not.
      await pick(page, 'School A')
      await page.waitForTimeout(2_000)
      await expect(line).toHaveValue('Typed at once')
      expect(again).toEqual([])
      // The next screen follows the pick. Nothing was saved.
      await page.goto('/admin/site-settings')
      await expect(page.getByRole('heading', { level: 1 })).toContainText('School A')
    },
  )

  adminTest('a part saved leaves the others as they were', async ({ page }) => {
    const tenant = await tenantIdFor(page.request, 'b.localhost')
    const read = async () =>
      (
        (await (
          await page.request.get(`/api/settings?where[tenant][equals]=${tenant}&depth=0`)
        ).json()) as { docs: Record<string, unknown>[] }
      ).docs[0]!
    const before = await read()
    try {
      await page.goto(`/admin/collections/settings/${before.id}?part=header`)
      const line = page.locator('[name="header.secondLine"]')
      await expect(line).toBeEnabled({ timeout: 20_000 })
      await line.fill('A DDTwo School')
      await page.locator('#action-save').click()
      await expect(page.getByText(/updated successfully/i)).toBeVisible({ timeout: 20_000 })
      const after = await read()
      expect(after.header).toMatchObject({ secondLine: 'A DDTwo School' })
      for (const key of ['siteTitle', 'primaryColor', 'socialLinks', 'schoolCard', 'forms', 'logo'])
        expect(after[key], key).toEqual(before[key])
    } finally {
      await page.request.patch(`/api/settings/${before.id}?depth=0`, {
        data: { header: before.header },
      })
    }
  })
})

schoolTest.describe('a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('has one school: no site to pick, and no Site settings', async ({ page }) => {
    await page.goto('/admin')
    await expect(page.locator('#nav-school')).toBeAttached({ timeout: 20_000 })
    await expect(box(page)).toHaveCount(0)
    await page.goto('/admin/site-settings')
    await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 })
  })
})
