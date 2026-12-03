import AxeBuilder from '@axe-core/playwright'
import {
  expect,
  request as playwrightRequest,
  test,
  type APIRequestContext,
} from '@playwright/test'

import { ADMIN_STORAGE_STATE, adminCredentials } from './support/admin-session'
import { uniqueTitle } from './support/fixture-pages'
import { tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * A news feed on a page (Jason, 2026-10-28): the district puts "District news" on School B's
 * page; it shows the district announcements shared with School B, links each home, refreshes
 * when one is published, and is hidden when there is nothing to show.
 *
 * The query and the resolve pass are proven in `tests/integration/content-layer.test.ts`; this
 * drives a real page.
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const BODY = {
  root: {
    type: 'root',
    direction: null,
    format: '',
    indent: 0,
    version: 1,
    children: [
      { type: 'paragraph', version: 1, children: [{ type: 'text', text: 'Words.', version: 1 }] },
    ],
  },
}

const asDistrict = (baseURL: string | undefined) =>
  playwrightRequest.newContext({
    ...(baseURL ? { baseURL } : {}),
    storageState: ADMIN_STORAGE_STATE,
  })

const boardOf = async (admin: APIRequestContext, hostname: string) => {
  const tenant = await tenantIdFor(admin, hostname)
  const res = await admin.get(`/api/post-boards?where[tenant][equals]=${tenant}&limit=1&depth=0`)
  return { tenant, board: ((await res.json()).docs as { id: number }[])[0]!.id }
}

/** A published composed page on `hostname` carrying one feed. */
const pageWithFeed = async (
  admin: APIRequestContext,
  hostname: string,
  feed: { heading: string; boards: number[]; order?: string; show?: Record<string, boolean> },
) => {
  const tenant = await tenantIdFor(admin, hostname)
  const slug = `feed-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
  const res = await admin.post('/api/pages?depth=0', {
    data: {
      tenant,
      title: uniqueTitle('Our news'),
      slug,
      visibility: 'public',
      // Ten, the most: specs running alongside publish district announcements too.
      layout: [{ blockType: 'feed', limit: 10, ...feed }],
      _status: 'published',
    },
  })
  expect(res.ok(), await res.text()).toBe(true)
  return { id: ((await res.json()).doc as { id: number }).id, slug }
}

const sharedPost = async (admin: APIRequestContext, title: string) => {
  const { tenant, board } = await boardOf(admin, 'localhost')
  const res = await admin.post('/api/posts?depth=0', {
    data: {
      tenant,
      board,
      title,
      body: BODY,
      visibility: 'public',
      syndication: { scope: 'district-wide' },
      _status: 'published',
    },
  })
  expect(res.ok(), await res.text()).toBe(true)
  return (await res.json()).doc as { id: number; slug: string }
}

test.describe('a news feed on a page', () => {
  test.skip(credentials === null, SKIP)

  test('@smoke shows shared district news, links home, and refreshes when one is published', async ({
    page,
    baseURL,
  }) => {
    const admin = await asDistrict(baseURL)
    const { board } = await boardOf(admin, 'localhost')
    const firstTitle = uniqueTitle('Early dismissal')
    const first = await sharedPost(admin, firstTitle)
    const made = await pageWithFeed(admin, 'b.localhost', {
      heading: 'District news',
      boards: [board],
    })
    let second: { id: number; slug: string } | null = null
    try {
      const url = siteUrl(baseURL, 'b.localhost', `/${made.slug}`)
      const feed = page.getByRole('region', { name: 'District news' })
      await expect(async () => {
        await page.goto(url)
        await expect(feed).toBeVisible({ timeout: 1_000 })
      }).toPass({ timeout: 15_000 })

      // Headlines sit under the feed's own heading; a shared one links to its home site.
      await expect(feed.getByRole('heading', { level: 3 }).first()).toBeVisible()
      await expect(feed.getByRole('link', { name: firstTitle })).toHaveAttribute(
        'href',
        /^https?:\/\/localhost(:\d+)?\/news\//,
      )
      await expect(feed.getByRole('link', { name: 'More news' })).toHaveAttribute('href', '/news')

      // A new district announcement reaches this page within seconds of being published.
      const title = uniqueTitle('Snow day')
      second = await sharedPost(admin, title)
      await expect(async () => {
        await page.goto(url)
        await expect(feed.getByRole('link', { name: title })).toBeVisible({ timeout: 1_000 })
      }).toPass({ timeout: 15_000 })
    } finally {
      await admin.delete(`/api/pages/${made.id}`)
      await admin.delete(`/api/posts/${first.id}`)
      if (second) await admin.delete(`/api/posts/${second.id}`)
      await admin.dispose()
    }
  })

  test('a feed with nothing to show is not on the page at all', async ({ page, baseURL }) => {
    const admin = await asDistrict(baseURL)
    // A School A board of its own, seen from School B. Its OWN board, not School A's News: other
    // specs running alongside publish School A announcements shared with B there (file-uses
    // does), and one would show here mid-run.
    const tenant = await tenantIdFor(admin, 'a.localhost')
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
    const folder = await admin.post('/api/post-folders?depth=0', {
      data: { tenant, name: `Empty feed ${stamp}` },
    })
    expect(folder.ok(), await folder.text()).toBe(true)
    const folderId = ((await folder.json()) as { doc: { id: number } }).doc.id
    const madeBoard = await admin.post('/api/post-boards?depth=0', {
      data: { tenant, folder: folderId, name: `Quiet ${stamp}` },
    })
    expect(madeBoard.ok(), await madeBoard.text()).toBe(true)
    const board = ((await madeBoard.json()) as { doc: { id: number } }).doc.id
    const made = await pageWithFeed(admin, 'b.localhost', {
      heading: 'School A news',
      boards: [board],
    })
    try {
      await page.goto(siteUrl(baseURL, 'b.localhost', `/${made.slug}`))
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByText('School A news')).toHaveCount(0)
    } finally {
      await admin.delete(`/api/pages/${made.id}`)
      await admin.delete(`/api/post-boards/${board}`)
      await admin.delete(`/api/post-folders/${folderId}`)
      await admin.dispose()
    }
  })

  /**
   * A feed's order and display choices (Jason, 2026-12-03), on a board of its own so no other
   * spec's posts land in it mid-run: A–Z by title, the time shown, no summary, titles not linked.
   */
  test('a feed by title, with the time, no summary and unlinked titles', async ({
    page,
    baseURL,
  }) => {
    const admin = await asDistrict(baseURL)
    const tenant = await tenantIdFor(admin, 'b.localhost')
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
    const folder = await admin.post('/api/post-folders?depth=0', {
      data: { tenant, name: `Ordered feed ${stamp}` },
    })
    expect(folder.ok(), await folder.text()).toBe(true)
    const folderId = ((await folder.json()) as { doc: { id: number } }).doc.id
    const madeBoard = await admin.post('/api/post-boards?depth=0', {
      data: { tenant, folder: folderId, name: `Ordered ${stamp}` },
    })
    expect(madeBoard.ok(), await madeBoard.text()).toBe(true)
    const board = ((await madeBoard.json()) as { doc: { id: number } }).doc.id
    const post = async (title: string) => {
      const res = await admin.post('/api/posts?depth=0', {
        data: {
          tenant,
          board,
          title,
          body: BODY,
          excerpt: `Summary of ${title}`,
          visibility: 'public',
          _status: 'published',
        },
      })
      expect(res.ok(), await res.text()).toBe(true)
      return ((await res.json()).doc as { id: number }).id
    }
    // Made Zebra first, Apple last: newest first would put Apple on top either way, so make the
    // alphabet disagree with the dates.
    const apple = await post(`Apple ${stamp}`)
    const zebra = await post(`Zebra ${stamp}`)
    const made = await pageWithFeed(admin, 'b.localhost', {
      heading: 'Ordered news',
      boards: [board],
      order: 'title',
      show: { title: true, link: false, date: true, time: true, summary: false, thumbnail: true },
    })
    try {
      const feed = page.getByRole('region', { name: 'Ordered news' })
      await expect(async () => {
        await page.goto(siteUrl(baseURL, 'b.localhost', `/${made.slug}`))
        await expect(feed).toBeVisible({ timeout: 1_000 })
      }).toPass({ timeout: 15_000 })

      await expect(feed.getByRole('heading', { level: 3 })).toHaveText([
        `Apple ${stamp}`,
        `Zebra ${stamp}`,
      ])
      // Not linked: "More news" is the feed's only link.
      await expect(feed.getByRole('link')).toHaveText(['More news'])
      await expect(feed.getByText('Summary of')).toHaveCount(0)
      await expect(feed.locator('time').first()).toHaveText(/ at \d{1,2}:\d{2}\s[AP]M$/)
    } finally {
      await admin.delete(`/api/pages/${made.id}`)
      await admin.delete(`/api/posts/${apple}`)
      await admin.delete(`/api/posts/${zebra}`)
      await admin.delete(`/api/post-boards/${board}`)
      await admin.delete(`/api/post-folders/${folderId}`)
      await admin.dispose()
    }
  })

  test(`@a11y a page with a feed has zero critical or serious axe violations`, async ({
    page,
    baseURL,
  }) => {
    const admin = await asDistrict(baseURL)
    const { board } = await boardOf(admin, 'localhost')
    const post = await sharedPost(admin, uniqueTitle('Book fair'))
    const made = await pageWithFeed(admin, 'b.localhost', {
      heading: 'District news',
      boards: [board],
    })
    try {
      await expect(async () => {
        await page.goto(siteUrl(baseURL, 'b.localhost', `/${made.slug}`))
        await expect(page.getByRole('region', { name: 'District news' })).toBeVisible({
          timeout: 1_000,
        })
      }).toPass({ timeout: 15_000 })
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze()
      expect(
        results.violations.filter((v) => ['critical', 'serious'].includes(v.impact ?? '')),
      ).toEqual([])
    } finally {
      await admin.delete(`/api/pages/${made.id}`)
      await admin.delete(`/api/posts/${post.id}`)
      await admin.dispose()
    }
  })
})
