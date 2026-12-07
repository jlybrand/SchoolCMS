import { expect, type APIRequestContext, type Page } from '@playwright/test'

import { tinyPdf } from '../helpers/files'

import { adminCredentials, adminTest } from './support/admin-session'
import { expectNoBlockingViolations } from './support/fixture-pages'
import { schoolTest, tenantIdFor } from './support/school-session'

/**
 * File folders are managed in the Files panel's Folders level, from each one's ⋯ (Jason,
 * 2026-12-07): Add a folder (inside it) · Settings (its name, and where it sits) · Delete — and
 * "Add a folder" above them. Delete is never possible while a folder holds files or folders.
 *
 * The lock-in CLAUDE.md's exception table requires for custom admin React. The checks are
 * `tests/unit/admin/file-library.test.ts`; the delete refusal and the paths that follow a rename
 * are `tests/integration/file-folder-delete.test.ts`.
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const idOf = async (res: Awaited<ReturnType<APIRequestContext['post']>>) => {
  expect(res.ok(), await res.text()).toBe(true)
  return ((await res.json()) as { doc: { id: number } }).doc.id
}

type Folder = { id: number; parent: number | null; name: string; label: string; tenant: number }
const stored = async (api: APIRequestContext, id: number): Promise<Folder | null> => {
  const res = await api.get(`/api/resource-folders/${id}?depth=0`)
  return res.ok() ? ((await res.json()) as Folder) : null
}

const find = async (api: APIRequestContext, name: string): Promise<Folder | null> => {
  const res = await api.get(
    `/api/resource-folders?depth=0&where[name][equals]=${encodeURIComponent(name)}`,
  )
  return ((await res.json()) as { docs: Folder[] }).docs[0] ?? null
}

/** On one site: "Forms" holding a file, and an empty "Spare". */
const setUp = async (api: APIRequestContext, hostname: string) => {
  const tenant = await tenantIdFor(api, hostname)
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
  const forms = await idOf(
    await api.post('/api/resource-folders?depth=0', { data: { tenant, name: `Forms ${stamp}` } }),
  )
  const spare = await idOf(
    await api.post('/api/resource-folders?depth=0', { data: { tenant, name: `Spare ${stamp}` } }),
  )
  const file = await idOf(
    await api.post('/api/resources?depth=0', {
      multipart: {
        file: { name: `form-${stamp}.pdf`, mimeType: 'application/pdf', buffer: tinyPdf().data },
        _payload: JSON.stringify({
          tenant,
          folder: forms,
          title: `Enrollment form ${stamp}`,
          remediationStatus: 'attested',
        }),
      },
    }),
  )
  const made: number[] = []
  const cleanup = async () => {
    await api.delete(`/api/resources/${file}`)
    // Innermost first: a folder holding folders is refused.
    for (const id of [...made].reverse()) await api.delete(`/api/resource-folders/${id}`)
    await api.delete(`/api/resource-folders/${spare}`)
    await api.delete(`/api/resource-folders/${forms}`)
  }
  return { tenant, stamp, forms, spare, file, made, cleanup }
}

/** A folder's files on the screen, and the panel open on its folders. */
const openFolders = async (page: Page, folder: number) => {
  await page.goto(`/admin/file-library?folder=${folder}`)
  await expect(page.locator('#library-count')).toBeVisible({ timeout: 20_000 })
  await page.locator('#library-change-site').click()
  const panel = page.locator('#site-flyout')
  await expect(panel.getByRole('heading', { level: 2, name: 'Folders' })).toBeFocused()
  return panel
}

/** Open a ⋯ and choose one of its actions; the action's dialog is returned. */
const choose = async (page: Page, folder: string, action: string, dialog: string) => {
  await page
    .locator('#site-flyout')
    .getByRole('button', { name: `Folder ${folder}: actions` })
    .click({ timeout: 20_000 })
  await page.locator('dialog[open]').getByRole('button', { name: action, exact: true }).click()
  await expect(page.locator(dialog)).toBeVisible({ timeout: 20_000 })
  return page.locator(dialog)
}

adminTest.describe('file folders — district, in the Files panel', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y a folder’s ⋯: Add a folder inside, Settings renames and moves, Delete refused until empty',
    async ({ page }) => {
      const s = await setUp(page.request, 'b.localhost')
      const forms = `Forms ${s.stamp}`
      const spare = `Spare ${s.stamp}`
      const inner = `Inner ${s.stamp}`
      const paperwork = `Paperwork ${s.stamp}`
      try {
        const panel = await openFolders(page, s.forms)
        const schoolB = panel.getByRole('region', { name: 'School B', exact: true })

        // The ⋯ menu itself: no "Upload a file here" (Jason, 2026-12-07).
        await panel.getByRole('button', { name: `Folder ${forms}: actions` }).click()
        const menu = page.locator('#file-folder-menu-dialog')
        await expect(menu).toBeVisible()
        await expect(menu.getByRole('button')).toHaveText([
          'Add a folder',
          'Settings',
          'Delete',
          'Cancel',
        ])
        await expectNoBlockingViolations(page, '#file-folder-menu-dialog')
        await menu.getByRole('button', { name: 'Cancel' }).click()
        await expect(panel.getByRole('button', { name: `Folder ${forms}: actions` })).toBeFocused()

        // Add a folder inside it.
        let dialog = await choose(page, forms, 'Add a folder', '#file-folder-inside-dialog')
        await dialog.getByRole('button', { name: 'Add the folder' }).click()
        await expect(dialog.getByRole('alert')).toHaveText('Give the folder a name.')
        await expectNoBlockingViolations(page, '#file-folder-inside-dialog')
        await dialog.getByLabel('Folder name').fill(inner)
        await dialog.getByRole('button', { name: 'Add the folder' }).click()
        await expect(dialog).toBeHidden({ timeout: 20_000 })
        await expect(schoolB.getByRole('link', { name: inner, exact: true })).toBeVisible({
          timeout: 20_000,
        })
        const made = await find(page.request, inner)
        expect(made?.parent).toBe(s.forms)
        s.made.push(made!.id)

        // Settings: a new name — the screen's heading follows, and so does the inner folder's path.
        dialog = await choose(page, forms, 'Settings', '#file-folder-settings-dialog')
        await expectNoBlockingViolations(page, '#file-folder-settings-dialog')
        await dialog.getByLabel('Folder name').fill(paperwork)
        await dialog.getByRole('button', { name: 'Save' }).click()
        await expect(dialog).toBeHidden({ timeout: 20_000 })
        await expect(
          page.locator('#file-library').getByRole('heading', { level: 2, name: paperwork }),
        ).toBeVisible({ timeout: 20_000 })
        await expect
          .poll(async () => (await stored(page.request, made!.id))?.label)
          .toBe(`${paperwork} › ${inner}`)

        // Settings: where it sits — Spare goes inside Paperwork; never inside itself.
        dialog = await choose(page, spare, 'Settings', '#file-folder-settings-dialog')
        const where = dialog.getByLabel('Where it sits')
        await expect(where.locator('option', { hasText: `Inside ${spare}` })).toHaveCount(0)
        await where.selectOption({ label: `Inside ${paperwork}` })
        await dialog.getByRole('button', { name: 'Save' }).click()
        await expect(dialog).toBeHidden({ timeout: 20_000 })
        await expect.poll(async () => (await stored(page.request, s.spare))?.parent).toBe(s.forms)

        // Delete: refused while it holds a file and two folders — says so, offers only Close.
        dialog = await choose(page, paperwork, 'Delete', '#file-folder-delete-dialog')
        await expect(dialog).toContainText('has 1 file and 2 folders in it', { timeout: 20_000 })
        await expect(dialog.getByRole('button')).toHaveText(['Close'])
        await expectNoBlockingViolations(page, '#file-folder-delete-dialog')
        await dialog.getByRole('button', { name: 'Close' }).click()
        await expect(
          panel.getByRole('button', { name: `Folder ${paperwork}: actions` }),
        ).toBeFocused()

        // An empty one goes.
        dialog = await choose(page, inner, 'Delete', '#file-folder-delete-dialog')
        await dialog.getByRole('button', { name: 'Delete the folder' }).click()
        await expect(dialog).toBeHidden({ timeout: 20_000 })
        await expect.poll(async () => stored(page.request, made!.id)).toBeNull()
        s.made.pop()
        await expect(schoolB.getByRole('link', { name: inner, exact: true })).toHaveCount(0)
      } finally {
        await s.cleanup()
      }
    },
  )

  adminTest(
    '@a11y every site has its own Add a folder — a site with none too — for a folder at its top',
    async ({ page }) => {
      // A new site with no folders yet, as Alston Middle School was (Jason, 2026-12-07).
      const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
      const siteName = `Alston Middle ${stamp}`
      const site = await idOf(
        await page.request.post('/api/tenants?depth=0', {
          data: {
            name: siteName,
            slug: `ams-${stamp}`,
            hostname: `ams-${stamp}.localhost`,
            type: 'school',
            status: 'active',
          },
        }),
      )
      let folder: number | null = null
      try {
        await page.goto('/admin/file-library')
        await expect(page.locator('#library-count')).toBeVisible({ timeout: 20_000 })
        await page.locator('#library-change-site').click()
        const panel = page.locator('#site-flyout')
        const region = panel.getByRole('region', { name: siteName, exact: true })
        await expect(region).toContainText('No folders yet.', { timeout: 20_000 })
        // The site's own ⋯ (Jason, 2026-12-07): Add a folder, at its top — no site to choose.
        await region.getByRole('button', { name: `Site ${siteName}: actions` }).click()
        const menu = page.locator('#file-site-menu-dialog')
        await expect(menu.getByRole('button')).toHaveText(['Add a folder', 'Cancel'])
        await expectNoBlockingViolations(page, '#file-site-menu-dialog')
        await menu.getByRole('button', { name: 'Add a folder' }).click()
        const dialog = page.locator('#file-folder-add-dialog')
        await expect(
          dialog.getByRole('heading', { name: `Add a folder to ${siteName}` }),
        ).toBeVisible()
        await expect(dialog.getByLabel('Which site?')).toHaveCount(0)
        await expectNoBlockingViolations(page, '#file-folder-add-dialog')
        await dialog.getByRole('button', { name: 'Add the folder' }).click()
        await expect(dialog.getByRole('alert')).toHaveText('Give the folder a name.')
        await dialog.getByLabel('Folder name').fill(`AMS ${stamp}`)
        await dialog.getByRole('button', { name: 'Add the folder' }).click()
        await expect(dialog).toBeHidden({ timeout: 20_000 })
        await expect(region.getByRole('link', { name: `AMS ${stamp}`, exact: true })).toBeVisible({
          timeout: 20_000,
        })
        await expect(
          region.getByRole('button', { name: `Site ${siteName}: actions` }),
        ).toBeFocused()
        const made = await find(page.request, `AMS ${stamp}`)
        folder = made!.id
        // At the top of that site.
        expect(made).toMatchObject({ parent: null, tenant: site })
      } finally {
        if (folder !== null) await page.request.delete(`/api/resource-folders/${folder}`)
        await page.request.delete(`/api/tenants/${site}`)
      }
    },
  )
})

schoolTest.describe('file folders — a school manager, in the Files panel', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest(
    '@a11y their own school’s folders, with the same ⋯; Add a folder asks no site',
    async ({ page }) => {
      // Made as the school manager: their own school's (School A).
      const s = await setUp(page.request, 'a.localhost')
      const name = `Clubs ${s.stamp}`
      try {
        const panel = await openFolders(page, s.forms)
        await expect(panel.getByRole('region', { name: 'School B', exact: true })).toHaveCount(0)
        await panel.getByRole('button', { name: 'Site School A: actions' }).click()
        await page
          .locator('#file-site-menu-dialog')
          .getByRole('button', { name: 'Add a folder' })
          .click()
        const dialog = page.locator('#file-folder-add-dialog')
        await expect(dialog.getByLabel('Which site?')).toHaveCount(0)
        await expectNoBlockingViolations(page, '#file-folder-add-dialog')
        await dialog.getByLabel('Folder name').fill(name)
        await dialog.getByRole('button', { name: 'Add the folder' }).click()
        await expect(dialog).toBeHidden({ timeout: 20_000 })
        const schoolA = panel.getByRole('region', { name: 'School A', exact: true })
        await expect(schoolA.getByRole('link', { name, exact: true })).toBeVisible({
          timeout: 20_000,
        })
        const made = await find(page.request, name)
        s.made.push(made!.id)

        const remove = await choose(page, name, 'Delete', '#file-folder-delete-dialog')
        await remove.getByRole('button', { name: 'Delete the folder' }).click()
        await expect(remove).toBeHidden({ timeout: 20_000 })
        await expect.poll(async () => stored(page.request, made!.id)).toBeNull()
        s.made.pop()
      } finally {
        await s.cleanup()
      }
    },
  )
})
