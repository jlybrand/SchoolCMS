import AxeBuilder from '@axe-core/playwright'
import { expect, type Page } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import { dropPage, makePage } from './support/fixture-pages'
import { dropPost, makePost } from './support/fixture-posts'
import { SCHOOL_HOSTNAME, schoolTest, tenantIdFor } from './support/school-session'

/**
 * The dashboard icon at the top of the side navigation, both planes (Jason, 2026-11-12). Built,
 * then locked here (CLAUDE.md: admin views are not test-first).
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'
const BLOCKING = ['critical', 'serious']

const blockingViolations = async (page: Page) =>
  (
    await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  ).violations
    .filter((v) => BLOCKING.includes(v.impact ?? ''))
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)

/** The dashboard icon, once it can really be clicked. */
const reachableLink = async (page: Page) => {
  // Payload remembers, per user and on the server, whether the side navigation was left open, and
  // other specs signed in as the same user flip it. So: open it until the link can really be
  // clicked — a trial click fails while the closed nav leaves the page's content on top of it.
  const link = page.locator('#nav-dashboard')
  await expect(async () => {
    const usable = await link
      .click({ trial: true, timeout: 1_000 })
      .then(() => true)
      .catch(() => false)
    if (!usable)
      await page
        .getByRole('button', { name: /^(Open|Close) Menu$/ })
        .first()
        .click()
    await link.click({ trial: true, timeout: 1_000 })
  }).toPass({ timeout: 20_000 })
  return link
}

/** From another screen, the icon leads home and is marked current there. */
const leadsHome = async (page: Page, from: string, home: string) => {
  await page.goto(from)
  const link = await reachableLink(page)
  await expect(link).toHaveAccessibleName('Dashboard')
  await expect(link).not.toHaveAttribute('aria-current', 'page')
  // First in the side navigation: before the tenant filter (district) and every menu link.
  const first = await page.evaluate(() => {
    const icon = document.getElementById('nav-dashboard')
    const rest = document.querySelectorAll('nav a, nav p, .tenant-selector')
    return (
      icon !== null &&
      rest.length > 0 &&
      [...rest].every((el) => Boolean(icon.compareDocumentPosition(el) & 4))
    )
  })
  expect(first).toBe(true)
  await link.click()
  await expect(page).toHaveURL(/\/admin\/?$/)
  await expect(page.locator(home)).toBeVisible({ timeout: 20_000 })
  await expect(link).toHaveAttribute('aria-current', 'page')
}

adminTest.describe('the dashboard icon — district', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(`@a11y leads home from anywhere`, async ({ page }) => {
    await leadsHome(page, '/admin/collections/pages', '#district-dashboard')
    expect(await blockingViolations(page)).toEqual([])
  })
})

/**
 * The dashboard icon resets "Filter by Tenant" (Jason, 2026-12-08): back home, every site again.
 * The plugin keeps the choice in its `payload-tenant` cookie and shows it on the span around the
 * admin (`data-selected-tenant-id`); both are read here.
 */
const selectedSite = (page: Page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-selected-tenant-id]')
        ?.getAttribute('data-selected-tenant-id') ?? null,
  )
/** What the select itself shows (Jason, 2026-12-08: the state cleared but the box still named it). */
const shownSite = (page: Page) => page.locator('.tenant-selector .rs__single-value')
const siteCookie = async (page: Page) =>
  (await page.context().cookies()).find((c) => c.name === 'payload-tenant')?.value ?? null

adminTest.describe('the dashboard icon resets the site filter — district', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    'a site chosen in "Filter by Tenant" is cleared on the way home',
    async ({ page, baseURL }) => {
      const site = String(await tenantIdFor(page.request, SCHOOL_HOSTNAME))
      const { hostname } = new URL(baseURL ?? 'http://localhost:3000')
      await page
        .context()
        .addCookies([{ name: 'payload-tenant', value: site, domain: hostname, path: '/' }])
      try {
        await page.goto('/admin/collections/pages')
        await expect.poll(() => selectedSite(page), { timeout: 20_000 }).toBe(site)
        await expect(shownSite(page)).toHaveText('School A')

        await leadsHome(page, '/admin/collections/pages', '#district-dashboard')
        await expect.poll(() => selectedSite(page)).toBeNull()
        expect(await siteCookie(page)).toBeNull()
        await expect(shownSite(page)).toHaveCount(0)

        // Already home: clicked again with a site chosen, it clears there too.
        await page
          .context()
          .addCookies([{ name: 'payload-tenant', value: site, domain: hostname, path: '/' }])
        await page.goto('/admin')
        await expect.poll(() => selectedSite(page), { timeout: 20_000 }).toBe(site)
        await expect(shownSite(page)).toHaveText('School A')
        await (await reachableLink(page)).click()
        await expect.poll(() => selectedSite(page)).toBeNull()
        expect(await siteCookie(page)).toBeNull()
        await expect(shownSite(page)).toHaveCount(0)

        // And it stays cleared on the next screen.
        await page.goto('/admin/collections/pages')
        await expect(page.locator('#nav-dashboard')).toBeVisible({ timeout: 20_000 })
        expect(await selectedSite(page)).toBeNull()
        await expect(shownSite(page)).toHaveCount(0)
      } finally {
        await page.context().clearCookies({ name: 'payload-tenant' })
      }
    },
  )
})

adminTest.describe('the dashboard icon resets a site chosen in the select — district', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest('chosen with the select, as a person does, then home', async ({ page }) => {
    try {
      for (const from of ['/admin/collections/pages', '/admin']) {
        await page.goto(from)
        const link = await reachableLink(page)
        const select = page.locator('.tenant-selector')
        await select.locator('.rs__control').click()
        await page.locator('.rs__option', { hasText: /^School A$/ }).click()
        await expect(shownSite(page)).toHaveText('School A')
        await expect.poll(() => selectedSite(page)).not.toBeNull()

        await link.click()
        await expect(page).toHaveURL(/\/admin\/?$/)
        await expect.poll(() => selectedSite(page)).toBeNull()
        await expect(shownSite(page)).toHaveCount(0)
      }
    } finally {
      await page.context().clearCookies({ name: 'payload-tenant' })
    }
  })
})

/**
 * From an open page or post (Jason, 2026-12-08: "not reset until clicked again"): the plugin's
 * tenant field keeps the select on the document's site while the form is on screen, so the reset
 * waits until the dashboard has opened.
 */
adminTest.describe(
  'the dashboard icon resets the site from an open page or post — district',
  () => {
    adminTest.skip(credentials === null, SKIP)

    adminTest('one click, from a page and from a post', async ({ page, baseURL }) => {
      const pageDoc = await makePage(baseURL)
      const post = await makePost(baseURL)
      try {
        for (const path of [
          `/admin/collections/pages/${pageDoc.id}`,
          `/admin/collections/posts/${post.id}`,
        ]) {
          await page.goto(path)
          await expect.poll(() => selectedSite(page), { timeout: 20_000 }).not.toBeNull()
          const link = await reachableLink(page)
          await link.click()
          await expect(page).toHaveURL(/\/admin\/?$/)
          await expect.poll(() => selectedSite(page), { timeout: 10_000 }).toBeNull()
          await expect(shownSite(page)).toHaveCount(0)
          expect(await siteCookie(page)).toBeNull()
        }
      } finally {
        await page.context().clearCookies({ name: 'payload-tenant' })
        await dropPost(post)
        await dropPage(pageDoc)
      }
    })
  },
)

schoolTest.describe('the dashboard icon keeps a school manager on their school', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('their one site stays chosen', async ({ page }) => {
    await page.goto('/admin/collections/pages')
    await expect.poll(() => selectedSite(page), { timeout: 20_000 }).not.toBeNull()
    const theirs = await selectedSite(page)
    await leadsHome(page, '/admin/collections/pages', '#school-home')
    expect(await selectedSite(page)).toBe(theirs)
  })
})

schoolTest.describe('the dashboard icon — school', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest(`@a11y leads to the school's home, above its name`, async ({ page }) => {
    await leadsHome(page, '/admin/collections/pages', '#school-home')
    // Above "Your school".
    const order = await page
      .locator('#nav-dashboard, #nav-school')
      .evaluateAll((els) => els.map((el) => el.id))
    expect(order).toEqual(['nav-dashboard', 'nav-school'])
    expect(await blockingViolations(page)).toEqual([])
  })
})
