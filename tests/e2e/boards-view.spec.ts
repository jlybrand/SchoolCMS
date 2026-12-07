import { expect } from '@playwright/test'

import { adminCredentials, adminTest as test } from './support/admin-session'
import { expectNoBlockingViolations } from './support/fixture-pages'

/**
 * Starting a post without a board chosen (Jason, 2026-12-02). Boards are chosen and managed in
 * the Posts panel (2026-12-07) — `board-actions.spec.ts`, `side-nav.spec.ts`. The grouping is `tests/unit/admin/board-tree.test.ts`.
 */

const credentials = adminCredentials()

test.describe('post boards, by folder', () => {
  test.skip(
    credentials === null,
    'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.',
  )

  test('without a board, New post asks the district which board first, by site', async ({
    page,
  }) => {
    await page.goto('/admin/new-post')
    const view = page.locator('#new-post')
    const question = view.getByRole('group', { name: 'Which board is it for?' })
    await expect(question).toBeVisible({ timeout: 20_000 })
    for (const site of ['School A', 'School B']) await expect(question).toContainText(site)
    await expect(page.locator('#field-title')).toHaveCount(0)
    // Every site has a "News": each choice is named with its site and folder.
    await expect(
      question.getByRole('radio', { name: 'News — School B · School B', exact: true }),
    ).toBeVisible()
  })
})
