import { expect } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import { uniqueTitle } from './support/fixture-pages'
import { SCHOOL_HOSTNAME } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * The Phase 7 exit check (`05`): "an emergency alert publishes in every Tier 1 language from a
 * template in under 60 seconds" — as built (Jason, 2026-12-09), translated like any other words
 * rather than from a pre-translated library (`08` §7.2), in all ten Tier 1 languages. Posted from
 * its template through the district's form, then read on a school's page in each language; timed
 * from Save to the last language showing it. Logged as `alert-to-every-language`.
 *
 * The rest of the exit criterion is proven where it was built; the close-out maps each clause to
 * its proof (`docs/phases/07-localization.md` §12). The e2e server runs the FAKE engine
 * (`[ko] …`), so this times the platform's path, not a real engine's latency.
 */

const TIER_1 = ['es', 'zh-Hans', 'ko', 'pt', 'ar', 'fr', 'it', 'ru', 'tl', 'ja'] as const

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

adminTest.describe('Phase 7 exit', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    'an emergency alert from its template is on a school’s site in every Tier 1 language in under 60 seconds',
    async ({ page, baseURL }, testInfo) => {
      adminTest.setTimeout(120_000)
      const reason = uniqueTitle('ice')
      let id: number | null = null
      try {
        await page.goto('/admin/collections/alerts/create')
        await expect(page.getByLabel('Use a template')).toBeChecked({ timeout: 20_000 })
        await page.getByText('School closure (emergency)', { exact: true }).click()
        await page.getByLabel('Day').fill('Wednesday')
        await page.getByLabel('Reason').fill(reason)

        const saved = Date.now()
        await page.locator('#action-save').click()
        await expect(page).toHaveURL(/\/admin\/collections\/alerts\/\d+$/, { timeout: 20_000 })
        id = Number(/\/alerts\/(\d+)$/.exec(page.url())?.[1])

        for (const locale of TIER_1) {
          const school = siteUrl(baseURL, SCHOOL_HOSTNAME, `/${locale}/about`)
          await expect(async () => {
            await page.goto(school)
            const alerts = page.getByRole('region', { name: `[${locale}] Alerts` })
            await expect(alerts, locale).toContainText(
              `[${locale}] Emergency: [${locale}] Schools are closed on Wednesday because of ${reason}.`,
              { timeout: 1_000 },
            )
          }).toPass({ timeout: 60_000 })
          await expect(page.locator('html')).toHaveAttribute('lang', locale)
          await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr')
        }
        const ms = Date.now() - saved
        testInfo.annotations.push({ type: 'alert-to-every-language', description: `${ms} ms` })
        console.log(`alert-to-every-language: ${ms} ms`)
        expect(ms).toBeLessThan(60_000)
      } finally {
        if (id !== null) await page.request.delete(`/api/alerts/${id}`)
      }
    },
  )
})
