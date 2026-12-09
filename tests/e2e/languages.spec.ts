import { expect, type Page } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import { expectNoBlockingViolations } from './support/fixture-pages'
import { SCHOOL_HOSTNAME, schoolTest } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * THE DISTRICT'S LANGUAGES (Phase 7 PR 6; Jason, 2026-12-09, option A): one list for every site,
 * on the district's side menu. A language turned off sends a visitor to the English page, so a
 * shared link keeps working. The lock and the activity log are integration-tested
 * (`tests/integration/languages.test.ts`); here the e2e server has the fake engine, so the boxes
 * are live. Korean is the language toggled: no other spec uses it.
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const setKorean = async (page: Page, on: boolean) => {
  await page.goto('/admin/globals/languages')
  const korean = page.getByRole('checkbox', { name: 'Korean' })
  await expect(korean).toBeEditable({ timeout: 20_000 })
  if ((await korean.isChecked()) !== on) {
    await korean.click()
    await page.locator('#action-save').click()
    await expect(page.getByText(/updated successfully/i)).toBeVisible({ timeout: 20_000 })
  }
}

adminTest.describe('the district turns languages on and off', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y from the side menu; off, its pages send visitors to the English; on again, served',
    async ({ page, baseURL }) => {
      try {
        // Under Administration on the Dashboard, beside Translations (Jason, 2026-12-09).
        await page.goto('/admin')
        await expect(page.getByRole('link', { name: 'Edit Languages' })).toHaveAttribute(
          'href',
          '/admin/globals/languages',
        )
        await page.goto('/admin/globals/languages')
        // Each language by its English name, all on as seeded.
        for (const name of [
          'Spanish',
          'Chinese (Simplified)',
          'Korean',
          'Portuguese',
          'Arabic',
          'French',
          'Italian',
          'Russian',
          'Tagalog',
          'Japanese',
        ]) {
          await expect(page.getByRole('checkbox', { name })).toBeChecked({ timeout: 20_000 })
        }
        await expectNoBlockingViolations(page, 'body')
        // Payload's word "Globals" is never shown; "Translations" opens its screen, and offers
        // no "Create new" — corrections are made on that screen.
        await page.goto('/admin')
        await expect(page.getByRole('heading', { name: 'Globals' })).toHaveCount(0)
        const admin = page.locator('.collections__group').filter({
          has: page.getByRole('heading', { name: 'Administration' }),
        })
        await expect(admin.getByRole('heading', { name: 'Languages' })).toBeVisible()
        await expect(admin.getByRole('heading', { name: 'Translations' })).toBeVisible()
        await expect(page.getByRole('link', { name: /Create new Translation/ })).toHaveCount(0)
        await expect(page.getByRole('link', { name: 'Show all Translations' })).toHaveAttribute(
          'href',
          '/admin/collections/translation-overrides',
        )
        await page.goto('/admin/collections/translation-overrides')
        await expect(page).toHaveURL(/\/admin\/translations$/, { timeout: 20_000 })
        // In the admin's frame, as Languages is (Jason, 2026-12-09): the menu button, the account.
        await expect(page.getByRole('heading', { level: 1 })).toContainText('Translations')
        await expect(
          page.getByRole('button', { name: /^(Open|Close) Menu$/ }).first(),
        ).toBeVisible()
        await expect(page.getByRole('link', { name: 'Account' })).toBeVisible()

        await setKorean(page, false)
        // A shared Korean link lands on the same page in English.
        const visitor = await page.context().newPage()
        await visitor.goto(siteUrl(baseURL, SCHOOL_HOSTNAME, '/ko/about'))
        await expect(visitor).toHaveURL(siteUrl(baseURL, SCHOOL_HOSTNAME, '/about'))
        await expect(visitor.locator('html')).toHaveAttribute('lang', 'en')
        // …and the switcher no longer offers it.
        await visitor.goto(siteUrl(baseURL, SCHOOL_HOSTNAME, '/es/about'))
        const switcher = visitor.getByRole('navigation', { name: /Language/ })
        await switcher.locator('summary').click()
        await expect(switcher.getByRole('link', { name: 'Español' })).toBeVisible()
        await expect(switcher.getByRole('link', { name: '한국어' })).toHaveCount(0)

        await setKorean(page, true)
        await visitor.goto(siteUrl(baseURL, SCHOOL_HOSTNAME, '/ko/about'))
        await expect(visitor.locator('html')).toHaveAttribute('lang', 'ko')
        await expect(visitor).toHaveURL(siteUrl(baseURL, SCHOOL_HOSTNAME, '/ko/about'))
        await visitor.close()
      } finally {
        await setKorean(page, true)
      }
    },
  )
})

schoolTest.describe('a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('has no Languages, in the menu or by address', async ({ page }) => {
    await page.goto('/admin')
    await expect(page.getByRole('button', { name: 'Pages', exact: true }).first()).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByRole('link', { name: /Languages/ })).toHaveCount(0)
    await page.goto('/admin/globals/languages')
    await expect(page.getByRole('checkbox', { name: 'Korean' })).toHaveCount(0)
  })
})
