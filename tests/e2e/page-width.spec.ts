import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test'

import { ADMIN_STORAGE_STATE, adminCredentials, adminTest } from './support/admin-session'
import { expectNoBlockingViolations, openPage, uniqueTitle } from './support/fixture-pages'
import { schoolTest, tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * Page width (Jason, 2026-12-17): Contained, the reading column, or Full width, across the screen inside its
 * margins, with Text still at a reading width. Schools choose too.
 */
const credentials = adminCredentials()
const SKIP = 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env'

const LONG =
  'Families and neighbors help in classrooms, on field trips and at the book fair all year long, and every one of them is welcome at the spring open house in the library.'
const words = (text: string) => ({
  blockType: 'richText',
  content: {
    root: {
      type: 'root',
      direction: null,
      format: '',
      indent: 0,
      version: 1,
      children: [{ type: 'paragraph', version: 1, children: [{ type: 'text', text, version: 1 }] }],
    },
  },
})

const made: number[] = []
let admin: APIRequestContext

const page = async (pageWidth: 'contained' | 'full') => {
  const slug = `width-${pageWidth}-${Date.now()}`
  const res = await admin.post('/api/pages?depth=0', {
    data: {
      tenant: await tenantIdFor(admin, 'a.localhost'),
      title: uniqueTitle('Get involved'),
      slug,
      visibility: 'public',
      pageWidth,
      _status: 'published',
      layout: [
        words(LONG),
        {
          blockType: 'cardGrid',
          heading: 'Ways to help',
          cards: ['Volunteer', 'PTA', 'Boosters', 'SIC'].map((title) => ({
            title,
            text: 'Short words about it.',
          })),
        },
      ],
    },
  })
  expect(res.ok(), await res.text()).toBe(true)
  made.push(((await res.json()) as { doc: { id: number } }).doc.id)
  return slug
}

adminTest.describe('page width', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest.beforeAll(async ({ baseURL }) => {
    admin = await playwrightRequest.newContext({
      ...(baseURL ? { baseURL } : {}),
      storageState: ADMIN_STORAGE_STATE,
    })
  })

  adminTest.afterAll(async () => {
    for (const id of made) await admin.delete(`/api/pages/${id}?overrideLock=true`)
    await admin.dispose()
  })

  adminTest(
    '@a11y full width spreads the sections; text keeps its reading width; a phone sees no difference',
    async ({ page: browser, baseURL }) => {
      const sizes = async (slug: string) => {
        await browser.goto(siteUrl(baseURL, 'a.localhost', `/${slug}`))
        // The paragraph's own box: the words inside it are only as wide as their longest line.
        const text = browser.getByText(LONG).first().locator('xpath=ancestor-or-self::p[1]')
        await expect(text).toBeVisible({ timeout: 20_000 })
        const cards = browser.getByRole('heading', { name: 'Ways to help' })
        return {
          text: (await text.boundingBox())!.width,
          section: await cards.evaluate((h) => h.parentElement!.getBoundingClientRect().width),
          // The page's own width for its sections, inside its margins.
          page: await browser
            .locator('[data-page-sections]')
            .evaluate((el) => el.getBoundingClientRect().width),
          // A card's words, as a share of the card.
          card: await browser
            .getByText('Short words about it.')
            .first()
            .evaluate(
              (p) =>
                p.getBoundingClientRect().width / p.parentElement!.getBoundingClientRect().width,
            ),
        }
      }
      const [contained, full] = [await page('contained'), await page('full')]

      await browser.setViewportSize({ width: 1440, height: 900 })
      const narrow = await sizes(contained)
      const wide = await sizes(full)
      expect(wide.section).toBeGreaterThan(narrow.section * 1.6)
      // And what is in them spreads too: the four cards on one row, not two.
      const rows = await browser
        .getByRole('heading', { name: 'Ways to help' })
        .locator('xpath=following-sibling::ul[1]/li')
        .evaluateAll(
          (cards) => new Set(cards.map((c) => Math.round(c.getBoundingClientRect().top))).size,
        )
      expect(rows).toBe(1)
      // Text: 80% of a full-width page (Jason, 2026-12-17); a card's words fill the card as before.
      expect(wide.text / wide.page).toBeGreaterThan(0.78)
      expect(wide.text / wide.page).toBeLessThan(0.82)
      expect(wide.card).toBeCloseTo(narrow.card, 1)
      await expectNoBlockingViolations(browser, 'main')

      await browser.setViewportSize({ width: 375, height: 800 })
      const phone = [await sizes(contained), await sizes(full)]
      expect(Math.abs(phone[0]!.section - phone[1]!.section)).toBeLessThan(4)
      expect(
        await browser.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      ).toBeLessThanOrEqual(0)
    },
  )
})

schoolTest.describe('a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('chooses the width of their own page', async ({ page: browser, baseURL }) => {
    admin = await playwrightRequest.newContext({
      ...(baseURL ? { baseURL } : {}),
      storageState: ADMIN_STORAGE_STATE,
    })
    try {
      await page('contained')
      await openPage(browser, made.at(-1)!)
      // Payload draws a radio field as a list under its label, not a named group.
      await expect(browser.getByText('Page width', { exact: true })).toBeVisible({
        timeout: 20_000,
      })
      const width = browser.locator('#field-pageWidth')
      await expect(width.getByRole('radio', { name: 'Contained' })).toBeChecked()
      await width.getByText('Full width', { exact: true }).click()
      await expect(width.getByRole('radio', { name: 'Full width' })).toBeChecked()
      await expect
        .poll(
          async () =>
            (
              (await (await admin.get(`/api/pages/${made.at(-1)}?draft=true&depth=0`)).json()) as {
                pageWidth?: string
              }
            ).pageWidth,
          { timeout: 20_000 },
        )
        .toBe('full')
    } finally {
      for (const id of made.splice(0)) await admin.delete(`/api/pages/${id}?overrideLock=true`)
      await admin.dispose()
    }
  })
})
