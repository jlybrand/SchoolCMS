import { expect, type Page } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import {
  dropPage,
  expectNoBlockingViolations,
  makePage,
  openPage,
  type FixturePage,
} from './support/fixture-pages'
import { schoolTest, tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * The Table section (Jason, 2026-12-17): edited as a grid; on the site, a real table with headings a screen
 * reader can follow. The rules are `tests/unit/lib/table.test.ts`.
 */
const credentials = adminCredentials()
const SKIP = 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env'

type Saved = {
  layout: { blockType: string; table?: { cells: { text: string; href: string }[][] } }[]
}
const saved = async (fixture: FixturePage): Promise<Saved> =>
  (await (await fixture.admin.get(`/api/pages/${fixture.id}?draft=true&depth=0`)).json()) as Saved

const addTable = async (page: Page) => {
  await page.locator('#field-layout').getByRole('button', { name: 'Add Section' }).last().click()
  await page.locator('.drawer--is-open').getByRole('button', { name: 'Table', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Row 1, column 1 (heading)' })).toBeVisible({
    timeout: 20_000,
  })
}

adminTest.describe('the district', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y fills a table in a grid; it never drops words to shrink',
    async ({ page, baseURL }) => {
      adminTest.setTimeout(90_000)
      const fixture = await makePage(baseURL)
      try {
        await openPage(page, fixture.id)
        await addTable(page)
        await page.getByRole('spinbutton', { name: 'Rows' }).fill('4')
        await expect(
          page.getByRole('textbox', { name: 'Row 4, column 3', exact: true }),
        ).toBeVisible()
        for (const [name, text] of [
          ['Row 1, column 1 (heading)', 'Period'],
          ['Row 1, column 2 (heading)', 'Starts'],
          ['Row 2, column 1', 'First'],
          ['Row 2, column 2', '7:45'],
          ['Row 4, column 1', 'Lunch'],
        ] as const)
          await page.getByRole('textbox', { name, exact: true }).fill(text)
        await page.getByLabel('Show links').check()
        await page.getByRole('textbox', { name: 'Link for row 4, column 1' }).fill('/lunch')
        await expectNoBlockingViolations(page, '#field-layout')

        // Shrinking over words is refused, in words; nothing is lost.
        await page.getByRole('spinbutton', { name: 'Rows' }).fill('2')
        await expect(page.getByRole('alert').filter({ hasText: 'Rows 3–4' })).toBeVisible()
        await expect(
          page.getByRole('textbox', { name: 'Row 4, column 1', exact: true }),
        ).toHaveValue('Lunch')

        await expect
          .poll(async () => (await saved(fixture)).layout[1]?.table?.cells[3]?.[0], {
            timeout: 20_000,
          })
          .toEqual({ text: 'Lunch', href: '/lunch' })

        // As HTML (Jason, 2026-12-17): the table as code; a table pasted in, its formatting named and taken out.
        await page.getByRole('button', { name: 'HTML', exact: true }).click()
        // Named by its title, which changes once it has checked the code: found as the open one.
        const dialog = page.locator('dialog[open]')
        await expect(page.getByRole('dialog', { name: 'HTML code' })).toBeVisible()
        await expect(dialog).toBeVisible()
        await expect(dialog).toContainText('<th scope="col">Period</th>')
        await expect(dialog).toContainText('<a href="/lunch">Lunch</a>')
        await expectNoBlockingViolations(page, 'dialog[open]')
        await dialog.locator('.monaco-editor').click()
        await page.keyboard.press('ControlOrMeta+A')
        await page.keyboard.press('Delete')
        await page.keyboard.insertText(
          '<table><tr><th>Grade</th><th>Pencils</th></tr><tr><th>K</th><td><b>24</b></td></tr></table>',
        )
        await dialog.getByRole('button', { name: 'Update the table' }).click()
        await expect(
          dialog.getByRole('heading', { name: 'Before the table changes' }),
        ).toBeVisible()
        await expect(dialog).toContainText('We removed formatting')
        await dialog.getByRole('button', { name: 'Update with the rest' }).click()
        await expect(dialog).toBeHidden()
        await expect(
          page.getByRole('textbox', { name: 'Row 2, column 2', exact: true }),
        ).toHaveValue('24')
        await expect
          .poll(
            async () => {
              const table = (await saved(fixture)).layout[1] as {
                headerColumn?: boolean
                table?: { cells: { text: string }[][] }
              }
              return [table.headerColumn, table.table?.cells.map((row) => row.map((c) => c.text))]
            },
            { timeout: 20_000 },
          )
          .toEqual([
            true,
            [
              ['Grade', 'Pencils'],
              ['K', '24'],
            ],
          ])
      } finally {
        await dropPage(fixture)
      }
    },
  )

  adminTest(
    '@a11y on the site: a real table, headings for screen readers, and it fits a phone',
    async ({ page, baseURL }) => {
      const admin = page.request
      const slug = `table-${Date.now()}`
      const cell = (text: string, href = '') => ({ text, href })
      const made = await admin.post('/api/pages?depth=0', {
        data: {
          tenant: await tenantIdFor(admin, 'a.localhost'),
          title: 'Bells',
          slug,
          visibility: 'public',
          _status: 'published',
          layout: [
            {
              blockType: 'table',
              heading: 'Bell schedule',
              caption: 'Monday to Friday',
              headerRow: true,
              headerColumn: true,
              style: 'striped',
              width: 'contained',
              table: {
                cells: [
                  [
                    cell('Period'),
                    cell('Starts'),
                    cell('Ends'),
                    cell('Room'),
                    cell('Teacher'),
                    cell('Notes'),
                    cell('Days'),
                    cell('Bus'),
                  ],
                  [
                    cell('First'),
                    cell('7:45'),
                    cell('8:40'),
                    cell('101'),
                    cell('Ms. Lee'),
                    cell('Bring a notebook'),
                    cell('Mon–Fri'),
                    cell('12'),
                  ],
                  [
                    cell('Lunch', '/lunch'),
                    cell('11:30'),
                    cell('12:00'),
                    cell('Cafe'),
                    cell(''),
                    cell(''),
                    cell('Mon–Fri'),
                    cell(''),
                  ],
                ],
              },
            },
          ],
        },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const { id } = ((await made.json()) as { doc: { id: number } }).doc
      try {
        await page.goto(siteUrl(baseURL, 'a.localhost', `/${slug}`))
        const table = page.getByRole('table', { name: 'Monday to Friday' })
        await expect(table).toBeVisible({ timeout: 20_000 })
        await expect(table.getByRole('columnheader', { name: 'Starts' })).toBeVisible()
        await expect(table.getByRole('rowheader', { name: 'First' })).toBeVisible()
        await expect(table.getByRole('link', { name: 'Lunch' })).toHaveAttribute('href', '/lunch')
        await expectNoBlockingViolations(page, 'main')
        // Contained: wider than the text column it sits in.
        const [tableWidth, columnWidth] = await page
          .locator('section:has(table)')
          .first()
          .evaluate((el) => [
            el.getBoundingClientRect().width,
            el.parentElement!.getBoundingClientRect().width,
          ])
        expect(tableWidth).toBeGreaterThan(columnWidth! + 100)

        // A phone: the table scrolls in its own box, which a keyboard can reach; the page does not.
        await page.setViewportSize({ width: 375, height: 800 })
        await page.reload()
        const box = page.getByRole('region', { name: 'Monday to Friday' })
        await expect(box).toBeVisible({ timeout: 20_000 })
        expect(await box.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(0)
        await box.focus()
        await expect(box).toBeFocused()
        await expectNoBlockingViolations(page, 'main')
      } finally {
        await admin.delete(`/api/pages/${id}?overrideLock=true`)
      }
    },
  )
})

adminTest.describe('the width choice on a full-width page (Jason, 2026-12-17)', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    'Standard follows the text (80%), Contained 90%, Full width the page — in that order on any screen',
    async ({ page, baseURL }) => {
      const admin = page.request
      const slug = `table-widths-${Date.now()}`
      const table = (width: string) => ({
        blockType: 'table',
        heading: `Width ${width}`,
        width,
        table: {
          cells: [
            [
              { text: 'Period', href: '' },
              { text: 'Starts', href: '' },
            ],
          ],
        },
      })
      const made = await admin.post('/api/pages?depth=0', {
        data: {
          tenant: await tenantIdFor(admin, 'a.localhost'),
          title: 'Widths',
          slug,
          visibility: 'public',
          pageWidth: 'full',
          _status: 'published',
          layout: ['standard', 'contained', 'full'].map(table),
        },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const { id } = ((await made.json()) as { doc: { id: number } }).doc
      try {
        // A wide screen, where a fixed Contained width fell below the text's.
        await page.setViewportSize({ width: 1920, height: 900 })
        await page.goto(siteUrl(baseURL, 'a.localhost', `/${slug}`))
        const width = async (name: string) =>
          page
            .getByRole('heading', { name })
            .evaluate((h) => h.closest('section')!.getBoundingClientRect())
        await expect(page.getByRole('heading', { name: 'Width full' })).toBeVisible({
          timeout: 20_000,
        })
        const body = await page
          .locator('[data-page-sections]')
          .evaluate((el) => el.getBoundingClientRect())
        const [standard, contained, full] = [
          await width('Width standard'),
          await width('Width contained'),
          await width('Width full'),
        ]
        expect(standard.width / body.width).toBeCloseTo(0.8, 2)
        expect(contained.width / body.width).toBeCloseTo(0.9, 2)
        expect(full.width / body.width).toBeCloseTo(1, 2)
        // All three start where the text does.
        for (const box of [standard, contained, full])
          expect(Math.abs(box.left - body.left)).toBeLessThan(2)
      } finally {
        await admin.delete(`/api/pages/${id}?overrideLock=true`)
      }
    },
  )
})

schoolTest.describe('a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('adds a table to their own page (Jason, 2026-12-17)', async ({ page, baseURL }) => {
    const fixture = await makePage(baseURL)
    try {
      await openPage(page, fixture.id)
      await addTable(page)
      await page
        .getByRole('textbox', { name: 'Row 1, column 1 (heading)', exact: true })
        .fill('Item')
      await page.getByRole('textbox', { name: 'Row 2, column 1', exact: true }).fill('Pencils')
      await expect
        .poll(async () => (await saved(fixture)).layout.map(({ blockType }) => blockType), {
          timeout: 20_000,
        })
        .toEqual(['richText', 'table'])
    } finally {
      await dropPage(fixture)
    }
  })
})
