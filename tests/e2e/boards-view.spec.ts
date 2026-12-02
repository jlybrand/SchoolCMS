import { expect } from '@playwright/test'

import { adminCredentials, adminTest as test } from './support/admin-session'
import { followLink } from './support/follow-link'
import { expectNoBlockingViolations } from './support/fixture-pages'

/**
 * The district's boards screen (Jason, 2026-10-28): each site's folders, each opened to pick a
 * board — boards belong to folders. Custom admin React, so locked with a flow here and axe in
 * `admin-planes-axe.spec.ts` (CLAUDE.md's exception table). The grouping is
 * `tests/unit/admin/board-tree.test.ts`.
 */

const credentials = adminCredentials()

test.describe('post boards, by folder', () => {
  test.skip(
    credentials === null,
    'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.',
  )

  test('@smoke open a site’s folder, pick its board, and land on the board', async ({ page }) => {
    await page.goto('/admin/collections/post-boards')
    const view = page.locator('#boards')
    await expect(view.getByRole('heading', { level: 1 })).toHaveText('Post boards', {
      timeout: 20_000,
    })

    // The seed gives School A a folder named after it, holding a "News" board.
    const site = view.getByRole('region', { name: 'School A' })
    const folder = site
      .locator('details')
      .filter({ has: page.locator('summary', { hasText: /^School A \(/ }) })
    await expect(folder).not.toHaveAttribute('open')
    await folder.locator('summary').click()
    await expect(folder).toHaveAttribute('open', '')

    await followLink(
      page,
      folder.getByRole('link', { name: 'News', exact: true }),
      /\/admin\/collections\/post-boards\/\d+$/,
    )
    await expect(page.locator('#field-name')).toHaveValue('News', { timeout: 20_000 })
  })

  test('@smoke post a post from the boards screen: the board, its headline, its form', async ({
    page,
  }) => {
    // Board-first, as in Finalsite (Jason, 2026-10-29): the board is chosen here, not on the form.
    await page.goto('/admin/collections/post-boards')
    const site = page.locator('#boards').getByRole('region', { name: 'School A' })
    const folder = site
      .locator('details')
      .filter({ has: page.locator('summary', { hasText: /^School A \(/ }) })
    await expect(folder.locator('summary')).toBeVisible({ timeout: 20_000 })
    await folder.locator('summary').click()
    await expect(folder).toHaveAttribute('open', '')

    // Named in full for a screen reader — every site has a "News".
    await followLink(
      page,
      folder.getByRole('link', { name: 'New post on School A · School A → News' }),
      /^\/admin\/new-post$/,
    )
    // New announcement, on that board alone (Jason, 2026-12-02).
    await expect(page.locator('#new-post-board')).toHaveText('School A · School A → News', {
      timeout: 20_000,
    })
    const view = page.locator('#new-post')
    await expect(view.getByRole('heading', { name: 'New post' })).toBeVisible()
    // The board is decided: no choice offered, and no site question from Payload.
    await expect(view.getByRole('radio')).toHaveCount(0)

    const title = `Board-first ${Date.now()}`
    const headline = view.getByLabel('What is the headline?')
    await expect(async () => {
      await headline.fill(title)
      await expect(headline).toHaveValue(title, { timeout: 1_000 })
    }).toPass({ timeout: 15_000 })
    await view.getByRole('button', { name: 'Write the post' }).click()
    await page.waitForURL(/\/admin\/collections\/posts\/\d+$/, { timeout: 20_000 })
    const id = new URL(page.url()).pathname.split('/').pop()

    try {
      await expect(page.locator('#field-title')).toHaveValue(title, { timeout: 20_000 })
      // The plugin keeps its site question in the page, hidden; it must not open.
      await expect(page.locator('#assign-tenant-field-modal')).toBeHidden()
      const stored = await page.request.get(`/api/posts/${id}?draft=true&depth=1`)
      const doc = (await stored.json()) as {
        board: { label: string }
        tenant: { name: string }
        _status: string
      }
      expect(doc.board.label).toBe('School A · School A → News')
      expect(doc.tenant.name).toBe('School A')
      // Started, not published: the district publishes from the form, as with any post.
      expect(doc._status).toBe('draft')
    } finally {
      await page.request.delete(`/api/posts/${id}`)
    }
  })

  test('without a board, New post asks the district which board first, by site', async ({
    page,
  }) => {
    await page.goto('/admin/new-post')
    const view = page.locator('#new-post')
    const question = view.getByRole('group', { name: 'Which board is it for?' })
    await expect(question).toBeVisible({ timeout: 20_000 })
    for (const site of ['School A', 'School B']) await expect(question).toContainText(site)
    await expect(view.getByLabel('What is the headline?')).toHaveCount(0)
    // Every site has a "News": each choice is named with its site and folder.
    await expect(
      question.getByRole('radio', { name: 'News — School B · School B', exact: true }),
    ).toBeVisible()
  })

  /** New board (Jason, 2026-12-02): the site, a folder — here a new one — and a name. */
  test('@a11y New board makes a board in a new folder and opens it', async ({ page }) => {
    const res = await page.request.get('/api/tenants?where[name][equals]=School B&limit=1&depth=0')
    const [schoolB] = (await res.json()).docs as { id: number }[]
    const stamp = Date.now()
    let board: string | null = null
    try {
      await page.goto('/admin/new-board')
      const view = page.locator('#new-board')
      const sites = view.getByRole('group', { name: 'Which site is it for?' })
      await expect(sites).toBeVisible({ timeout: 20_000 })
      await sites.getByRole('radio', { name: 'School B', exact: true }).check()
      await view.getByRole('button', { name: 'Next' }).click()
      await expect(view.locator('#new-board-site')).toContainText('School B', { timeout: 20_000 })

      // Nothing filled in: every problem at once, in words.
      const make = view.getByRole('button', { name: 'Make the board' })
      await expect(async () => {
        await make.click()
        await expect(view.getByText('Give the board a name.')).toBeVisible({ timeout: 1_000 })
      }).toPass({ timeout: 20_000 })
      await expectNoBlockingViolations(page, '#new-board')

      await view.getByRole('radio', { name: 'A new folder' }).check()
      await view.getByLabel('What is the new folder called?').fill(`Clubs ${stamp}`)
      await view.getByLabel('What is the board called?').fill(`Chess ${stamp}`)
      await make.click()
      await page.waitForURL(/\/admin\/collections\/posts\?board=\d+$/, { timeout: 20_000 })
      board = new URL(page.url()).searchParams.get('board')
      await expect(page.locator('#board-heading')).toHaveText(`Clubs ${stamp} → Chess ${stamp}`, {
        timeout: 20_000,
      })
      const stored = await page.request.get(`/api/post-boards/${board}?depth=1`)
      const doc = (await stored.json()) as { tenant: { id: number }; folder: { tenant: number } }
      expect(doc.tenant.id).toBe(schoolB!.id)
    } finally {
      if (board) {
        const stored = await page.request.get(`/api/post-boards/${board}?depth=0`)
        const folder = ((await stored.json()) as { folder: number }).folder
        await page.request.delete(`/api/post-boards/${board}`)
        await page.request.delete(`/api/post-folders/${folder}`)
      }
    }
  })

  test('a folder opens and closes from the keyboard', async ({ page }) => {
    await page.goto('/admin/collections/post-boards')
    const summary = page.locator('#boards summary').first()
    await expect(summary).toBeVisible({ timeout: 20_000 })
    await summary.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#boards details').first()).toHaveAttribute('open', '')
    await page.keyboard.press('Enter')
    await expect(page.locator('#boards details').first()).not.toHaveAttribute('open')
  })

  test('links to add a folder and a board', async ({ page }) => {
    await page.goto('/admin/collections/post-boards')
    const view = page.locator('#boards')
    await expect(view.getByRole('link', { name: 'Add a folder' })).toHaveAttribute(
      'href',
      '/admin/collections/post-folders/create',
    )
    await expect(view.getByRole('link', { name: 'New board' })).toHaveAttribute(
      'href',
      '/admin/new-board',
    )
  })
})
