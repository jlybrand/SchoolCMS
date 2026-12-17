import { expect } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import {
  dropPage,
  expectNoBlockingViolations,
  makePage,
  openPage,
  wordsSection,
} from './support/fixture-pages'
import { schoolTest, tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * A box around words (Jason, 2026-12-17): backgrounds and borders in the site's colors, on a Text section and on a
 * column. The rules are `tests/unit/lib/box-look.test.ts`; what reads on each, the token tests and the Storybook
 * axe gate.
 */
const credentials = adminCredentials()
const SKIP = 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env'

adminTest.describe('boxes', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y every background and border on the site reads, a phone included',
    async ({ page, baseURL }) => {
      const admin = page.request
      const slug = `boxes-${Date.now()}`
      const backgrounds = ['gray', 'primaryLight', 'primary', 'secondaryLight', 'secondary']
      const borders = ['gray', 'primary', 'secondary', 'primaryBar', 'secondaryBar']
      const text = (n: number, box: Record<string, string>) => ({
        ...wordsSection(`Box ${n}: open house on Thursday.`),
        ...box,
      })
      const made = await admin.post('/api/pages?depth=0', {
        data: {
          tenant: await tenantIdFor(admin, 'a.localhost'),
          title: 'Boxes',
          slug,
          visibility: 'public',
          _status: 'published',
          layout: [
            ...backgrounds.map((background, i) => text(i, { background })),
            ...borders.map((border, i) => text(i + 10, { border })),
            {
              blockType: 'twoColumns',
              columns: [
                {
                  content: [wordsSection('In a gray column.')],
                  background: 'gray',
                  border: 'primaryBar',
                },
                { content: [wordsSection('A plain column.')] },
              ],
            },
          ],
        },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const { id } = ((await made.json()) as { doc: { id: number } }).doc
      try {
        await page.goto(siteUrl(baseURL, 'a.localhost', `/${slug}`))
        await expect(page.getByText('Box 0: open house on Thursday.')).toBeVisible({
          timeout: 20_000,
        })
        await expect(page.locator('[data-background]')).toHaveCount(backgrounds.length + 1)
        await expect(page.locator('[data-border]')).toHaveCount(borders.length + 1)
        await expectNoBlockingViolations(page, 'main')
        await page.setViewportSize({ width: 375, height: 800 })
        await page.reload()
        await expect(page.getByText('Box 0: open house on Thursday.')).toBeVisible({
          timeout: 20_000,
        })
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        ).toBeLessThanOrEqual(0)
        await expectNoBlockingViolations(page, 'main')
        // A full color is not offered in a column, and the server refuses one sent anyway.
        const full = await admin.patch(`/api/pages/${id}?depth=0`, {
          data: {
            layout: [
              {
                blockType: 'twoColumns',
                columns: [
                  { content: [wordsSection('A')], background: 'primary' },
                  { content: [wordsSection('B')] },
                ],
              },
            ],
          },
        })
        expect(full.ok()).toBe(false)
      } finally {
        await admin.delete(`/api/pages/${id}?overrideLock=true`)
      }
    },
  )

  adminTest('@a11y the district chooses a box under a Text section', async ({ page, baseURL }) => {
    const fixture = await makePage(baseURL)
    try {
      await openPage(page, fixture.id)
      const row = page.locator('#layout-row-0')
      // Payload names every fold's toggle "Toggle block"; a person clicks the fold's name.
      await row
        .locator('.collapsible', { has: page.getByText('Box', { exact: true }) })
        .last()
        .locator('.collapsible__toggle')
        .first()
        .click()
      await expect(row.getByText('Background', { exact: true })).toBeVisible()
      await expectNoBlockingViolations(page, '#layout-row-0')
      await row.getByText('Secondary color', { exact: true }).click()
      await row.getByText('Primary color bar at the start', { exact: true }).click()
      await expect
        .poll(
          async () => {
            const doc = (await (
              await fixture.admin.get(`/api/pages/${fixture.id}?draft=true&depth=0`)
            ).json()) as { layout: { background?: string; border?: string }[] }
            return [doc.layout[0]?.background, doc.layout[0]?.border]
          },
          { timeout: 20_000 },
        )
        .toEqual(['secondary', 'primaryBar'])
    } finally {
      await dropPage(fixture)
    }
  })
})

adminTest.describe('equal height (Jason, 2026-12-17)', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    'boxed columns side by side line up when chosen, and not otherwise',
    async ({ page, baseURL }) => {
      const admin = page.request
      const slug = `equal-${Date.now()}`
      const set = (equalHeight: boolean, name: string) => ({
        blockType: 'twoColumns',
        heading: name,
        equalHeight,
        columns: [
          { content: [wordsSection(`${name}: short.`)], background: 'gray' },
          {
            content: [
              wordsSection(
                `${name}: long. Families help in classrooms, on field trips and at the book fair all year, and every one of them is welcome at the spring open house in the library, where the PTA and the SIC both meet.`,
              ),
            ],
            background: 'gray',
          },
        ],
      })
      const made = await admin.post('/api/pages?depth=0', {
        data: {
          tenant: await tenantIdFor(admin, 'a.localhost'),
          title: 'Column heights',
          slug,
          visibility: 'public',
          _status: 'published',
          layout: [
            set(true, 'Equal'),
            set(false, 'Unequal'),
            // The box on the Text section in each column, under a column heading: its border reaches the bottom too.
            {
              blockType: 'twoColumns',
              heading: 'Text boxes',
              equalHeight: true,
              columns: [
                {
                  heading: 'PTA',
                  content: [{ ...wordsSection('Text boxes: short.'), border: 'primary' }],
                },
                {
                  heading: 'SIC',
                  content: [
                    {
                      ...wordsSection(
                        'Text boxes: long. Families help in classrooms, on field trips and at the book fair all year, and every one of them is welcome at the spring open house in the library.',
                      ),
                      border: 'primary',
                    },
                  ],
                },
              ],
            },
          ],
        },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const { id } = ((await made.json()) as { doc: { id: number } }).doc
      try {
        await page.setViewportSize({ width: 1280, height: 900 })
        await page.goto(siteUrl(baseURL, 'a.localhost', `/${slug}`))
        const heights = async (name: string) =>
          page
            .getByRole('heading', { name, exact: true })
            .locator('xpath=following-sibling::*[1]')
            .locator('[data-background], [data-border]')
            .evaluateAll((boxes) =>
              boxes.map((box) => Math.round(box.getBoundingClientRect().height)),
            )
        await expect(page.getByRole('heading', { name: 'Equal', exact: true })).toBeVisible({
          timeout: 20_000,
        })
        const [equal, unequal] = [await heights('Equal'), await heights('Unequal')]
        expect(equal).toHaveLength(2)
        expect(Math.abs(equal[0]! - equal[1]!)).toBeLessThanOrEqual(1)
        expect(Math.abs(unequal[0]! - unequal[1]!)).toBeGreaterThan(20)
        const text = await heights('Text boxes')
        expect(text).toHaveLength(2)
        expect(Math.abs(text[0]! - text[1]!)).toBeLessThanOrEqual(1)
      } finally {
        await admin.delete(`/api/pages/${id}?overrideLock=true`)
      }
    },
  )
})

schoolTest.describe('a school manager (Jason, 2026-12-17)', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest(
    'boxes a column of the district’s columns, and still may not change its heading',
    async ({ page, baseURL }) => {
      const fixture = await makePage(baseURL)
      const write = (columns: Record<string, unknown>[]) =>
        page.request.patch(`/api/pages/${fixture.id}?draft=true&depth=0`, {
          data: { layout: [{ ...columnsRow, columns }] },
        })
      const doc = (await (await fixture.admin.get(`/api/pages/${fixture.id}?depth=0`)).json()) as {
        layout: Record<string, unknown>[]
      }
      const set = await fixture.admin.patch(`/api/pages/${fixture.id}?depth=0`, {
        data: {
          layout: [
            ...doc.layout,
            {
              blockType: 'twoColumns',
              columns: [
                { heading: 'PTA', content: [wordsSection('PTA words')] },
                { heading: 'SIC', content: [wordsSection('SIC words')] },
              ],
            },
          ],
        },
      })
      expect(set.ok(), await set.text()).toBe(true)
      const stored = ((await set.json()) as { doc: { layout: Record<string, unknown>[] } }).doc
        .layout
      const columnsRow = stored[stored.length - 1]!
      const columns = columnsRow.columns as Record<string, unknown>[]
      try {
        const boxed = await write([
          { ...columns[0], background: 'gray', border: 'secondaryBar' },
          columns[1]!,
        ])
        expect(boxed.ok(), await boxed.text()).toBe(true)
        const renamed = await write([{ ...columns[0], heading: 'Parents' }, columns[1]!])
        expect(renamed.ok()).toBe(false)
      } finally {
        await dropPage(fixture)
      }
    },
  )
})
