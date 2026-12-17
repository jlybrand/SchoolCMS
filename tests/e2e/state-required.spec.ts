import { expect } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import { expectNoBlockingViolations } from './support/fixture-pages'
import { tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * State-required information (Jason, 2026-12-17): the district's form in Administration, the section on a district
 * page, and the link in every site's footer. The rules are unit- and integration-tested.
 */
const credentials = adminCredentials()
const SKIP = 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env'

adminTest.describe('state-required information', () => {
  adminTest.skip(credentials === null, SKIP)
  // One form for the whole district: the second test changes it, so they take turns.
  adminTest.describe.configure({ mode: 'serial' })

  adminTest('@a11y the form is in Administration, the district’s alone', async ({ page }) => {
    await page.goto('/admin/administration')
    await page.getByRole('link', { name: /^State-required information/ }).click()
    await expect(page).toHaveURL(/\/admin\/globals\/state-required$/, { timeout: 20_000 })
    await expect(page.getByText('School board orientation completed (percent)')).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.locator('[id^="items-row-"]')).toHaveCount(16)
    // Each folded under its own name, A to Z.
    await expect(page.locator('#items-row-0')).toContainText('Administrative cost reports')
    await expectNoBlockingViolations(page, 'main')
  })

  adminTest(
    '@a11y on a district page, and linked from a school’s footer',
    async ({ page, baseURL }) => {
      const admin = page.request
      const district = await tenantIdFor(admin, 'localhost')
      const stamp = Date.now()
      const made: number[] = []
      const mk = async (data: Record<string, unknown>) => {
        const res = await admin.post('/api/pages?depth=0', {
          data: { tenant: district, visibility: 'public', _status: 'published', ...data },
        })
        expect(res.ok(), await res.text()).toBe(true)
        const { id } = ((await res.json()) as { doc: { id: number } }).doc
        made.push(id)
        return id
      }
      const budget = await mk({ title: 'Budget', slug: `budget-${stamp}` })
      const shows = await mk({
        title: 'State required',
        slug: `state-required-${stamp}`,
        layout: [{ blockType: 'stateRequired' }],
      })
      // The school board's page: the figure alone (Jason, 2026-12-17).
      await mk({
        title: 'Board',
        slug: `board-${stamp}`,
        layout: [{ blockType: 'stateRequired', show: 'figure' }],
      })
      const was = await (await admin.get('/api/globals/state-required?depth=0')).json()
      try {
        const set = await admin.post('/api/globals/state-required?depth=0', {
          data: {
            page: shows,
            orientationPercent: 86,
            items: [
              { label: 'Annual budget', linkType: 'page', page: budget },
              {
                label: 'Sex offender registry',
                linkType: 'address',
                href: 'https://sor.sled.sc.gov',
              },
            ],
          },
        })
        expect(set.ok(), await set.text()).toBe(true)

        await page.goto(siteUrl(baseURL, 'localhost', `/state-required-${stamp}`))
        const section = page.getByRole('region', { name: 'State required information' })
        await expect(section).toBeVisible({ timeout: 20_000 })
        await expect(section).toContainText('School board orientation completed: 86%')
        await expect(section.getByRole('link', { name: 'Annual budget' })).toHaveAttribute(
          'href',
          `/budget-${stamp}`,
        )
        await expectNoBlockingViolations(page, 'main')

        await page.goto(siteUrl(baseURL, 'localhost', `/board-${stamp}`))
        const board = page.getByRole('region', { name: 'School board orientation' })
        await expect(board).toContainText('School board orientation completed: 86%', {
          timeout: 20_000,
        })
        await expect(board.getByRole('link')).toHaveCount(0)

        // A school's footer: the district's page, its whole address.
        await page.goto(siteUrl(baseURL, 'a.localhost', '/'))
        const link = page
          .locator('footer')
          .getByRole('link', { name: 'State required information' })
        await expect(link).toHaveAttribute('href', new RegExp(`/state-required-${stamp}$`), {
          timeout: 20_000,
        })
      } finally {
        await admin.post('/api/globals/state-required?depth=0', {
          data: {
            page: was.page ?? null,
            orientationPercent: was.orientationPercent ?? null,
            items: was.items,
          },
        })
        for (const id of made) await admin.delete(`/api/pages/${id}?overrideLock=true`)
      }
    },
  )
})
