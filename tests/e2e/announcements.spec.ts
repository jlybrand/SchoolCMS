import { expect, request as playwrightRequest, type APIRequestContext } from '@playwright/test'

import { ADMIN_STORAGE_STATE, adminCredentials, adminTest } from './support/admin-session'
import { expectNoBlockingViolations, schoolRequest, uniqueTitle } from './support/fixture-pages'
import { followLink } from './support/follow-link'
import { sendForApproval, writeNewPost } from './support/write-post'
import { dropPost, makePost } from './support/fixture-posts'
import { SCHOOL_HOSTNAME, schoolTest, tenantIdFor } from './support/school-session'

/**
 * "Post an announcement" (`04` §2.2), end to end: the school's task, the announcement's form,
 * the one button, the queue, the one-click approve.
 *
 * The lock-in CLAUDE.md's exception table requires for custom admin React. The pure decisions
 * are `tests/unit/admin/school-plane.test.ts`, `page-diff.test.ts` and `post-hooks.test.ts`;
 * the approve rule over real Payload is `tests/integration/approve.test.ts`.
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const SEND = { name: 'Send for approval' }

const asDistrict = (baseURL: string | undefined) =>
  playwrightRequest.newContext({
    ...(baseURL ? { baseURL } : {}),
    storageState: ADMIN_STORAGE_STATE,
  })

const postIdFrom = (url: string) => /\/collections\/posts\/(\d+)/.exec(url)?.[1] ?? null

/** School A's "News" board, read as whoever `request` is. */
const newsBoardOf = async (request: APIRequestContext): Promise<number> => {
  const res = await request.get('/api/post-boards?where[name][equals]=News&limit=1&depth=0')
  const [board] = (await res.json()).docs as { id: number }[]
  expect(board, 'the seed gives School A a News board').toBeDefined()
  return board!.id
}

schoolTest.describe('post a post — school manager', () => {
  schoolTest.skip(credentials === null, SKIP)
  // In order: one test gives School A a second board for a while, and the others expect one.
  schoolTest.describe.configure({ mode: 'serial' })

  schoolTest(
    '@smoke from the task to the queue: headline, words, one button',
    async ({ page, baseURL }) => {
      await page.goto('/admin')
      await page.getByRole('link', { name: /Add a post/ }).click()
      // Their one board: no board question — the post's own form on it, headline and words on one
      // screen, nothing saved until it is sent (Jason, 2026-12-02).
      await expect(page).toHaveURL(/\/admin\/collections\/posts\/create\?board=\d+$/, {
        timeout: 20_000,
      })
      await expect(page.locator('#review-status')).toContainText('Not saved yet', {
        timeout: 20_000,
      })
      await expect(page.locator('#field-board')).toContainText('School A · School A → News')
      const controls = page.locator('#save-controls')
      await expect(controls.getByRole('button', SEND)).toBeVisible()
      await expect(controls.getByRole('button', { name: /publish/i })).toHaveCount(0)
      // Where it is shared and its date are the district's; the school never sees them.
      await expect(page.locator('#field-syndication__scope')).toHaveCount(0)
      await expect(page.locator('#field-publishedDate')).toHaveCount(0)

      const title = uniqueTitle('Picture day')
      await page.locator('#field-title').fill(title)
      // Sending it with no words is stopped in words, and nothing is created.
      let created = false
      page.on('request', (req) => {
        if (req.method() === 'POST' && /\/api\/posts(\?|$)/.test(req.url())) created = true
      })
      await controls.getByRole('button', SEND).click()
      await expect(page.getByText('Write the post before sending it.')).toBeVisible()
      expect(created, 'nothing is created before it is sent with words').toBe(false)

      // The body's editor, once it accepts input (as `paste-normalizer.spec.ts` finds it).
      const editor = page.locator('[contenteditable="true"]')
      await expect(editor).toHaveCount(1, { timeout: 20_000 })
      await expect(async () => {
        await editor.click()
        await editor.pressSequentially('Thursday, in the gym.')
        await expect(editor).toContainText('Thursday, in the gym.', { timeout: 1_000 })
      }).toPass({ timeout: 15_000 })

      // The first save creates it, sent: the address becomes the post's own.
      await sendForApproval(page)
      await page.waitForURL(/\/admin\/collections\/posts\/\d+/, { timeout: 20_000 })
      const id = postIdFrom(page.url())
      const district = await asDistrict(baseURL)

      try {
        await expect(page.locator('#field-title')).toHaveValue(title, { timeout: 20_000 })
        await expect(
          page.getByRole('status').filter({ hasText: /^Sent for approval on / }),
        ).toBeVisible({ timeout: 20_000 })
        const stored = await district.get(`/api/posts/${id}?draft=true&depth=0`)
        const doc = (await stored.json()) as { reviewState: string; slug: string }
        expect(doc.reviewState).toBe('submitted')
        // The address: its folder, board and headline (Jason, 2026-12-02).
        expect(doc.slug).toMatch(/^school-a\/news\/picture-day/)

        await page.goto('/admin')
        const row = page.locator('#school-home li').filter({ hasText: title })
        await expect(row).toContainText('Sent for approval', { timeout: 20_000 })
        await expect(row.getByRole('link', { name: title })).toHaveAttribute(
          'href',
          `/admin/collections/posts/${id}`,
        )
      } finally {
        if (id) await district.delete(`/api/posts/${id}`)
        await district.dispose()
      }
    },
  )

  schoolTest(
    'with two boards it asks which — chosen in the folders — and files the post there',
    async ({ page, baseURL }) => {
      const district = await asDistrict(baseURL)
      const tenant = await tenantIdFor(district, SCHOOL_HOSTNAME)
      // Named for this run: a board left by a run that failed must not answer for this one.
      const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
      const athletics = `Athletics ${stamp}`
      const scores = `Scores ${stamp}`
      const folder = (
        await (
          await district.post('/api/post-folders', { data: { tenant, name: athletics } })
        ).json()
      ).doc as { id: number }
      const board = (
        await (
          await district.post('/api/post-boards', {
            data: { tenant, folder: folder.id, name: scores },
          })
        ).json()
      ).doc as { id: number }
      let postId: string | null = null
      try {
        // Two boards: none is assumed — THE BOARD COMES FIRST (Jason, 2026-12-02).
        await page.goto('/admin/new-post')
        const view = page.locator('#new-post')
        const question = view.getByRole('group', { name: 'Which board is it for?' })
        await expect(question).toBeVisible({ timeout: 20_000 })
        await expect(page.locator('#field-title')).toHaveCount(0)
        // Their own boards, by folder — named, not counted: another spec may add one — and no
        // other school.
        await expect(question.getByRole('radio', { name: new RegExp(`^${scores}`) })).toBeVisible()
        await expect(question.getByRole('radio', { name: /^News/ })).toBeVisible()
        await expect(view).not.toContainText('School B')

        // Next with nothing chosen: told, and asked again.
        await view.getByRole('button', { name: 'Next' }).click()
        await expect(view.getByText('Choose a board.')).toBeVisible({ timeout: 20_000 })
        await expectNoBlockingViolations(page, '#new-post')

        await question.getByRole('radio', { name: new RegExp(`^${scores}`) }).check()
        await view.getByRole('button', { name: 'Next' }).click()
        await expect(page).toHaveURL(new RegExp(`/posts/create\\?board=${board.id}$`), {
          timeout: 20_000,
        })
        await expect(page.locator('#field-board')).toContainText(
          `School A · ${athletics} → ${scores}`,
        )
        postId = await writeNewPost(page, { title: 'Final score', words: '3–1.', save: SEND.name })
        const stored = await district.get(`/api/posts/${postId}?draft=true&depth=0`)
        expect(((await stored.json()) as { board: number }).board).toBe(board.id)
      } finally {
        if (postId) await district.delete(`/api/posts/${postId}`)
        // Any post a failed run left on it too: a board with posts cannot be deleted.
        await district.delete(`/api/posts?where[board][equals]=${board.id}`)
        await district.delete(`/api/post-boards/${board.id}`)
        await district.delete(`/api/post-folders/${folder.id}`)
        await district.dispose()
      }
    },
  )

  schoolTest(`@a11y a new post's form, nothing saved, an error showing`, async ({ page }) => {
    await page.goto('/admin/new-post')
    await expect(page.locator('#review-status')).toContainText('Not saved yet', {
      timeout: 20_000,
    })
    await page.locator('#field-title').fill('An empty post')
    await expect(async () => {
      await page.locator('#save-controls').getByRole('button', SEND).click()
      await expect(page.getByText('Write the post before sending it.')).toBeVisible({
        timeout: 1_000,
      })
    }).toPass({ timeout: 20_000 })
    await expectNoBlockingViolations(page, '#review-status')
  })
})

adminTest.describe('a post in the approval queue — district admin', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@smoke the diff names it a post, and one click publishes it',
    async ({ page, baseURL }) => {
      const title = uniqueTitle('Book fair')
      const post = await makePost(baseURL, { title })
      const school = await schoolRequest(baseURL)
      try {
        const sent = await school.patch(`/api/posts/${post.id}?draft=true`, {
          data: { reviewState: 'submitted' },
        })
        expect(sent.ok(), await sent.text()).toBe(true)

        await page.goto('/admin/approvals')
        const item = page.getByRole('article', { name: new RegExp(title) })
        await expect(item).toContainText('New post', { timeout: 20_000 })
        await expect(item.getByRole('row', { name: /^Headline/ })).toContainText(title)
        await expect(item.getByRole('link', { name: 'Open the post' })).toHaveAttribute(
          'href',
          `/admin/collections/posts/${post.id}`,
        )
        await expectNoBlockingViolations(page, '#approvals')

        await item.getByRole('button', { name: 'Approve and publish' }).click()
        await expect(item.getByRole('status')).toContainText('Published', { timeout: 15_000 })

        const live = await post.admin.get(`/api/posts/${post.id}?depth=0`)
        const doc = (await live.json()) as { _status: string; publishedDate: string | null }
        expect(doc._status).toBe('published')
        expect(doc.publishedDate).toBeTruthy()
      } finally {
        await school.dispose()
        await dropPost(post)
      }
    },
  )
})

/**
 * The announcements screen (Jason, 2026-11-04) — Finalsite's Posts module: folders, a folder's
 * boards, a board's posts, "Create post" at the top right. Fixture posts are on School A's board.
 */
adminTest.describe('the posts screen — district admin', () => {
  adminTest.skip(credentials === null, SKIP)

  /**
   * The post toolbar (Jason, 2026-12-02), bottom right: Duplicate makes a fresh draft copy and
   * opens it; Move chooses another board of the same site, saved like any change.
   */
  adminTest('the toolbar duplicates a post, and moves it to another board', async ({ page }) => {
    // On School B, its own folder and boards: other specs count School A's boards.
    const admin = page.request
    const tenant = await tenantIdFor(admin, 'b.localhost')
    const folder = (
      await (await admin.post('/api/post-folders', { data: { tenant, name: 'Library' } })).json()
    ).doc as { id: number }
    const [from, to] = (await Promise.all(
      ['Notices', 'Reading'].map(
        async (name) =>
          (
            await (
              await admin.post('/api/post-boards', { data: { tenant, folder: folder.id, name } })
            ).json()
          ).doc,
      ),
    )) as { id: number }[]
    const title = uniqueTitle('Book swap')
    const post = (
      await (
        await admin.post('/api/posts?draft=true&depth=0', {
          data: { tenant, board: from!.id, title, visibility: 'public', _status: 'draft' },
        })
      ).json()
    ).doc as { id: number; slug: string }
    let copyId: string | null = null
    try {
      await page.goto(`/admin/collections/posts/${post.id}`)
      const toolbar = page.locator('#post-toolbar')
      await expect(toolbar).toBeVisible({ timeout: 20_000 })
      await expectNoBlockingViolations(page, '#post-toolbar')

      // Move: the site's boards by folder; choosing one changes the board, saved like any change.
      await expect(async () => {
        await toolbar.getByRole('button', { name: 'Move' }).click()
        await expect(page.getByRole('dialog', { name: 'Move this post' })).toBeVisible({
          timeout: 2_000,
        })
      }).toPass({ timeout: 20_000 })
      const dialog = page.getByRole('dialog', { name: 'Move this post' })
      await expect(dialog.getByRole('radio', { name: /where it is now/ })).toBeChecked({
        timeout: 20_000,
      })
      await expectNoBlockingViolations(page, 'dialog')
      await dialog.getByRole('radio', { name: 'Reading' }).check()
      await dialog.getByRole('button', { name: 'Move here' }).click()
      await expect(dialog).toBeHidden()
      await expect
        .poll(
          async () =>
            (
              (await (await admin.get(`/api/posts/${post.id}?draft=true&depth=0`)).json()) as {
                board: number
              }
            ).board,
          { timeout: 20_000 },
        )
        .toBe(to!.id)

      // Duplicate: a draft copy, marked a clone in its headline and address, opened.
      await toolbar.getByRole('button', { name: 'Duplicate' }).click()
      await page.waitForURL(
        (url) =>
          /\/admin\/collections\/posts\/\d+$/.test(url.pathname) &&
          !url.pathname.endsWith(`/${post.id}`),
        { timeout: 20_000 },
      )
      copyId = new URL(page.url()).pathname.split('/').pop() ?? null
      await expect(page.locator('#field-title')).toHaveValue(`${title} (clone)`, {
        timeout: 20_000,
      })
      const copy = (await (await admin.get(`/api/posts/${copyId}?draft=true&depth=0`)).json()) as {
        _status: string
        slug: string
      }
      expect(copy._status).toBe('draft')
      expect(copy.slug).toBe(`${post.slug}-clone`)
    } finally {
      if (copyId) await admin.delete(`/api/posts/${copyId}`)
      await admin.delete(`/api/posts/${post.id}`)
      for (const b of [from, to]) if (b) await admin.delete(`/api/post-boards/${b.id}`)
      await admin.delete(`/api/post-folders/${folder.id}`)
    }
  })

  /** Delete (Jason, 2026-12-02): the district deletes any post — here a live one, from its form. */
  adminTest(
    'deletes a live post from its own form, and lands on its board',
    async ({ page, baseURL }) => {
      const title = uniqueTitle('Snow day')
      const post = await makePost(baseURL, { title, published: true })
      try {
        await page.goto(`/admin/collections/posts/${post.id}`)
        await expect(page.locator('#field-title')).toHaveValue(title, { timeout: 20_000 })
        const confirm = page.getByRole('button', { name: 'Delete the post' })
        await expect(async () => {
          await page
            .locator('#post-toolbar')
            .getByRole('button', { name: `Delete “${title}”` })
            .click()
          await expect(confirm).toBeVisible({ timeout: 2_000 })
        }).toPass({ timeout: 20_000 })
        await expect(
          page.getByText(`“${title}” leaves the website now and is removed for good.`),
        ).toBeVisible()
        await confirm.click()
        await page.waitForURL(/\/admin\/collections\/posts\?board=\d+$/, { timeout: 20_000 })
        await expect(page.getByRole('row', { name: new RegExp(title) })).toHaveCount(0, {
          timeout: 20_000,
        })
        const gone = await post.admin.get(`/api/posts/${post.id}?depth=0`)
        expect(gone.status()).toBe(404)
      } finally {
        await dropPost(post)
      }
    },
  )

  adminTest(
    '@smoke All Posts lists every post; Boards opens a board beside the screen; New post starts one there',
    async ({ page, baseURL }) => {
      const title = uniqueTitle('Science fair')
      const post = await makePost(baseURL, { title })
      try {
        // All Posts (Jason, 2026-12-07): every post, newest change first, with its site and board.
        await page.goto('/admin/collections/posts')
        await expect(page.locator('#board-heading')).toHaveText('All Posts', {
          timeout: 20_000,
        })
        const listed = page.getByRole('row', { name: new RegExp(title) })
        await expect(listed).toContainText('School A')
        await expect(listed.getByRole('link', { name: 'News', exact: true })).toHaveAttribute(
          'href',
          /\/admin\/collections\/posts\?board=\d+$/,
        )
        // Posts only: no board or folder buttons on the screen.
        await expect(
          page.locator('#announcements').getByRole('button', { name: /board|folder/i }),
        ).toHaveCount(0)

        // Posts → Boards, beside the screen.
        const panel = page.locator('#site-flyout')
        const posts = page.locator('#nav-menu-posts')
        await expect(async () => {
          // The menu may be shut at this window size: open it first.
          const usable = await posts
            .click({ trial: true, timeout: 1_000 })
            .then(() => true)
            .catch(() => false)
          if (!usable)
            await page
              .getByRole('button', { name: /^(Open|Close) Menu$/ })
              .first()
              .click()
          await posts.click({ timeout: 2_000 })
          await expect(panel).toBeVisible({ timeout: 2_000 })
        }).toPass({ timeout: 20_000 })
        await panel.getByRole('button', { name: 'Boards', exact: true }).click()
        const news = panel
          .getByRole('region', { name: 'School A', exact: true })
          .getByRole('link', { name: 'News', exact: true })
        await news.click({ timeout: 20_000 })
        await expect(page.locator('#board-heading')).toHaveText('School A → News', {
          timeout: 20_000,
        })
        await expect(news).toHaveAttribute('aria-current', 'page')
        await page.keyboard.press('Escape')
        await expect(panel).toBeHidden()
        // Posts only (Jason, 2026-12-07): the board's actions are in the panel, not here.
        await expect(
          page.locator('#announcements').getByRole('button', { name: /board|folder/i }),
        ).toHaveCount(0)
        const row = page.getByRole('row', { name: new RegExp(title) })
        await expect(row).toContainText('Draft')
        await expect(row.getByRole('link', { name: title })).toHaveAttribute(
          'href',
          `/admin/collections/posts/${post.id}`,
        )

        // New post: the post's own form on this board — headline and words together, nothing
        // saved yet (Jason, 2026-12-02).
        await followLink(
          page,
          page.locator('#create-post'),
          /^\/admin\/collections\/posts\/create$/,
        )
        await expect(page.locator('#field-board')).toContainText('School A · School A → News', {
          timeout: 20_000,
        })
        await expect(page.locator('#field-title')).toBeEditable()
        await expect(page.locator('[contenteditable="true"]')).toHaveCount(1, { timeout: 20_000 })
      } finally {
        await dropPost(post)
      }
    },
  )
})

schoolTest.describe('the posts screen — school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest(
    'shows their board in their words, with no other school',
    async ({ page, baseURL }) => {
      const title = uniqueTitle('Spirit week')
      const post = await makePost(baseURL, { title })
      try {
        // Named, not assumed: another test briefly gives School A a second board.
        await page.goto(`/admin/collections/posts?board=${await newsBoardOf(page.request)}`)
        await expect(page.locator('#board-heading')).toHaveText('School A → News', {
          timeout: 20_000,
        })
        // `04` §2.1: no "draft", no "publish".
        await expect(page.getByRole('row', { name: new RegExp(title) })).toContainText(
          'Not sent yet',
        )
        await expect(page.locator('#announcements table')).not.toContainText(/draft|publish/i)
      } finally {
        await dropPost(post)
      }
    },
  )

  /**
   * Delete (Jason, 2026-12-02): a school manager deletes their own post that was never live, from
   * the board's list, after confirming; a live one offers no Delete — that is the district's.
   */
  schoolTest(
    '@a11y deletes their own never-live post from the board; a live post offers no Delete',
    async ({ page, baseURL }) => {
      const draftTitle = uniqueTitle('Bake sale')
      const liveTitle = uniqueTitle('Field trip')
      const draft = await makePost(baseURL, { title: draftTitle })
      const live = await makePost(baseURL, { title: liveTitle, published: true })
      try {
        await page.goto(`/admin/collections/posts?board=${await newsBoardOf(page.request)}`)
        const draftRow = page.getByRole('row', { name: new RegExp(draftTitle) })
        await expect(draftRow).toBeVisible({ timeout: 20_000 })
        const liveRow = page.getByRole('row', { name: new RegExp(liveTitle) })
        await expect(liveRow).toBeVisible()
        await expect(liveRow.getByRole('button', { name: /^Delete/ })).toHaveCount(0)

        const confirm = page.getByRole('button', { name: 'Delete the post' })
        await expect(async () => {
          await draftRow.getByRole('button', { name: `Delete “${draftTitle}”` }).click()
          await expect(confirm).toBeVisible({ timeout: 2_000 })
        }).toPass({ timeout: 20_000 })
        await expect(page.getByText(`“${draftTitle}” is removed for good.`)).toBeVisible()
        await expectNoBlockingViolations(page, 'h1')
        await confirm.click()
        await expect(draftRow).toHaveCount(0, { timeout: 20_000 })
        const gone = await draft.admin.get(`/api/posts/${draft.id}?draft=true&depth=0`)
        expect(gone.status()).toBe(404)
      } finally {
        await dropPost(draft)
        await dropPost(live)
      }
    },
  )

  schoolTest('another school’s board in the address opens nothing', async ({ page, baseURL }) => {
    // School B's board, looked up as the district: the manager cannot read it to find it.
    const admin = await asDistrict(baseURL)
    const tenantB = await tenantIdFor(admin, 'b.localhost')
    const boards = await admin.get(
      `/api/post-boards?where[tenant][equals]=${tenantB}&limit=1&depth=0`,
    )
    const [boardB] = (await boards.json()).docs as { id: number }[]
    await admin.dispose()
    expect(boardB, 'the seed gives School B a board').toBeDefined()

    // An old "Create post" address goes on to New announcement, which refuses the board in words.
    await page.goto(`/admin/collections/posts?board=${boardB!.id}&new=1`)
    await expect(page).toHaveURL(new RegExp(`/admin/new-post\\?board=${boardB!.id}$`), {
      timeout: 20_000,
    })
    await expect(page.locator('#new-post')).toContainText('That board can’t be opened', {
      timeout: 20_000,
    })
    await expect(page.locator('#field-title')).toHaveCount(0)

    await page.goto(`/admin/collections/posts?board=${boardB!.id}`)
    await expect(page.locator('#board-heading')).toHaveText('That board can’t be opened', {
      timeout: 20_000,
    })
    await expect(page.locator('#announcements table')).toHaveCount(0)
  })
})
