import AxeBuilder from '@axe-core/playwright'
import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
} from '@playwright/test'

import { COLUMN_LAYOUTS } from '@/lib/column-layouts'

import { ADMIN_STORAGE_STATE, adminCredentials, adminTest } from './support/admin-session'
import {
  dropPage,
  expectNoBlockingViolations,
  makePage,
  openPage,
  uniqueTitle,
} from './support/fixture-pages'
import { tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * Columns on the public site (Jason, 2026-11-04): blocks nested in columns, side by side on a
 * wide screen and stacked — contents included — on a phone, with heading levels that follow
 * from where each block sits. The levels are `tests/unit/components/columns-levels.test.ts`;
 * every story's axe run is the component gate.
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const words = (value: string) => ({
  blockType: 'richText',
  content: {
    root: {
      type: 'root',
      direction: null,
      format: '',
      indent: 0,
      version: 1,
      children: [
        { type: 'paragraph', version: 1, children: [{ type: 'text', text: value, version: 1 }] },
      ],
    },
  },
})

/** A published composed page on School A with one set of columns. */
const columnsPage = async (admin: APIRequestContext) => {
  const tenant = await tenantIdFor(admin, 'a.localhost')
  const slug = `columns-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
  const res = await admin.post('/api/pages?depth=0', {
    data: {
      tenant,
      title: uniqueTitle('Get involved'),
      slug,
      visibility: 'public',
      layout: [
        {
          blockType: 'columns',
          heading: 'Ways to help',
          columns: [
            {
              heading: 'Volunteer',
              content: [
                words('Help in classrooms and on field trips.'),
                {
                  blockType: 'callToAction',
                  heading: 'Sign up',
                  linkLabel: 'Volunteer sign-up',
                  linkType: 'address',
                  href: '/volunteer',
                },
              ],
            },
            { heading: 'PTA', content: [words('The PTA meets on the first Tuesday.')] },
          ],
        },
      ],
      _status: 'published',
    },
  })
  expect(res.ok(), await res.text()).toBe(true)
  return { id: ((await res.json()).doc as { id: number }).id, slug }
}

test.describe('columns on a page', () => {
  test.skip(credentials === null, SKIP)

  let admin: APIRequestContext
  let made: { id: number; slug: string }

  test.beforeAll(async ({ baseURL }) => {
    admin = await playwrightRequest.newContext({
      ...(baseURL ? { baseURL } : {}),
      storageState: ADMIN_STORAGE_STATE,
    })
    made = await columnsPage(admin)
  })

  test.afterAll(async () => {
    await admin.delete(`/api/pages/${made.id}`)
    await admin.dispose()
  })

  test('@smoke nests headings by where each sits: h2, h3 per column, h4 inside', async ({
    page,
    baseURL,
  }) => {
    await page.goto(siteUrl(baseURL, 'a.localhost', `/${made.slug}`))
    await expect(page.getByRole('heading', { level: 2, name: 'Ways to help' })).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByRole('heading', { level: 3, name: 'Volunteer' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'PTA' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 4, name: 'Sign up' })).toBeVisible()
  })

  test('sits side by side on a wide screen and stacks on a phone, contents included', async ({
    page,
    baseURL,
  }) => {
    const url = siteUrl(baseURL, 'a.localhost', `/${made.slug}`)
    const boxes = async () => {
      const volunteer = await page
        .getByRole('heading', { level: 3, name: 'Volunteer' })
        .boundingBox()
      const pta = await page.getByRole('heading', { level: 3, name: 'PTA' }).boundingBox()
      const signUp = await page.getByRole('link', { name: 'Volunteer sign-up' }).boundingBox()
      return { volunteer: volunteer!, pta: pta!, signUp: signUp! }
    }

    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto(url)
    await expect(page.getByRole('heading', { level: 3, name: 'PTA' })).toBeVisible({
      timeout: 20_000,
    })
    const wide = await boxes()
    expect(Math.abs(wide.volunteer.y - wide.pta.y)).toBeLessThan(2)
    expect(wide.pta.x).toBeGreaterThan(wide.volunteer.x)

    await page.setViewportSize({ width: 375, height: 800 })
    await page.reload()
    await expect(page.getByRole('heading', { level: 3, name: 'PTA' })).toBeVisible({
      timeout: 20_000,
    })
    const narrow = await boxes()
    // Stacked in reading order: the first column's contents, then the second column.
    expect(narrow.signUp.y).toBeGreaterThan(narrow.volunteer.y)
    expect(narrow.pta.y).toBeGreaterThan(narrow.signUp.y)
    // No sideways scroll at phone width (WCAG 1.4.10).
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })

  test('@a11y has no critical or serious axe violations', async ({ page, baseURL }) => {
    await page.goto(siteUrl(baseURL, 'a.localhost', `/${made.slug}`))
    await expect(page.getByRole('heading', { level: 2, name: 'Ways to help' })).toBeVisible({
      timeout: 20_000,
    })
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    const blocking = results.violations.filter((v) =>
      ['critical', 'serious'].includes(v.impact ?? ''),
    )
    expect(blocking.map((v) => v.id)).toEqual([])
  })
})

/** One section per layout (Jason, 2026-12-16): the list is `src/lib/column-layouts.ts`. */
adminTest.describe('the column sections', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest('@a11y each sits as its name says, and fits a phone', async ({ page, baseURL }) => {
    adminTest.setTimeout(90_000)
    const admin = page.request
    const slug = `layouts-${Date.now()}`
    const res = await admin.post('/api/pages?depth=0', {
      data: {
        tenant: await tenantIdFor(admin, 'a.localhost'),
        title: uniqueTitle('Layouts'),
        slug,
        visibility: 'public',
        _status: 'published',
        layout: COLUMN_LAYOUTS.map((layout) => ({
          blockType: layout.slug,
          heading: layout.label,
          columns: Array.from({ length: layout.count }, (_, i) => ({
            heading: `${layout.label} ${i + 1}`,
            content: [words('Help in classrooms and on field trips.')],
          })),
        })),
      },
    })
    expect(res.ok(), await res.text()).toBe(true)
    const { id } = ((await res.json()) as { doc: { id: number } }).doc
    try {
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto(siteUrl(baseURL, 'a.localhost', `/${slug}`))
      await expect(page.locator('[data-column]').first()).toBeVisible({ timeout: 20_000 })
      const widths = async () =>
        page
          .locator('[data-count]')
          .evaluateAll((sets) =>
            sets.map((set) =>
              [...set.children].map((column) => Math.round(column.getBoundingClientRect().width)),
            ),
          )
      const tops = await page
        .locator('[data-count]')
        .evaluateAll((sets) =>
          sets.map(
            (set) => new Set([...set.children].map((c) => c.getBoundingClientRect().top)).size,
          ),
        )
      expect(tops, 'every set on one row').toEqual(COLUMN_LAYOUTS.map(() => 1))
      for (const [i, columns] of (await widths()).entries()) {
        const { count, narrow, label } = COLUMN_LAYOUTS[i]!
        expect(columns, label).toHaveLength(count)
        expect(Math.min(...columns), `${label}: wide enough to read`).toBeGreaterThan(200)
        const [first, last] = [columns[0]!, columns.at(-1)!]
        if (narrow === 'start') expect(last).toBeGreaterThan(first * 1.8)
        else if (narrow === 'end') expect(first).toBeGreaterThan(last * 1.8)
        else expect(Math.abs(first - last)).toBeLessThanOrEqual(1)
      }
      await expectNoBlockingViolations(page, 'main')
      for (const width of [1440, 1024, 800, 320]) {
        await page.setViewportSize({ width, height: 900 })
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
          `no sideways scroll at ${width}`,
        ).toBeLessThanOrEqual(0)
      }
    } finally {
      await admin.delete(`/api/pages/${id}?overrideLock=true`)
    }
  })

  adminTest(
    'is added with its columns ready; the old Columns is not offered',
    async ({ page, baseURL }) => {
      adminTest.setTimeout(60_000)
      const fixture = await makePage(baseURL)
      try {
        await openPage(page, fixture.id)
        await page.getByRole('button', { name: 'Add Section' }).click()
        const picker = page.locator('.drawer--is-open')
        for (const { label } of COLUMN_LAYOUTS)
          await expect(picker.getByRole('button', { name: label, exact: true })).toBeVisible()
        await expect(picker.getByRole('button', { name: 'Columns', exact: true })).toHaveCount(0)
        await picker.getByRole('button', { name: 'Four columns', exact: true }).click()
        await expect(page.locator('[id^="layout-1-columns-row-"]')).toHaveCount(4, {
          timeout: 20_000,
        })
        await expect(page.getByRole('button', { name: 'Add Column' })).toHaveCount(0)
        await expect
          .poll(
            async () => {
              const doc = (await (
                await fixture.admin.get(`/api/pages/${fixture.id}?draft=true&depth=0`)
              ).json()) as { layout: { blockType: string; columns?: unknown[] }[] }
              return [doc.layout[1]?.blockType, doc.layout[1]?.columns?.length]
            },
            { timeout: 20_000 },
          )
          .toEqual(['fourColumns', 4])
      } finally {
        await dropPage(fixture)
      }
    },
  )
})
