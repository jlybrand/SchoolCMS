import AxeBuilder from '@axe-core/playwright'
import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test'

import { tinyPdf } from '../helpers/files'
import { ADMIN_STORAGE_STATE, adminCredentials, adminTest } from './support/admin-session'
import {
  dropPage,
  makePage,
  openPage,
  uniqueTitle,
  type FixturePage,
} from './support/fixture-pages'
import { SCHOOL_HOSTNAME, tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'
import { withFileFolder } from './support/file-folder'

/**
 * THE LINK DIALOG (Jason, 2026-11-19: it "should be much smaller and should offer linking to any
 * page on the website via permalink, a media file…"): Payload's link drawer as a small centered
 * dialog, two plain choices, and one native picker of THIS site's pages and files. A file link
 * on the public page says what the file is and how big.
 *
 * Built, then locked here (CLAUDE.md: admin React). The field wording and the choices' order are
 * unit-tested (`link-fields.test.ts`, `link-targets.test.ts`); the save rule and the fill are
 * integration-tested (`rich-text-images.test.ts`).
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const blocking = async (page: Page) =>
  (
    await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  ).violations
    .filter((v) => ['critical', 'serious'].includes(v.impact ?? ''))
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)

const uploadPdf = async (admin: APIRequestContext, hostname: string, title: string) => {
  const pdf = tinyPdf()
  const res = await admin.post('/api/resources?depth=0', {
    multipart: {
      file: { name: pdf.name, mimeType: pdf.mimetype, buffer: pdf.data },
      _payload: JSON.stringify(
        await withFileFolder(admin, {
          tenant: await tenantIdFor(admin, hostname),
          title,
          remediationStatus: 'attested',
        }),
      ),
    },
  })
  expect(res.ok(), await res.text()).toBe(true)
  return ((await res.json()).doc as { id: number }).id
}

/** Selects the fixture's words and opens the link dialog from the toolbar. */
const openLinkDialog = async (page: Page, fixture: FixturePage) => {
  await openPage(page, fixture.id)
  const editor = page.locator('.ContentEditable__root').first()
  await editor.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.locator('.fixed-toolbar').first().locator('button[data-button-key="link"]').click()
  const dialog = page.getByRole('dialog', { name: 'Edit Link' })
  await expect(dialog).toBeVisible()
  return dialog
}

/** The saved draft's first link's fields — key order is the database's, so compare objects. */
const savedLink = async (fixture: FixturePage): Promise<Record<string, unknown> | null> => {
  const doc = await (await fixture.admin.get(`/api/pages/${fixture.id}?draft=true&depth=0`)).json()
  const find = (node: unknown): Record<string, unknown> | null => {
    if (typeof node !== 'object' || node === null) return null
    const n = node as { type?: unknown; fields?: Record<string, unknown> }
    if (n.type === 'link' && n.fields) return n.fields
    for (const child of Object.values(node)) {
      const found = find(child)
      if (found) return found
    }
    return null
  }
  return find(doc)
}

adminTest.describe('the link dialog', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y is small and centered, offers this site first, and links to a page',
    async ({ page, baseURL }) => {
      const fixture = await makePage(baseURL)
      try {
        const dialog = await openLinkDialog(page, fixture)

        // Small and centered — not a panel across the screen.
        const box = (await dialog.locator('.drawer__content').boundingBox())!
        const viewport = page.viewportSize()!
        expect(box.width).toBeLessThanOrEqual(560)
        expect(Math.abs(box.x + box.width / 2 - viewport.width / 2)).toBeLessThan(4)

        // Two plain choices, this site first and chosen.
        await expect(
          dialog.getByRole('radio', { name: 'A page or file on this site' }),
        ).toBeChecked()
        await expect(
          dialog.getByRole('radio', { name: 'A web address, email or phone' }),
        ).toBeVisible()

        const picker = dialog.getByRole('combobox', { name: 'Page or file' })
        await expect(picker).toBeEnabled()
        await expect(picker.locator(`option[value="pages:${fixture.id}"]`)).toHaveText(
          new RegExp(`Field trip forms \\(/${fixture.slug}\\)`),
        )
        expect(await blocking(page)).toEqual([])

        await picker.selectOption(`pages:${fixture.id}`)
        await dialog.getByRole('button', { name: 'Save changes' }).click()
        await expect(dialog).toBeHidden()
        await expect
          .poll(async () => savedLink(fixture), { timeout: 20_000 })
          .toMatchObject({
            linkType: 'internal',
            doc: { relationTo: 'pages', value: fixture.id },
          })
      } finally {
        await dropPage(fixture)
      }
    },
  )

  /** Found 2026-12-16: an autosave while choosing was refused, and nothing after it was ever saved. */
  adminTest(
    'taking a while to choose loses neither the link nor what is typed after it',
    async ({ page, baseURL }) => {
      adminTest.setTimeout(60_000)
      const fixture = await makePage(baseURL)
      try {
        const dialog = await openLinkDialog(page, fixture)
        const picker = dialog.getByRole('combobox', { name: 'Page or file' })
        await expect(picker).toBeEnabled()
        // Still choosing when the form saves itself.
        const autosave = await page.waitForResponse(
          (r) => r.request().method() === 'PATCH' && r.url().includes('autosave=true'),
          { timeout: 20_000 },
        )
        expect(autosave.status()).toBe(200)

        await picker.selectOption(`pages:${fixture.id}`)
        await dialog.getByRole('button', { name: 'Save changes' }).click()
        await expect(dialog).toBeHidden()
        await expect
          .poll(async () => savedLink(fixture), { timeout: 20_000 })
          .toMatchObject({ doc: { relationTo: 'pages', value: fixture.id } })

        await page.locator('.ContentEditable__root').first().click()
        await page.keyboard.press('ControlOrMeta+End')
        await page.keyboard.type(' Typed after.')
        await expect
          .poll(
            async () =>
              (await fixture.admin.get(`/api/pages/${fixture.id}?draft=true&depth=0`)).text(),
            { timeout: 20_000 },
          )
          .toContain('Typed after.')
      } finally {
        await dropPage(fixture)
      }
    },
  )

  adminTest('links to a file — this site’s files only', async ({ page, baseURL }) => {
    const fixture = await makePage(baseURL)
    const mine = await uploadPdf(fixture.admin, SCHOOL_HOSTNAME, `Supply list ${Date.now()}`)
    const theirs = await uploadPdf(fixture.admin, 'localhost', `District budget ${Date.now()}`)
    try {
      const dialog = await openLinkDialog(page, fixture)
      const picker = dialog.getByRole('combobox', { name: 'Page or file' })
      await expect(picker).toBeEnabled()
      await expect(picker.locator(`option[value="resources:${mine}"]`)).toHaveText(/\(PDF\)$/)
      await expect(picker.locator(`option[value="resources:${theirs}"]`)).toHaveCount(0)

      await picker.selectOption(`resources:${mine}`)
      await dialog.getByRole('button', { name: 'Save changes' }).click()
      await expect(dialog).toBeHidden()
      await expect
        .poll(async () => savedLink(fixture), { timeout: 20_000 })
        .toMatchObject({ linkType: 'internal', doc: { relationTo: 'resources', value: mine } })
    } finally {
      // Before `dropPage`, which closes the request context.
      await fixture.admin.delete(`/api/resources/${mine}`)
      await fixture.admin.delete(`/api/resources/${theirs}`)
      await dropPage(fixture)
    }
  })

  adminTest(
    'saving with nothing chosen says so — and keeps our picker, not Payload’s',
    async ({ page, baseURL }) => {
      const fixture = await makePage(baseURL)
      try {
        const dialog = await openLinkDialog(page, fixture)
        const picker = dialog.getByRole('combobox', { name: 'Page or file' })
        await expect(picker).toBeEnabled()
        await dialog.getByRole('button', { name: 'Save changes' }).click()
        // A failed save replaces the drawer's form state; the picker must survive it (2026-11-19).
        await expect(dialog.getByRole('alert')).toHaveText('This field is required.')
        await expect(dialog.locator('select')).toHaveCount(1)
        await expect(dialog.locator('.rs__control')).toHaveCount(0)
        await expect(picker).toHaveAttribute('aria-invalid', 'true')
      } finally {
        await dropPage(fixture)
      }
    },
  )

  adminTest('links to a web address', async ({ page, baseURL }) => {
    const fixture = await makePage(baseURL)
    try {
      const dialog = await openLinkDialog(page, fixture)
      // Payload draws its own radio over the input; a person clicks the words.
      await dialog.getByText('A web address, email or phone', { exact: true }).click()
      await expect(
        dialog.getByRole('radio', { name: 'A web address, email or phone' }),
      ).toBeChecked()
      await dialog
        .getByRole('textbox', { name: /Web address, email or phone/ })
        .fill('https://example.org/bus-routes')
      await dialog.getByRole('button', { name: 'Save changes' }).click()
      await expect(dialog).toBeHidden()
      await expect
        .poll(async () => savedLink(fixture), { timeout: 20_000 })
        .toMatchObject({ linkType: 'custom', url: 'https://example.org/bus-routes' })
    } finally {
      await dropPage(fixture)
    }
  })
})

test.describe('a link to a file on the public page', () => {
  test.skip(credentials === null, SKIP)

  test('@a11y says what the file is and how big, and goes to it', async ({ page, baseURL }) => {
    const admin = await playwrightRequest.newContext({
      ...(baseURL ? { baseURL } : {}),
      storageState: ADMIN_STORAGE_STATE,
    })
    const file = await uploadPdf(admin, SCHOOL_HOSTNAME, 'Supply list')
    const slug = `file-link-${Date.now()}`
    const made = await admin.post('/api/pages?depth=0', {
      data: {
        tenant: await tenantIdFor(admin, SCHOOL_HOSTNAME),
        title: uniqueTitle('Supplies'),
        slug,
        visibility: 'public',
        _status: 'published',
        layout: [
          {
            blockType: 'richText',
            content: {
              root: {
                type: 'root',
                version: 1,
                children: [
                  {
                    type: 'paragraph',
                    version: 1,
                    children: [
                      {
                        type: 'link',
                        version: 3,
                        fields: {
                          linkType: 'internal',
                          doc: { relationTo: 'resources', value: file },
                          newTab: false,
                        },
                        children: [{ type: 'text', version: 1, text: 'The supply list' }],
                      },
                    ],
                  },
                ],
              },
            },
          },
        ],
      },
    })
    expect(made.ok(), await made.text()).toBe(true)
    const id = ((await made.json()) as { doc: { id: number } }).doc.id
    try {
      const link = page.getByRole('link', { name: /^The supply list \(PDF, \d+ KB\)$/ })
      await expect(async () => {
        await page.goto(siteUrl(baseURL, SCHOOL_HOSTNAME, `/${slug}`))
        await expect(link).toBeVisible({ timeout: 1_000 })
      }).toPass({ timeout: 15_000 })
      await expect(link).toHaveAttribute('href', /\/api\/resources\/file\//)
      expect(await blocking(page)).toEqual([])
    } finally {
      await admin.delete(`/api/pages/${id}`)
      await admin.delete(`/api/resources/${file}`)
      await admin.dispose()
    }
  })
})
