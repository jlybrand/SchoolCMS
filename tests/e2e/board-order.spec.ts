import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test'

import { ADMIN_STORAGE_STATE, adminCredentials, adminTest } from './support/admin-session'
import { expectNoBlockingViolations, uniqueTitle } from './support/fixture-pages'
import { schoolTest, tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * A board's list order (Jason, 2026-12-03): the district arranges a board's posts with Move up /
 * Move down on the Posts screen, and a feed set to "list order" shows that order on the site.
 *
 * The lock-in CLAUDE.md's exception table requires for custom admin React. The ordering rules are
 * `tests/unit/lib/list-order.test.ts`; the move and the feed over real Payload are
 * `tests/integration/board-order.test.ts`.
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const BODY = {
  root: {
    type: 'root',
    direction: null,
    format: '',
    indent: 0,
    version: 1,
    children: [
      { type: 'paragraph', version: 1, children: [{ type: 'text', text: 'Words.', version: 1 }] },
    ],
  },
}

const asDistrict = (baseURL: string | undefined) =>
  playwrightRequest.newContext({
    ...(baseURL ? { baseURL } : {}),
    storageState: ADMIN_STORAGE_STATE,
  })

/** A board of its own on School B — no other spec posts there mid-run — with three posts. */
const boardWithPosts = async (admin: APIRequestContext) => {
  const tenant = await tenantIdFor(admin, 'b.localhost')
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
  const folder = await admin.post('/api/post-folders?depth=0', {
    data: { tenant, name: `Arranged ${stamp}` },
  })
  expect(folder.ok(), await folder.text()).toBe(true)
  const folderId = ((await folder.json()) as { doc: { id: number } }).doc.id
  const board = await admin.post('/api/post-boards?depth=0', {
    data: { tenant, folder: folderId, name: `Arranged ${stamp}` },
  })
  expect(board.ok(), await board.text()).toBe(true)
  const boardId = ((await board.json()) as { doc: { id: number } }).doc.id
  const day = 24 * 60 * 60 * 1000
  const titles = {
    old: uniqueTitle('Old news'),
    mid: uniqueTitle('Middle news'),
    fresh: uniqueTitle('Fresh news'),
  }
  const ids: number[] = []
  for (const [title, daysAgo] of [
    [titles.old, 30],
    [titles.mid, 20],
    [titles.fresh, 10],
  ] as const) {
    const res = await admin.post('/api/posts?depth=0', {
      data: {
        tenant,
        board: boardId,
        title,
        body: BODY,
        visibility: 'public',
        publishedDate: new Date(Date.now() - daysAgo * day).toISOString(),
        _status: 'published',
      },
    })
    expect(res.ok(), await res.text()).toBe(true)
    ids.push(((await res.json()).doc as { id: number }).id)
  }
  const cleanup = async () => {
    for (const id of ids) await admin.delete(`/api/posts/${id}`)
    await admin.delete(`/api/post-boards/${boardId}`)
    await admin.delete(`/api/post-folders/${folderId}`)
  }
  return { tenant, board: boardId, titles, cleanup }
}

adminTest.describe('a board’s list order — district', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    'Move up / Move down arrange the board, focus follows the post, and a list-order feed agrees',
    async ({ page, baseURL }) => {
      const admin = await asDistrict(baseURL)
      const { tenant, board, titles, cleanup } = await boardWithPosts(admin)
      let pageId: number | null = null
      try {
        await page.goto(`/admin/collections/posts?board=${board}`)
        const rows = page.locator('#announcements tbody tr td:first-child')
        // Never arranged: newest first.
        await expect(rows).toHaveText([titles.fresh, titles.mid, titles.old])

        // The top post's Move up does nothing; it says so without leaving the tab order.
        const topUp = page.getByRole('button', { name: `Move “${titles.fresh}” up` })
        await expect(topUp).toHaveAttribute('aria-disabled', 'true')

        // By keyboard: Old news up twice — focus stays on its button as the row moves.
        const oldUp = page.getByRole('button', { name: `Move “${titles.old}” up` })
        await oldUp.focus()
        await page.keyboard.press('Enter')
        await expect(rows).toHaveText([titles.fresh, titles.old, titles.mid])
        await expect(oldUp).toBeFocused()
        await page.keyboard.press('Enter')
        await expect(rows).toHaveText([titles.old, titles.fresh, titles.mid])
        await expect(oldUp).toBeFocused()
        await expect(oldUp).toHaveAttribute('aria-disabled', 'true')

        await page.getByRole('button', { name: `Move “${titles.fresh}” down` }).click()
        await expect(rows).toHaveText([titles.old, titles.mid, titles.fresh])

        // Kept: read again from scratch.
        await page.reload()
        await expect(rows).toHaveText([titles.old, titles.mid, titles.fresh])
        await expectNoBlockingViolations(page, '#announcements')

        // A feed in list order on School B's page shows the same order.
        const slug = `arranged-${Date.now()}`
        const made = await admin.post('/api/pages?depth=0', {
          data: {
            tenant,
            title: uniqueTitle('Arranged news'),
            slug,
            visibility: 'public',
            layout: [
              { blockType: 'feed', heading: 'Arranged news', boards: [board], order: 'list' },
            ],
            _status: 'published',
          },
        })
        expect(made.ok(), await made.text()).toBe(true)
        pageId = ((await made.json()).doc as { id: number }).id
        const feed = page.getByRole('region', { name: 'Arranged news' })
        await expect(async () => {
          await page.goto(siteUrl(baseURL, 'b.localhost', `/${slug}`))
          await expect(feed).toBeVisible({ timeout: 1_000 })
        }).toPass({ timeout: 15_000 })
        await expect(feed.getByRole('heading', { level: 3 })).toHaveText([
          titles.old,
          titles.mid,
          titles.fresh,
        ])
      } finally {
        if (pageId) await admin.delete(`/api/pages/${pageId}`)
        await cleanup()
        await admin.dispose()
      }
    },
  )
})

schoolTest.describe('a board’s list order — school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest(
    'a school manager sees their board in order, with no Move buttons',
    async ({ page }) => {
      await page.goto('/admin/collections/posts')
      await expect(page.locator('#announcements #board-heading')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByRole('columnheader', { name: 'Order' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /^Move “/ })).toHaveCount(0)
    },
  )
})
