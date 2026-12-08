import { expect } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import { schoolRequest } from './support/fixture-pages'

/**
 * "Words to keep in English" (Phase 7 PR 2d; Jason, 2026-12-08): the district adds a word on
 * Payload's own form; it is listed; a school manager has no way to it. Built, then locked here
 * (CLAUDE.md: admin views are not test-first). The screens' axe checks are in
 * `admin-planes-axe.spec.ts`; how the words are kept is unit-tested.
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

adminTest.describe('words to keep in English', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest('the district adds one on the form, and it is listed', async ({ page }) => {
    const term = `Green Wave ${Date.now()}`
    let id: number | null = null
    try {
      await page.goto('/admin/collections/glossary-terms/create')
      await page.locator('#field-term').fill(term)
      await page.locator('#field-note').fill('The mascot.')
      const saved = page.waitForResponse(
        (res) => res.url().includes('/api/glossary-terms') && res.request().method() === 'POST',
      )
      await page.getByRole('button', { name: 'Save' }).click()
      const response = await saved
      expect(response.ok()).toBe(true)
      id = ((await response.json()).doc as { id: number }).id

      await page.goto('/admin/collections/glossary-terms')
      await expect(page.locator('tbody')).toContainText(term, { timeout: 20_000 })
    } finally {
      if (id !== null) await page.request.delete(`/api/glossary-terms/${id}`)
    }
  })

  adminTest('a school manager can neither read nor add to it', async ({ baseURL }) => {
    const school = await schoolRequest(baseURL)
    try {
      const list = await school.get('/api/glossary-terms')
      expect(list.ok() ? ((await list.json()).docs as unknown[]).length : 0).toBe(0)
      expect((await school.post('/api/glossary-terms', { data: { term: 'X' } })).ok()).toBe(false)
    } finally {
      await school.dispose()
    }
  })
})
