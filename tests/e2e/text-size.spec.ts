import { expect, type Page } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import { makePage, dropPage } from './support/fixture-pages'
import { makePost, dropPost } from './support/fixture-posts'
import { schoolTest, SCHOOL_HOSTNAME } from './support/school-session'
import { siteUrl } from './support/site-url'
import { textUnderMinimum } from './support/text-size'

/**
 * ALL TEXT AT LEAST 16px (Jason, 2026-12-02) — on every screen of both admin planes and on the
 * public site. Payload's admin is built on 13px; `src/app/(payload)/admin-text-size.css` lifts it,
 * and this walks the screens so a new small size, ours or Payload's after a bump, fails here.
 *
 * Each screen is given time to settle: Payload renders some fields only once they are reached.
 */

const settle = async (page: Page, path: string) => {
  await page.goto(path)
  await page.waitForLoadState('networkidle').catch(() => undefined)
  await page.waitForTimeout(1_000)
}

const expectNoSmallText = async (page: Page, where: string) =>
  expect(await textUnderMinimum(page), `text under 16px on ${where}`).toEqual([])

const DISTRICT_SCREENS = [
  '/admin',
  '/admin/collections/posts',
  '/admin/new-post',
  '/admin/collections/pages',
  '/admin/collections/events',
  '/admin/collections/calendars',
  '/admin/administration',
  '/admin/site-settings',
  '/admin/all-meetings',
  '/admin/staff',
  '/admin/collections/users',
  '/admin/collections/alerts',
  '/admin/collections/audit-events',
  '/admin/collections/people',
  '/admin/file-library',
  '/admin/approvals',
  '/admin/account',
]

adminTest.describe('text size — the district plane', () => {
  adminTest.skip(adminCredentials() === null, 'needs SEED_ADMIN_* credentials')

  for (const path of DISTRICT_SCREENS) {
    adminTest(`nothing under 16px: ${path}`, async ({ page }) => {
      await settle(page, path)
      await expectNoSmallText(page, path)
    })
  }

  adminTest('nothing under 16px: a post’s form and a page’s form', async ({ page, baseURL }) => {
    const post = await makePost(baseURL, { tagged: true })
    const fixture = await makePage(baseURL)
    try {
      await settle(page, `/admin/collections/posts/${post.id}`)
      await expectNoSmallText(page, 'a post’s form')
      await settle(page, `/admin/collections/pages/${fixture.id}`)
      await expectNoSmallText(page, 'a page’s form')
    } finally {
      await dropPost(post)
      await dropPage(fixture)
    }
  })
})

schoolTest.describe('text size — the school plane', () => {
  for (const path of [
    '/admin',
    '/admin/collections/posts',
    '/admin/collections/pages',
    '/admin/update-page',
    '/admin/new-page',
    '/admin/new-event',
    '/admin/upload-file',
    '/admin/file-library',
  ]) {
    schoolTest(`nothing under 16px: ${path}`, async ({ page }) => {
      await settle(page, path)
      await expectNoSmallText(page, `school ${path}`)
    })
  }
})

adminTest.describe('text size — the public site', () => {
  for (const path of ['/', '/news']) {
    adminTest(`nothing under 16px: ${path}`, async ({ page, baseURL }) => {
      await settle(page, siteUrl(baseURL, SCHOOL_HOSTNAME, path))
      await expectNoSmallText(page, `public ${path}`)
    })
  }
})
