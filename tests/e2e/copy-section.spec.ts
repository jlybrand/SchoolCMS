import { expect, type Page } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import {
  dropPage,
  expectNoBlockingViolations,
  makePage,
  openPage,
  type FixturePage,
} from './support/fixture-pages'
import { schoolTest } from './support/school-session'

/**
 * Copy a section, paste it elsewhere (Jason, 2026-12-16: "such as inside a column"). The rules are unit-tested
 * (`tests/unit/admin/copied-section.test.ts`); this drives the real form, and reads what was SAVED.
 */
const credentials = adminCredentials()

type Section = {
  id: string
  blockType: string
  columns?: { content?: Section[] }[]
  items?: { id: string; question?: string }[]
}

const saved = async (fixture: FixturePage): Promise<Section[]> =>
  (
    (await (await fixture.admin.get(`/api/pages/${fixture.id}?draft=true&depth=0`)).json()) as {
      layout: Section[]
    }
  ).layout

const addSection = async (page: Page, within: string, name: string) => {
  await page.locator(within).getByRole('button', { name: 'Add Section' }).last().click()
  await page.locator('.drawer--is-open').getByRole('button', { name, exact: true }).first().click()
}

const copy = async (page: Page, row: string) => {
  await page.locator(`#${row} .array-actions__button`).first().click()
  await page.locator('button:visible', { hasText: /^\s*Copy\s*$/ }).click()
}

adminTest.describe('copy a section', () => {
  adminTest.skip(credentials === null, 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env')

  adminTest(
    '@a11y into a column and onto the page: a new one each time, the original untouched',
    async ({ page, baseURL }) => {
      adminTest.setTimeout(120_000)
      const fixture = await makePage(baseURL)
      try {
        await openPage(page, fixture.id)
        const [original] = await saved(fixture)
        const paste = page.locator('[data-paste-section]')
        await expect(paste).toHaveCount(0)

        await addSection(page, '#field-layout', 'Columns')
        await page.getByRole('button', { name: 'Add Column' }).click()
        const column = '#field-layout__1__columns__0__content'
        await expect(page.locator(column)).toBeVisible({ timeout: 20_000 })

        // Copied: the page and the column both offer it.
        await copy(page, 'layout-row-0')
        await expect(paste).toHaveCount(2)
        await expect(paste.first()).toHaveText('Paste section: Text')
        await expectNoBlockingViolations(page, '#field-layout')
        await page.locator(column).locator('[data-paste-section]').click()
        await expect
          .poll(async () => (await saved(fixture))[1]?.columns?.[0]?.content?.length, {
            timeout: 20_000,
          })
          .toBe(1)
        const after = await saved(fixture)
        expect(after[0]).toEqual(original)
        const { id, ...pasted } = after[1]!.columns![0]!.content![0]!
        const { id: was, ...first } = original!
        expect(pasted).toEqual(first)
        expect(id).not.toBe(was)
        // It is drawn as any section is: its editor is there to type in.
        await expect(page.locator(column).locator('[contenteditable="true"]')).toBeVisible({
          timeout: 20_000,
        })

        // Again, on the page: at the end, nothing replaced.
        await page.locator('#field-layout > [data-paste-section]').click()
        await expect
          .poll(async () => (await saved(fixture)).map(({ blockType }) => blockType), {
            timeout: 20_000,
          })
          .toEqual(['richText', 'columns', 'richText'])

        // Columns cannot go in a column: said in words, and nothing changes.
        await copy(page, 'layout-row-1')
        await expect(paste.first()).toHaveText('Paste section: Columns')
        await page.locator(column).locator('[data-paste-section]').click()
        await expect(page.getByText(/can’t go inside a column/)).toBeVisible()
        // On the page they can, with what is in them, every id new.
        await page.locator('#field-layout > [data-paste-section]').click()
        await expect.poll(async () => (await saved(fixture)).length, { timeout: 20_000 }).toBe(4)
        const all = await saved(fixture)
        expect(all[3]!.columns![0]!.content![0]!.blockType).toBe('richText')
        expect(all[3]!.columns![0]!.content![0]!.id).not.toBe(id)

        // Still there after a reload, and the copy too: it can go on another page of this site.
        await page.reload()
        await expect(page.locator('#layout-row-3')).toBeVisible({ timeout: 20_000 })
        await expect(page.locator('#field-layout > [data-paste-section]')).toBeVisible()
      } finally {
        await dropPage(fixture)
      }
    },
  )

  adminTest('Meetings go in a column (Jason, 2026-12-16)', async ({ page, baseURL }) => {
    adminTest.setTimeout(90_000)
    const fixture = await makePage(baseURL)
    try {
      await openPage(page, fixture.id)
      await addSection(page, '#field-layout', 'Meetings')
      await expect(page.locator('#layout-row-1')).toBeVisible({ timeout: 20_000 })
      await addSection(page, '#field-layout', 'Columns')
      await page.getByRole('button', { name: 'Add Column' }).click()
      const column = page.locator('#field-layout__2__columns__0__content')
      await expect(column).toBeVisible({ timeout: 20_000 })
      await copy(page, 'layout-row-1')
      await column.locator('[data-paste-section]').click()
      await expect
        .poll(
          async () =>
            (await saved(fixture))[2]?.columns?.[0]?.content?.map(({ blockType }) => blockType),
          { timeout: 20_000 },
        )
        .toEqual(['meetings'])

      // Payload's own paste, over a section, still refuses the page's: it says what to use.
      await page.locator('#layout-2-columns-0-content-row-0 .array-actions__button').first().click()
      await page.locator('button:visible', { hasText: 'Replace with copy' }).click()
      await expect(page.getByText(/use “Paste section”/)).toBeVisible()
    } finally {
      await dropPage(fixture)
    }
  })

  adminTest(
    'from another site: refused in words, before anything is added',
    async ({ page, baseURL }) => {
      const fixture = await makePage(baseURL)
      try {
        await openPage(page, fixture.id)
        await copy(page, 'layout-row-0')
        await expect(page.locator('[data-paste-section]')).toHaveCount(1)
        await page.evaluate(() => {
          const at = '_payloadClipboard'
          const copied = JSON.parse(localStorage.getItem(at)!) as object
          localStorage.setItem(at, JSON.stringify({ ...copied, site: '999999' }))
        })
        await page.reload()
        await page.locator('[data-paste-section]').click({ timeout: 20_000 })
        await expect(page.getByText(/copied from another site/)).toBeVisible()
        await expect(page.locator('#layout-row-1')).toHaveCount(0)
      } finally {
        await dropPage(fixture)
      }
    },
  )
})

schoolTest.describe('a school manager copies a section', () => {
  schoolTest.skip(credentials === null, 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env')

  schoolTest(
    'a simple one pastes; one only the district may add is refused, and the page still saves',
    async ({ page, baseURL }) => {
      schoolTest.setTimeout(90_000)
      const fixture = await makePage(baseURL)
      try {
        await openPage(page, fixture.id)
        await copy(page, 'layout-row-0')
        const paste = page.locator('[data-paste-section]')
        await paste.click()
        await expect.poll(async () => (await saved(fixture)).length, { timeout: 20_000 }).toBe(2)

        // A copy of the district's own kind, as from a page that has one.
        await page.evaluate(() => {
          const at = '_payloadClipboard'
          const copied = JSON.parse(localStorage.getItem(at)!) as {
            path: string
            rowIndex: number
            data: Record<string, { value?: unknown }>
          }
          copied.data[`${copied.path}.${copied.rowIndex}.blockType`]!.value = 'calendar'
          localStorage.setItem(at, JSON.stringify(copied))
        })
        await page.reload()
        await expect(paste).toHaveText('Paste section: Calendar', { timeout: 20_000 })
        await paste.click()
        await expect(page.getByText(/Only the district can add “Calendar”/)).toBeVisible()
        await expect(page.locator('#layout-row-2')).toHaveCount(0)
      } finally {
        await dropPage(fixture)
      }
    },
  )
})
