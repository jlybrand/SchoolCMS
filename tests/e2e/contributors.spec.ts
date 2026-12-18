import { randomBytes } from 'node:crypto'

import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test'

import { adminCredentials, adminTest as test } from './support/admin-session'
import { deletePage, expectNoBlockingViolations, uniqueTitle } from './support/fixture-pages'
import { SCHOOL_HOSTNAME, tenantIdFor } from './support/school-session'

/**
 * CONTRIBUTORS ON SCREEN (Jason, 2026-12-18): the district chooses someone's pages and boards on their
 * user form, and that person signs in to exactly those. What access refuses is proven in
 * `tests/integration/contributors.test.ts`; here, that no screen they are offered is one of them.
 */
const credentials = adminCredentials()

type Doc = { id: number; title: string }

const makeContributor = async (api: APIRequestContext, over: object = {}) => {
  const email = `e2e-contributor-${randomBytes(6).toString('hex')}@example.invalid`
  const password = `e2e-${randomBytes(18).toString('base64url')}`
  const tenant = await tenantIdFor(api, SCHOOL_HOSTNAME)
  const res = await api.post('/api/users?depth=0', {
    data: { email, password, roles: ['contributor'], tenants: [{ tenant }], ...over },
  })
  expect(res.ok(), await res.text()).toBe(true)
  return { id: ((await res.json()) as { doc: { id: number } }).doc.id, email, password, tenant }
}

/** A page of their own browser, signed in as them. */
const signInAs = async (
  browser: Browser,
  baseURL: string | undefined,
  { email, password }: { email: string; password: string },
): Promise<Page> => {
  const context = await browser.newContext({
    ...(baseURL ? { baseURL } : {}),
    storageState: { cookies: [], origins: [] },
  })
  const res = await context.request.post('/api/users/login', { data: { email, password } })
  expect(res.ok(), await res.text()).toBe(true)
  return context.newPage()
}

const first = async (api: APIRequestContext, collection: string, where: string): Promise<Doc> => {
  const res = await api.get(`/api/${collection}?${where}&limit=1&depth=0`)
  const [doc] = ((await res.json()) as { docs: Doc[] }).docs
  expect(doc, `${collection} with ${where}`).toBeDefined()
  return doc!
}

const main = (page: Page) => page.locator('.template-default__wrap')

test.describe('contributors', () => {
  test.skip(credentials === null, 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD')

  test('@a11y with nothing chosen yet, home says so and offers nothing', async ({
    page,
    browser,
    baseURL,
  }) => {
    const person = await makeContributor(page.request)
    const theirs = await signInAs(browser, baseURL, person)
    try {
      await theirs.goto('/admin')
      await expect(theirs.getByRole('heading', { level: 1 })).toHaveText(
        'Nothing has been set up for you yet',
        { timeout: 20_000 },
      )
      await expect(theirs.locator('#action-menu a, #action-menu button')).toHaveCount(0)
      await expectNoBlockingViolations(theirs, 'body')
    } finally {
      await theirs.context().close()
      await page.request.delete(`/api/users/${person.id}`)
    }
  })

  test('@a11y the district chooses their pages and boards on the user form', async ({ page }) => {
    const person = await makeContributor(page.request)
    const site = `where[tenant][equals]=${person.tenant}`
    const about = await first(page.request, 'pages', `${site}&where[slug][equals]=about`)
    const child = await first(page.request, 'pages', `${site}&where[parent][equals]=${about.id}`)
    const board = await first(page.request, 'post-boards', site)
    try {
      await page.goto(`/admin/collections/users/${person.id}`)
      const pages = page.getByRole('group', { name: 'Pages they look after' })
      const boards = page.getByRole('group', { name: 'Boards they post on' })
      const box = pages.locator(`#field-pageSections-${about.id}`)
      await expect(box).toBeEnabled({ timeout: 20_000 })
      // The home page is nobody's section; auto-approval is not for contributors.
      await expect(pages.getByRole('checkbox', { name: 'Home', exact: true })).toHaveCount(0)
      await expect(page.locator('#field-autoApprove')).toHaveCount(0)

      const stored = async () => {
        const user = await page.request.get(`/api/users/${person.id}?depth=0`)
        const { pageSections, postBoards } = (await user.json()) as Record<string, unknown>
        return { pageSections, postBoards }
      }
      await expect(async () => {
        await box.setChecked(true, { timeout: 5_000 })
        await boards.locator(`#field-postBoards-${board.id}`).setChecked(true, { timeout: 5_000 })
        await page.locator('#action-save').click({ timeout: 5_000 })
        await expect
          .poll(stored, { timeout: 5_000 })
          .toEqual({ pageSections: [about.id], postBoards: [board.id] })
      }).toPass({ intervals: [500, 1_000], timeout: 30_000 })

      // The page under it comes with it, and says so.
      const under = pages.locator(`#field-pageSections-${child.id}`)
      await expect(under).toBeChecked()
      await expect(under).toBeDisabled()
      await expect(pages.getByText(`included with ${about.title}`).first()).toBeVisible()
      await expectNoBlockingViolations(page, '#field-pageSections')
      await expectNoBlockingViolations(page, '#field-postBoards')
    } finally {
      await page.request.delete(`/api/users/${person.id}`)
    }
  })

  test('@a11y signed in: only theirs, and a new page goes to the district', async ({
    page,
    browser,
    baseURL,
  }) => {
    // A dozen screens, end to end.
    test.slow()
    const tenant = await tenantIdFor(page.request, SCHOOL_HOSTNAME)
    const site = `where[tenant][equals]=${tenant}`
    const about = await first(page.request, 'pages', `${site}&where[slug][equals]=about`)
    const child = await first(page.request, 'pages', `${site}&where[parent][equals]=${about.id}`)
    const board = await first(page.request, 'post-boards', site)
    const person = await makeContributor(page.request, {
      pageSections: [about.id],
      postBoards: [board.id],
    })
    const theirs = await signInAs(browser, baseURL, person)
    let made: number | null = null
    try {
      await theirs.goto('/admin')
      const home = theirs.locator('#contributor-home')
      await expect(home.getByRole('heading', { level: 1 })).toHaveText(
        'What would you like to do?',
        { timeout: 20_000 },
      )
      await expect(home.getByRole('listitem')).toHaveCount(5)
      await expect(theirs.locator('#action-menu').getByRole('link')).toHaveText([
        'Pages',
        'Posts',
        'Upload a file',
      ])
      await expect(theirs.locator('#nav-school')).toContainText('Your site')
      await expectNoBlockingViolations(theirs, 'body')

      // Their pages, and no other page of the site.
      await theirs.goto('/admin/update-page')
      const list = theirs.locator('#update-page')
      await expect(list.getByRole('link', { name: about.title, exact: true })).toBeVisible({
        timeout: 20_000,
      })
      await expect(list.getByRole('link', { name: child.title, exact: true })).toBeVisible()
      await expect(list.getByRole('link', { name: 'Home', exact: true })).toHaveCount(0)

      // Every other screen they are offered opens.
      for (const [path, heading] of [
        ['/admin/new-page', 'Add a page'],
        ['/admin/update-page', 'Which page do you want to update?'],
        ['/admin/new-post', /.+/],
        ['/admin/collections/posts', /.+/],
        ['/admin/upload-file', 'Upload a file'],
      ] as const) {
        const res = await theirs.goto(path)
        expect(res?.status(), path).toBeLessThan(400)
        await expect(theirs.getByRole('heading', { level: 1 }).first()).toHaveText(heading, {
          timeout: 20_000,
        })
        // In the admin, side menu and all (Jason, 2026-12-18), not a bare page of its own.
        await expect(theirs.locator('#action-menu')).toHaveCount(1)
        await expect(theirs.getByText(/not allowed|something went wrong/i)).toHaveCount(0)
      }
      await expect(theirs.getByRole('option', { name: /new folder/i })).toHaveCount(0)
      await expectNoBlockingViolations(theirs, '#upload-file')

      // A new page: asked where it goes, then written and sent.
      await theirs.goto('/admin/new-page')
      const title = uniqueTitle('Scholarships')
      await theirs.getByLabel('What is this page called?').fill(title)
      await theirs.getByRole('button', { name: 'Create the page' }).click()
      await expect(theirs.getByText('Choose the page it goes under.')).toBeVisible()
      await expectNoBlockingViolations(theirs, '#new-page')
      await theirs.getByLabel('Which page does it go under?').selectOption(String(about.id))
      await theirs.getByRole('button', { name: 'Create the page' }).click()
      await expect(theirs).toHaveURL(/\/collections\/pages\/\d+/, { timeout: 20_000 })
      made = Number(/\/pages\/(\d+)/.exec(theirs.url())![1])
      await expect(theirs.locator('#field-title')).toBeEditable({ timeout: 20_000 })
      await expect(main(theirs).getByRole('button', { name: 'Send for approval' })).toBeVisible()

      const sent = await theirs.request.patch(`/api/pages/${made}?draft=true&depth=0`, {
        data: { reviewState: 'submitted' },
      })
      expect(sent.ok(), await sent.text()).toBe(true)
      expect((await sent.json()).doc).toMatchObject({ parent: about.id, reviewState: 'submitted' })
      await theirs.goto('/admin')
      await expect(home.getByRole('listitem').filter({ hasText: title })).toContainText(
        'Sent for approval',
        { timeout: 20_000 },
      )
    } finally {
      await theirs.context().close()
      if (made !== null) await deletePage(page.request, made)
      await page.request.delete(`/api/users/${person.id}`)
    }
  })
})
