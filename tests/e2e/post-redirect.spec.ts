import { expect } from '@playwright/test'

import { adminCredentials } from './support/admin-session'
import {
  dropPage,
  expectNoBlockingViolations,
  makePage,
  uniqueTitle,
} from './support/fixture-pages'
import { dropPost, makePost } from './support/fixture-posts'
import { SCHOOL_HOSTNAME, schoolTest as test } from './support/school-session'
import { siteUrl } from './support/site-url'
import { sendForApproval } from './support/write-post'

/**
 * A post that SENDS READERS TO A PAGE (Jason, 2026-12-08): on the post form, "What readers see" —
 * the post's words, or a page on this site. A school manager chooses it and sends it for approval
 * like any change; published, the post's address sends visitors to the page.
 *
 * Built, then locked here (CLAUDE.md: admin views are not test-first). The rules are
 * `tests/unit/access/post-hooks.test.ts`; the wiring over Postgres is
 * `tests/integration/post-redirect.test.ts`.
 */

const credentials = adminCredentials()

test.describe('a post that sends readers to a page', () => {
  test.skip(
    credentials === null,
    'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.',
  )

  test('@a11y a school manager chooses a page, sends it, and once published the post leads there', async ({
    page,
    baseURL,
  }) => {
    const target = await makePage(baseURL, { title: uniqueTitle('Lunch menu') })
    const published = await target.admin.patch(`/api/pages/${target.id}?depth=0`, {
      data: { _status: 'published' },
    })
    expect(published.ok(), await published.text()).toBe(true)
    const post = await makePost(baseURL, { title: uniqueTitle('This week’s menu') })
    try {
      await page.goto(`/admin/collections/posts/${post.id}`)
      // Payload draws a radio field as a list under its label, not a named group (as Visibility).
      const choice = page.locator('#field-linkMode')
      await expect(page.getByText('What readers see', { exact: true })).toBeVisible({
        timeout: 20_000,
      })
      await expect(choice).toBeVisible({ timeout: 20_000 })
      await expect(choice.getByRole('radio', { name: "This post's words" })).toBeChecked()
      await expect(page.locator('.post-body')).toBeVisible()
      await expect(page.locator('#field-linkTarget')).toHaveCount(0)

      // A page instead: the words make way for the page picker.
      // Payload draws its own radio over the input; a person clicks the words.
      await choice.getByText('A page on this site', { exact: true }).click()
      await expect(choice.getByRole('radio', { name: 'A page on this site' })).toBeChecked()
      await expect(page.locator('.post-body')).toHaveCount(0)
      const picker = page.locator('#field-linkTarget')
      await expect(picker).toBeVisible()

      // Sent with no page chosen: stopped, in words.
      await page.locator('#action-send-for-approval').click()
      await expect(page.getByText('Choose the page to send readers to.')).toBeVisible()

      await picker.click()
      await page.keyboard.type(target.title)
      await page.locator('.rs__option', { hasText: target.title }).first().click()
      await expect(picker).toContainText(target.title)
      await expectNoBlockingViolations(page, '#field-linkMode')
      await expectNoBlockingViolations(page, '#field-linkTarget')

      await sendForApproval(page)
      await expect(
        page.getByRole('status').filter({ hasText: /^Sent for approval on / }),
      ).toBeVisible({ timeout: 20_000 })
      const stored = (await (
        await post.admin.get(`/api/posts/${post.id}?draft=true&depth=0`)
      ).json()) as { linkMode: string; linkTarget: number; reviewState: string; slug: string }
      expect(stored).toMatchObject({
        linkMode: 'redirect',
        linkTarget: target.id,
        reviewState: 'submitted',
      })

      // The district publishes it: the post's address sends visitors to the page.
      const live = await post.admin.patch(`/api/posts/${post.id}?depth=0`, {
        data: { _status: 'published' },
      })
      expect(live.ok(), await live.text()).toBe(true)
      const visit = await page.request.get(
        siteUrl(baseURL, SCHOOL_HOSTNAME, `/news/${stored.slug}`),
        { maxRedirects: 0 },
      )
      expect(visit.status()).toBe(307)
      expect(new URL(visit.headers()['location']!, baseURL).pathname).toBe(`/${target.slug}`)
    } finally {
      await dropPost(post)
      await dropPage(target)
    }
  })
})
