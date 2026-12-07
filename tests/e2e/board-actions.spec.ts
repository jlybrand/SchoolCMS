import { expect, type APIRequestContext, type Page } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import { expectNoBlockingViolations, uniqueTitle } from './support/fixture-pages'
import { schoolTest, tenantIdFor } from './support/school-session'

/**
 * Folders and boards are managed in the Posts panel's Boards level, from each one's ⋯ (Jason,
 * 2026-12-07: "The Posts screen should be limited to Posts functions"): a folder's Add a board ·
 * Settings · Delete; a board's Move to a new folder · Add a post · Settings · Delete; Add a folder
 * above them. Delete is never possible while a folder has boards or a board has posts. The old
 * boards and folders screens send the district to the Posts screen.
 *
 * The lock-in CLAUDE.md's exception table requires for custom admin React. The checks are
 * `tests/unit/admin/announcements.test.ts`; the delete refusals over real Payload are
 * `tests/integration/board-delete.test.ts`.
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

const idOf = async (res: Awaited<ReturnType<APIRequestContext['post']>>) => {
  expect(res.ok(), await res.text()).toBe(true)
  return ((await res.json()) as { doc: { id: number } }).doc.id
}

/** On School B, alone: two folders of its own, a board in the first, with one post. */
const setUp = async (api: APIRequestContext) => {
  const tenant = await tenantIdFor(api, 'b.localhost')
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
  const folder = await idOf(
    await api.post('/api/post-folders?depth=0', { data: { tenant, name: `Clubs ${stamp}` } }),
  )
  const spare = await idOf(
    await api.post('/api/post-folders?depth=0', { data: { tenant, name: `Arts ${stamp}` } }),
  )
  const board = await idOf(
    await api.post('/api/post-boards?depth=0', {
      data: { tenant, folder, name: `Chess ${stamp}` },
    }),
  )
  const post = await idOf(
    await api.post('/api/posts?depth=0', {
      data: { tenant, board, title: uniqueTitle('Chess match'), body: BODY, visibility: 'public' },
    }),
  )
  const made: number[] = []
  const cleanup = async () => {
    await api.delete(`/api/posts/${post}`)
    await api.delete(`/api/post-boards/${board}`)
    for (const id of [folder, spare, ...made]) await api.delete(`/api/post-folders/${id}`)
  }
  return { tenant, stamp, folder, spare, board, post, made, cleanup }
}

/** A board's posts on the screen, and the panel open on its Boards level beside them. */
const openPanel = async (page: Page, board: number) => {
  await page.goto(`/admin/collections/posts?board=${board}`)
  await expect(page.locator('#board-heading')).toBeVisible({ timeout: 20_000 })
  const panel = page.locator('#site-flyout')
  const posts = page.locator('#nav-menu-posts')
  await expect(async () => {
    const usable = await posts
      .click({ trial: true, timeout: 1_000 })
      .then(() => true)
      .catch(() => false)
    if (!usable)
      await page
        .getByRole('button', { name: /^(Open|Close) Menu$/ })
        .first()
        .click()
    await posts.click({ timeout: 2_000 })
    await expect(panel.getByRole('heading', { level: 2, name: 'Boards' })).toBeVisible({
      timeout: 2_000,
    })
  }).toPass({ timeout: 20_000 })
  return panel
}

/** Open a ⋯ and choose one of its actions; the action's dialog is returned. */
const choose = async (page: Page, more: string, action: string, dialog: string) => {
  const panel = page.locator('#site-flyout')
  await panel.getByRole('button', { name: more }).click({ timeout: 20_000 })
  const menu = page.locator('dialog[open]')
  await menu.getByRole('button', { name: action, exact: true }).click()
  await expect(page.locator(dialog)).toBeVisible({ timeout: 20_000 })
  return page.locator(dialog)
}

adminTest.describe('folders and boards — district, in the Posts panel', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y a board’s ⋯: Settings renames it, Move takes it to another folder or a new one',
    async ({ page }) => {
      const s = await setUp(page.request)
      try {
        const panel = await openPanel(page, s.board)
        const heading = page.locator('#board-heading')
        await expect(heading).toHaveText(`Clubs ${s.stamp} → Chess ${s.stamp}`)
        // The screen is posts only.
        await expect(
          page.locator('#announcements').getByRole('button', { name: /board|folder/i }),
        ).toHaveCount(0)

        // The ⋯ menu itself.
        await panel.getByRole('button', { name: `Board Chess ${s.stamp}: actions` }).click()
        const menu = page.locator('#board-menu-dialog')
        await expect(menu).toBeVisible()
        for (const action of ['Move to a new folder', 'Settings', 'Delete'])
          await expect(menu.getByRole('button', { name: action, exact: true })).toBeVisible()
        await expect(menu.getByRole('link', { name: 'Add a post' })).toHaveAttribute(
          'href',
          `/admin/new-post?board=${s.board}`,
        )
        await expectNoBlockingViolations(page, '#board-menu-dialog')
        await page.keyboard.press('Escape')
        await expect(menu).toBeHidden()
        await expect(panel).toBeVisible()
        await expect(
          panel.getByRole('button', { name: `Board Chess ${s.stamp}: actions` }),
        ).toBeFocused()

        // Settings: an empty name is refused in words.
        let dialog = await choose(
          page,
          `Board Chess ${s.stamp}: actions`,
          'Settings',
          '#board-settings-dialog',
        )
        const name = dialog.getByLabel('Board name')
        await name.fill('  ')
        await dialog.getByRole('button', { name: 'Save' }).click()
        await expect(dialog.getByRole('alert')).toHaveText('Give the board a name.')
        await expect(name).toHaveAttribute('aria-invalid', 'true')
        await expectNoBlockingViolations(page, '#board-settings-dialog')
        await name.fill(`Checkers ${s.stamp}`)
        await dialog.getByRole('button', { name: 'Save' }).click()
        await expect(heading).toHaveText(`Clubs ${s.stamp} → Checkers ${s.stamp}`, {
          timeout: 20_000,
        })
        await expect(panel.getByRole('link', { name: `Checkers ${s.stamp}` })).toBeVisible({
          timeout: 20_000,
        })

        // Move to the spare folder; its post goes with it.
        dialog = await choose(
          page,
          `Board Checkers ${s.stamp}: actions`,
          'Move to a new folder',
          '#board-move-dialog',
        )
        await expectNoBlockingViolations(page, '#board-move-dialog')
        await dialog.getByRole('radio', { name: `Arts ${s.stamp}`, exact: true }).check()
        await dialog.getByRole('button', { name: 'Move here' }).click()
        await expect(heading).toHaveText(`Arts ${s.stamp} → Checkers ${s.stamp}`, {
          timeout: 20_000,
        })
        await expect(page.locator('#announcements tbody tr')).toHaveCount(1)

        // And to a new folder, named in the dialog; one the site has is refused.
        dialog = await choose(
          page,
          `Board Checkers ${s.stamp}: actions`,
          'Move to a new folder',
          '#board-move-dialog',
        )
        await dialog.getByRole('radio', { name: 'A new folder' }).check()
        await dialog.getByLabel('New folder’s name').fill(`Arts ${s.stamp}`)
        await dialog.getByRole('button', { name: 'Move here' }).click()
        await expect(dialog.getByRole('alert')).toHaveText(
          'This site already has a folder called that. Choose it instead.',
        )
        await dialog.getByLabel('New folder’s name').fill(`Puzzles ${s.stamp}`)
        await dialog.getByRole('button', { name: 'Move here' }).click()
        await expect(heading).toHaveText(`Puzzles ${s.stamp} → Checkers ${s.stamp}`, {
          timeout: 20_000,
        })
        const stored = await page.request.get(`/api/post-boards/${s.board}?depth=0`)
        s.made.push(((await stored.json()) as { folder: number }).folder)
      } finally {
        await s.cleanup()
      }
    },
  )

  adminTest('@a11y a board with posts cannot be deleted; an empty one can', async ({ page }) => {
    const s = await setUp(page.request)
    try {
      await openPanel(page, s.board)
      let dialog = await choose(
        page,
        `Board Chess ${s.stamp}: actions`,
        'Delete',
        '#board-delete-dialog',
      )
      await expect(dialog.getByRole('heading')).toHaveText('This board can’t be deleted', {
        timeout: 20_000,
      })
      await expect(dialog).toContainText('has 1 post. Move or delete it first')
      await expect(dialog.getByRole('button', { name: /^Delete/ })).toHaveCount(0)
      await expectNoBlockingViolations(page, '#board-delete-dialog')
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()

      // No route around it: the API refuses it too, in the same words.
      const refused = await page.request.delete(`/api/post-boards/${s.board}`)
      expect(refused.ok()).toBe(false)
      expect(await refused.text()).toContain('This board has 1 post. Move or delete it first.')

      // Its post gone, the board can go — and the screen goes back to All Posts.
      await page.request.delete(`/api/posts/${s.post}`)
      await openPanel(page, s.board)
      dialog = await choose(
        page,
        `Board Chess ${s.stamp}: actions`,
        'Delete',
        '#board-delete-dialog',
      )
      await expect(dialog.getByRole('heading')).toHaveText('Delete this board?', {
        timeout: 20_000,
      })
      await dialog.getByRole('button', { name: 'Delete the board' }).click()
      await expect(page.locator('#board-heading')).toHaveText('All Posts', { timeout: 20_000 })
      const gone = await page.request.get(`/api/post-boards/${s.board}?depth=0`)
      expect(gone.status()).toBe(404)
    } finally {
      await s.cleanup()
    }
  })

  adminTest(
    '@a11y a folder’s ⋯: Add a board, Settings, Delete — only while it has no boards; Add a folder',
    async ({ page }) => {
      const s = await setUp(page.request)
      try {
        const panel = await openPanel(page, s.board)

        // Add a folder, on the chosen site.
        await panel.getByRole('button', { name: 'Add a folder', exact: true }).click()
        let dialog = page.locator('#folder-add-dialog')
        await expect(dialog).toBeVisible()
        await dialog.getByRole('button', { name: 'Add the folder' }).click()
        await expect(dialog.getByRole('alert')).toHaveText('Choose a site.')
        await dialog.getByLabel('Which site?').selectOption({ label: 'School B' })
        await dialog.getByLabel('Folder name').fill(`Clubs ${s.stamp}`)
        await dialog.getByRole('button', { name: 'Add the folder' }).click()
        await expect(dialog.getByRole('alert')).toHaveText(
          'This site already has a folder called that.',
        )
        await expectNoBlockingViolations(page, '#folder-add-dialog')
        await dialog.getByLabel('Folder name').fill(`Drama ${s.stamp}`)
        await dialog.getByRole('button', { name: 'Add the folder' }).click()
        await expect(dialog).toBeHidden({ timeout: 20_000 })
        const more = panel.getByRole('button', { name: `Folder Drama ${s.stamp}: actions` })
        await expect(more).toBeVisible({ timeout: 20_000 })
        const made = await page.request.get(
          `/api/post-folders?where[name][equals]=${encodeURIComponent(`Drama ${s.stamp}`)}&depth=0`,
        )
        const drama = ((await made.json()) as { docs: { id: number }[] }).docs[0]!.id
        s.made.push(drama)

        // Its ⋯: Settings renames it.
        dialog = await choose(
          page,
          `Folder Drama ${s.stamp}: actions`,
          'Settings',
          '#folder-settings-dialog',
        )
        await dialog.getByLabel('Folder name').fill(`Theatre ${s.stamp}`)
        await dialog.getByRole('button', { name: 'Save' }).click()
        await expect(
          panel.getByRole('button', { name: `Folder Theatre ${s.stamp}: actions` }),
        ).toBeVisible({ timeout: 20_000 })

        // Add a board to it.
        dialog = await choose(
          page,
          `Folder Theatre ${s.stamp}: actions`,
          'Add a board',
          '#board-add-dialog',
        )
        await dialog.getByLabel('Board name').fill(`Spring play ${s.stamp}`)
        await expectNoBlockingViolations(page, '#board-add-dialog')
        await dialog.getByRole('button', { name: 'Add the board' }).click()
        const play = panel.getByRole('link', { name: `Spring play ${s.stamp}` })
        await expect(play).toBeVisible({ timeout: 20_000 })

        // With a board in it, it can't be deleted.
        dialog = await choose(
          page,
          `Folder Theatre ${s.stamp}: actions`,
          'Delete',
          '#folder-delete-dialog',
        )
        await expect(dialog.getByRole('heading')).toHaveText('This folder can’t be deleted')
        await expect(dialog).toContainText('has 1 board')
        await page.keyboard.press('Escape')
        const refused = await page.request.delete(`/api/post-folders/${drama}`)
        expect(refused.ok()).toBe(false)
        expect(await refused.text()).toContain('This folder has 1 board. Move or delete it first.')

        // The board gone (its ⋯ Delete), the empty folder can go.
        dialog = await choose(
          page,
          `Board Spring play ${s.stamp}: actions`,
          'Delete',
          '#board-delete-dialog',
        )
        await dialog.getByRole('button', { name: 'Delete the board' }).click({ timeout: 20_000 })
        await expect(play).toHaveCount(0, { timeout: 20_000 })
        dialog = await choose(
          page,
          `Folder Theatre ${s.stamp}: actions`,
          'Delete',
          '#folder-delete-dialog',
        )
        await expect(dialog.getByRole('heading')).toHaveText('Delete this folder?')
        await dialog.getByRole('button', { name: 'Delete the folder' }).click()
        await expect(
          panel.getByRole('button', { name: `Folder Theatre ${s.stamp}: actions` }),
        ).toHaveCount(0, { timeout: 20_000 })
        expect((await page.request.get(`/api/post-folders/${drama}?depth=0`)).status()).toBe(404)
      } finally {
        await s.cleanup()
      }
    },
  )

  adminTest(
    'the old boards and folders screens send the district to the Posts screen',
    async ({ page }) => {
      const s = await setUp(page.request)
      try {
        await page.goto('/admin/collections/post-boards')
        await expect(page).toHaveURL(/\/admin\/collections\/posts(\?|$)/, { timeout: 20_000 })
        await page.goto('/admin/collections/post-folders')
        await expect(page).toHaveURL(/\/admin\/collections\/posts(\?|$)/, { timeout: 20_000 })
        // A board's own address opens that board.
        await page.goto(`/admin/collections/post-boards/${s.board}`)
        await expect(page).toHaveURL(new RegExp(`/admin/collections/posts\\?board=${s.board}`), {
          timeout: 20_000,
        })
        await expect(page.locator('#board-heading')).toHaveText(
          `Clubs ${s.stamp} → Chess ${s.stamp}`,
        )
        await page.goto(`/admin/collections/post-folders/${s.folder}`)
        await expect(page).toHaveURL(/\/admin\/collections\/posts(\?|$)/, { timeout: 20_000 })
      } finally {
        await s.cleanup()
      }
    },
  )
})

schoolTest.describe('folders and boards — school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest(
    'a school manager’s ⋯ offers only Add a post; folders are the district’s',
    async ({ page }) => {
      const res = await page.request.get('/api/post-boards?where[name][equals]=News&limit=1')
      const [board] = (await res.json()).docs as { id: number }[]
      const panel = await openPanel(page, board!.id)
      await expect(panel.getByRole('button', { name: 'Add a folder' })).toHaveCount(0)
      await expect(panel.getByRole('button', { name: /^Folder .*: actions$/ })).toHaveCount(0)
      await panel.getByRole('button', { name: 'Board News: actions' }).click({ timeout: 20_000 })
      const menu = page.locator('#board-menu-dialog')
      await expect(menu.getByRole('link', { name: 'Add a post' })).toBeVisible()
      await expect(menu.locator('ul button')).toHaveCount(0)
      await expect(
        page.locator('#announcements').getByRole('button', { name: /board|folder/i }),
      ).toHaveCount(0)
    },
  )
})
