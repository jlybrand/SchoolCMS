import AxeBuilder from '@axe-core/playwright'
import { expect, request as playwrightRequest, type Page } from '@playwright/test'

import { ADMIN_STORAGE_STATE, adminCredentials, adminTest } from './support/admin-session'
import { deletePage, makePage, uniqueTitle } from './support/fixture-pages'
import { dropPost, makePost } from './support/fixture-posts'
import { SCHOOL_HOSTNAME, schoolTest, tenantIdFor } from './support/school-session'

/**
 * The side navigation, district and school managers (Jason, 2026-11-13; scope settled and
 * extended 2026-11-18): a short menu of actions, Payload's collection groups folded under
 * "Everything else", and a panel beside the menu that drills down in place — Pages: a site → its
 * pages (a school manager starts on their school's); Posts: every board → its posts on the Posts screen, the panel beside them; Events: every
 * calendar; Files: every folder → its files. Built, then locked here (CLAUDE.md: admin views are not test-first).
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'
const BLOCKING = ['critical', 'serious']

const blockingViolations = async (page: Page) => {
  // Once the slide-out has finished sliding: a contrast read mid-animation sees in-between
  // colors (seen 2026-12-11, flaky color-contrast on the flyout).
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        // Not a spinner's endless loop, which would never finish.
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        // One cancelled as its element goes (a toast) is over too.
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  )
  return (
    await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  ).violations
    .filter((v) => BLOCKING.includes(v.impact ?? ''))
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)
}

const smallestText = (page: Page, selector: string) =>
  page
    .locator(selector)
    .locator('p, a, span, li, button, label')
    .evaluateAll((els) =>
      els
        .filter((el) => (el as HTMLElement).offsetParent !== null && el.textContent?.trim())
        .map((el) => parseFloat(getComputedStyle(el).fontSize)),
    )
    .then((sizes) => Math.min(...sizes))

/**
 * Payload remembers per user whether the side navigation was left open, and other specs flip it:
 * open it until the menu can really be clicked.
 */
const showNav = async (page: Page) => {
  const pages = page.locator('#nav-menu-pages')
  await expect(async () => {
    const usable = await pages
      .click({ trial: true, timeout: 1_000 })
      .then(() => true)
      .catch(() => false)
    if (!usable)
      await page
        .getByRole('button', { name: /^(Open|Close) Menu$/ })
        .first()
        .click()
    await pages.click({ trial: true, timeout: 1_000 })
  }).toPass({ timeout: 20_000 })
}

adminTest.describe('the district’s side navigation', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest('a short menu, and nothing left over (Jason, 2026-12-16)', async ({ page }) => {
    await page.goto('/admin')
    await showNav(page)
    await expect(page.locator('#action-menu > li')).toHaveText([
      'Approvals',
      'Pages',
      'Posts',
      'Events',
      'Files',
      'Alerts',
      'Meetings',
      'Staff',
      'Site settings',
      'Administration',
    ])
    await expect(page.locator('#nav-approvals')).toHaveAttribute('href', '/admin/approvals')
    await expect(page.locator('#nav-file-library')).toHaveAttribute('aria-controls', 'site-flyout')
    // Every list has its place in the menu, so there is no "Everything else", nor Payload's groups.
    await expect(page.locator('#nav-everything-else')).toHaveCount(0)
    await expect(page.locator('aside.nav .nav-group')).toHaveCount(0)
    expect(await blockingViolations(page)).toEqual([])
  })

  adminTest(
    '@a11y Staff and Meetings: what the menu’s old lists held, each with a way back',
    async ({ page }) => {
      adminTest.setTimeout(120_000)
      const trail = page.locator('.step-nav')
      await page.goto('/admin')
      await showNav(page)
      await page.locator('#nav-menu-staff').click()
      const staff = page.locator('#staff')
      await expect(staff.getByRole('heading', { level: 1 })).toHaveText('Staff', {
        timeout: 20_000,
      })
      await expect(page).toHaveTitle(/\S/)
      expect(await blockingViolations(page)).toEqual([])
      for (const [card, address] of [
        ['Staff members', /\/collections\/people(\?|$)/],
        ['Staff groups', /\/collections\/staff-groups(\?|$)/],
      ] as const) {
        await staff.getByRole('link', { name: new RegExp(`^${card}`) }).click()
        await expect(page).toHaveURL(address, { timeout: 20_000 })
        await expect(trail).toContainText(card, { timeout: 20_000 })
        await page.locator('#all-settings').click()
        await expect(staff).toBeVisible({ timeout: 20_000 })
      }
      // School leaders are one list a site: it asks whose.
      await staff.getByRole('link', { name: /^School leaders/ }).click()
      await expect(page).toHaveURL(/choose-site\?for=leaders$/, { timeout: 20_000 })

      // Meetings: a school's, with where its agenda stands; the old list's address comes here.
      const tenant = await tenantIdFor(page.request, 'b.localhost')
      const yesterday = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10)
      const made = await page.request.post('/api/meetings?depth=0', {
        data: { tenant, type: 'pta', date: `${yesterday}T12:00:00.000Z` },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const { id } = ((await made.json()) as { doc: { id: number } }).doc
      let papers: string | null = null
      try {
        await page.goto('/admin/collections/meetings')
        await expect(page).toHaveURL(/\/admin\/all-meetings$/, { timeout: 20_000 })
        const screen = page.locator('#all-meetings')
        const day = new Intl.DateTimeFormat('en-US', {
          dateStyle: 'long',
          timeZone: 'America/New_York',
        }).format(new Date(`${yesterday}T12:00:00.000Z`))
        const row = screen.getByRole('row', { name: new RegExp(`${day}.*School B.*PTA`) })
        await expect(row.getByRole('cell').nth(2)).toHaveText('Not yet')
        await expect(page).toHaveTitle(/\S/)
        expect(await blockingViolations(page)).toEqual([])
        expect(await smallestText(page, '#all-meetings')).toBeGreaterThanOrEqual(16)
        await row.getByRole('link').click()
        await expect(page).toHaveURL(/\/collections\/meeting-papers\/\d+$/, { timeout: 30_000 })
        papers = page.url().match(/(\d+)$/)![1]!
        await expect(page.locator('#all-settings')).toHaveText('All meetings')
        await page.locator('#all-settings').click()
        await expect(screen).toBeVisible({ timeout: 20_000 })
      } finally {
        if (papers) await page.request.delete(`/api/meeting-papers/${papers}?overrideLock=true`)
        await page.request.delete(`/api/meetings/${id}?overrideLock=true`)
      }
    },
  )

  adminTest(
    `@a11y Pages → choose a site → its pages, collapsed; add, move and find one there`,
    async ({ page, baseURL }) => {
      // One page taken through everything the panel does, axe at each step.
      adminTest.setTimeout(90_000)
      const parent = await makePage(baseURL, { title: uniqueTitle('Families') })
      let created: number | null = null
      try {
        await page.goto('/admin')
        await showNav(page)
        expect(await smallestText(page, '#action-menu')).toBeGreaterThanOrEqual(16)

        // Pages slides out "Choose a site" beside the menu (Jason, 2026-11-18).
        const pagesButton = page.locator('#nav-menu-pages')
        await expect(pagesButton).toHaveAttribute('aria-expanded', 'false')
        await pagesButton.click()
        await expect(pagesButton).toHaveAttribute('aria-expanded', 'true')
        const panel = page.locator('#site-flyout')
        await expect(page.getByRole('region', { name: 'Choose a site' })).toBeVisible()
        await expect(panel.getByRole('heading', { name: 'Choose a site' })).toBeFocused()
        await expect(panel).toContainText('for Pages')
        // The district first, then the schools.
        await expect(panel.locator('li').first()).toHaveText('DD2 District')
        expect(await blockingViolations(page)).toEqual([])
        expect(await smallestText(page, '#site-flyout')).toBeGreaterThanOrEqual(16)
        // Escape shuts it and gives focus back; it opens again for the choice.
        await page.keyboard.press('Escape')
        await expect(panel).toBeHidden()
        await expect(pagesButton).toBeFocused()
        await pagesButton.click()

        // A site: its pages REPLACE the sites in the panel (Jason, 2026-11-18).
        const tenant = await tenantIdFor(parent.admin, SCHOOL_HOSTNAME)
        await panel.getByRole('button', { name: 'School A', exact: true }).click()
        await expect(panel.getByRole('heading', { name: 'Pages — School A' })).toBeFocused()
        await expect(page.getByRole('region', { name: 'Pages — School A' })).toBeVisible()
        await expect(panel.getByRole('button', { name: 'School B', exact: true })).toHaveCount(0)
        const inPanel = panel.getByRole('link', { name: new RegExp(`^${parent.title}`) })
        await expect(inPanel).toContainText('Not live yet', { timeout: 20_000 })
        expect(await blockingViolations(page)).toEqual([])
        expect(await smallestText(page, '#site-flyout')).toBeGreaterThanOrEqual(16)
        // Back a level, and in again.
        await panel.getByRole('button', { name: 'All sites' }).click()
        await expect(panel.getByRole('heading', { name: 'Choose a site' })).toBeFocused()
        await panel.getByRole('button', { name: 'School A', exact: true }).click()

        // A page opens its form, and the panel STAYS beside it, the page marked (Jason, 2026-12-16).
        const link = panel.getByRole('link', { name: new RegExp(`^${parent.title}`) })
        await link.click()
        await expect(page).toHaveURL(new RegExp(`/admin/collections/pages/${parent.id}$`), {
          timeout: 20_000,
        })
        await expect(panel.getByRole('heading', { name: 'Pages — School A' })).toBeVisible()
        await expect(link).toHaveAttribute('aria-current', 'page', { timeout: 20_000 })

        // Beside the form, not over it: the first button of the bar at the bottom can be reached.
        await page
          .locator('#page-toolbar')
          .getByRole('link', { name: 'History' })
          .click({ trial: true })

        // Its ⋯: a child page, added under it.
        const more = panel.getByRole('button', { name: `Page ${parent.title}: actions` })
        await more.click()
        const dialog = page.getByRole('dialog')
        await expect(dialog).toContainText('School A · Not live yet')
        expect(await blockingViolations(page)).toEqual([])
        // Escape shuts the dialog only, and gives focus back.
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(more).toBeFocused()
        await more.click()
        await dialog.getByRole('button', { name: 'Add a child page' }).click()
        await dialog.getByRole('button', { name: 'Create the page' }).click()
        await expect(dialog.getByRole('alert')).toHaveText('Give the page a title.')
        const childTitle = uniqueTitle('Field trips')
        await dialog.getByLabel('What is this page called?').fill(childTitle)
        await dialog.getByRole('button', { name: 'Create the page' }).click()
        await expect(page).toHaveURL(
          (url) =>
            /\/admin\/collections\/pages\/\d+$/.test(url.pathname) &&
            !url.pathname.endsWith(`/${parent.id}`),
          { timeout: 20_000 },
        )
        created = Number(page.url().match(/pages\/(\d+)/)![1])
        const stored = async () =>
          (await (await parent.admin.get(`/api/pages/${created}?draft=true&depth=0`)).json()) as {
            title: string
            parent: number | null
            tenant: number
          }
        expect(await stored()).toMatchObject({ title: childTitle, parent: parent.id, tenant })

        // Listed under its parent, which is open; the arrow shuts and opens it, by keyboard too.
        const child = panel.getByRole('link', { name: new RegExp(`^${childTitle}`) })
        await expect(child).toHaveAttribute('aria-current', 'page', { timeout: 20_000 })
        const arrow = panel.getByRole('button', { name: `Child pages of ${parent.title}` })
        await expect(arrow).toHaveAttribute('aria-expanded', 'true')
        expect(await blockingViolations(page)).toEqual([])
        await arrow.press('Enter')
        await expect(arrow).toHaveAttribute('aria-expanded', 'false')
        await expect(child).toHaveCount(0)
        await arrow.press('Enter')

        // A page with child pages is not deleted from under them.
        await more.click()
        await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
        await expect(dialog).toContainText('has 1 child page. Move or delete it first')
        await dialog.getByRole('button', { name: 'Close' }).click()

        // Moved to the top level.
        await panel.getByRole('button', { name: `Page ${childTitle}: actions` }).click()
        await dialog.getByRole('button', { name: 'Move', exact: true }).click()
        await dialog.getByLabel('Put it under').selectOption({ label: 'Top level' })
        expect(await blockingViolations(page)).toEqual([])
        await dialog.getByRole('button', { name: 'Move the page' }).click()
        await expect(dialog).toBeHidden({ timeout: 20_000 })
        await expect(arrow).toHaveCount(0, { timeout: 20_000 })
        expect((await stored()).parent).toBeNull()

        // "Page settings" opens them on the page's form.
        await panel.getByRole('button', { name: `Page ${parent.title}: actions` }).click()
        await dialog.getByRole('link', { name: 'Page settings' }).click()
        await expect(page.getByRole('dialog', { name: 'Page settings' })).toBeVisible({
          timeout: 20_000,
        })
        await expect(page).toHaveURL(new RegExp(`/admin/collections/pages/${parent.id}$`))
        // The panel steps aside: it would cover the settings' start side.
        await expect(panel).toBeHidden()
        // Escape shuts the settings only; the panel is still there behind them.
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog', { name: 'Page settings' })).toBeHidden()
        await expect(panel).toBeVisible()

        // So does it for Payload's own drawers: it covered Add Section (Jason, 2026-12-16).
        await page.getByRole('button', { name: 'Add Section' }).click()
        const sections = page.locator('.drawer--is-open')
        await expect(sections).toBeVisible({ timeout: 20_000 })
        await expect(panel).toBeHidden()
        expect(await blockingViolations(page)).toEqual([])
        await page.keyboard.press('Escape')
        await expect(sections).toHaveCount(0)
        await expect(panel).toBeVisible()

        // Hidden, and brought back by the tab at its edge (Jason, 2026-12-16): straight to its site.
        await panel.getByRole('button', { name: 'Hide' }).click()
        await expect(panel).toBeHidden()
        const show = page.getByRole('button', { name: 'Show Pages' })
        await expect(show).toBeFocused()
        expect(await blockingViolations(page)).toEqual([])
        await expect(show).toHaveCSS('font-size', '16px')
        // At the menu's edge, in the screen's margin: it covers none of the page's form.
        const tab = (await show.boundingBox())!
        const menu = (await page.locator('aside.nav').boundingBox())!
        expect(Math.abs(tab.x - (menu.x + menu.width))).toBeLessThanOrEqual(1)
        const heading = (await page.getByRole('heading', { level: 1 }).boundingBox())!
        expect(tab.x + tab.width).toBeLessThanOrEqual(heading.x)
        await show.click()
        await expect(panel).toBeVisible()
        await expect(show).toHaveCount(0)
        await expect(link).toHaveAttribute('aria-current', 'page', { timeout: 20_000 })
        // Escape hides it too, and the menu opens it as before.
        await page.keyboard.press('Escape')
        await expect(show).toBeFocused()
        await page.reload()
        await showNav(page)
        await page.locator('#nav-menu-pages').click()
        await expect(link).toHaveAttribute('aria-current', 'page', { timeout: 20_000 })
      } finally {
        if (created !== null) await deletePage(parent.admin, created)
        await deletePage(parent.admin, parent.id)
        await parent.admin.dispose()
      }
    },
  )

  adminTest(
    `@a11y Files opens on All Files and Folders; Folders lists every folder, by site`,
    async ({ page }) => {
      const tenant = await tenantIdFor(page.request, SCHOOL_HOSTNAME)
      const name = uniqueTitle('Menus')
      const made = await page.request.post('/api/resource-folders?depth=0', {
        data: { tenant, name },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const folderId = ((await made.json()) as { doc: { id: number } }).doc.id
      try {
        await page.goto('/admin')
        await showNav(page)
        const files = page.locator('#nav-file-library')
        await files.click()
        await expect(files).toHaveAttribute('aria-expanded', 'true')
        const panel = page.locator('#site-flyout')
        await expect(panel.getByRole('heading', { level: 2, name: 'Files' })).toBeFocused()
        // Two ways in (Jason, 2026-12-07, as Posts): All Files, and Folders.
        await expect(panel.getByRole('link', { name: 'All Files', exact: true })).toHaveAttribute(
          'href',
          '/admin/file-library',
        )
        await panel.getByRole('button', { name: 'Folders', exact: true }).click()
        await expect(panel.getByRole('heading', { level: 2, name: 'Folders' })).toBeFocused()
        // No site to click through first (Jason, 2026-11-18): the folders, under their sites, each
        // a link to its files with a ⋯ beside it.
        await expect(panel.getByRole('button', { name: 'School A', exact: true })).toHaveCount(0)
        const schoolA = panel.getByRole('region', { name: 'School A', exact: true })
        await expect(schoolA.getByRole('link', { name, exact: true })).toHaveAttribute(
          'href',
          `/admin/file-library?folder=${folderId}`,
          { timeout: 20_000 },
        )
        await expect(schoolA.getByRole('button', { name: `Folder ${name}: actions` })).toBeVisible()
        // Each site its own ⋯, whose Add a folder puts one at its top (Jason, 2026-12-07).
        await expect(schoolA.getByRole('button', { name: 'Site School A: actions' })).toBeVisible()
        expect(await blockingViolations(page)).toEqual([])
        expect(await smallestText(page, '#site-flyout')).toBeGreaterThanOrEqual(16)
        await page.keyboard.press('Escape')
        await expect(files).toBeFocused()
      } finally {
        await page.request.delete(`/api/resource-folders/${folderId}`)
      }
    },
  )

  adminTest(
    `@a11y Posts opens on All Posts and Boards; Boards lists every board, by site; a board, on its posts`,
    async ({ page, baseURL }) => {
      const title = uniqueTitle('Picture day')
      const post = await makePost(baseURL, { title })
      try {
        await page.goto('/admin')
        await showNav(page)
        const button = page.locator('#nav-menu-posts')
        await button.click()
        await expect(button).toHaveAttribute('aria-expanded', 'true')
        const panel = page.locator('#site-flyout')
        await expect(panel.getByRole('heading', { level: 2, name: 'Posts' })).toBeFocused()
        // Two ways in (Jason, 2026-12-07): All Posts, and Boards.
        await expect(panel.getByRole('link', { name: 'All Posts', exact: true })).toHaveAttribute(
          'href',
          '/admin/collections/posts',
        )
        await panel.getByRole('button', { name: 'Boards', exact: true }).click()
        await expect(panel.getByRole('heading', { level: 2, name: 'Boards' })).toBeFocused()
        // Every site's boards, the district first (Jason, 2026-11-18: "a drawer with all boards").
        await expect(panel.locator('h3').first()).toHaveText('DD2 District', {
          timeout: 20_000,
        })
        for (const site of ['School A', 'School B'])
          await expect(
            panel
              .getByRole('region', { name: site, exact: true })
              .getByRole('link', { name: 'News', exact: true }),
          ).toBeVisible()
        expect(await blockingViolations(page)).toEqual([])
        expect(await smallestText(page, '#site-flyout')).toBeGreaterThanOrEqual(16)

        // Folders and boards are managed here: Add a folder, and a ⋯ on each folder and board.
        await expect(panel.getByRole('button', { name: 'Add a folder', exact: true })).toBeVisible()
        await expect(
          panel
            .getByRole('region', { name: 'School A', exact: true })
            .getByRole('button', { name: 'Board News: actions' }),
        ).toBeVisible()

        // A board: its posts on the Posts screen, and the panel STAYS beside them with the board
        // marked (Jason, 2026-12-03: "keep the folders and boards visible").
        const news = panel
          .getByRole('region', { name: 'School A', exact: true })
          .getByRole('link', { name: 'News', exact: true })
        await news.click()
        await expect(page).toHaveURL(/\/admin\/collections\/posts\?board=\d+(&|$)/, {
          timeout: 20_000,
        })
        await expect(page.locator('#board-heading')).toHaveText('School A → News')
        await expect(panel).toBeVisible()
        await expect(news).toHaveAttribute('aria-current', 'page')
        // Focus is back where it was: on the chosen board.
        await expect(news).toBeFocused()
        await expect(panel.locator('h3').first()).toHaveText('DD2 District')
        // Beside the screen, not over it: the posts start where the panel ends.
        const [panelBox, listBox] = [
          await panel.boundingBox(),
          await page.locator('#announcements').boundingBox(),
        ]
        expect(listBox!.x).toBeGreaterThanOrEqual(panelBox!.x + panelBox!.width - 1)
        // A click on the screen keeps it; the post is in the list.
        await page.locator('#board-heading').click()
        await expect(panel).toBeVisible()
        await expect(page.locator('#announcements tbody')).toContainText(title)
        expect(await blockingViolations(page)).toEqual([])

        // Another board: the panel stays, the mark moves.
        const otherNews = panel
          .getByRole('region', { name: 'School B', exact: true })
          .getByRole('link', { name: 'News', exact: true })
        await otherNews.click()
        await expect(page.locator('#board-heading')).toHaveText('School B → News', {
          timeout: 20_000,
        })
        await expect(otherNews).toHaveAttribute('aria-current', 'page')
        await expect(news).not.toHaveAttribute('aria-current', 'page')

        // Opening a post leaves the Posts screen, and the panel shuts.
        await news.click()
        await expect(page.locator('#board-heading')).toHaveText('School A → News', {
          timeout: 20_000,
        })
        await page.locator('#announcements tbody').getByRole('link', { name: title }).click()
        await expect(page).toHaveURL(new RegExp(`/admin/collections/posts/${post.id}`), {
          timeout: 20_000,
        })
        await expect(panel).toBeHidden()
        await expect(button).toHaveAttribute('aria-current', 'page')
      } finally {
        await dropPost(post)
      }
    },
  )

  adminTest(
    `@a11y Administration: every district setting on one screen, each with a way back (Jason, 2026-12-16)`,
    async ({ page }) => {
      adminTest.setTimeout(120_000)
      await page.goto('/admin')
      await showNav(page)
      const item = page.locator('#nav-menu-administration')
      await item.click()
      await expect(page).toHaveURL(/\/admin\/administration$/, { timeout: 20_000 })
      const screen = page.locator('#administration')
      await expect(screen.getByRole('heading', { level: 1 })).toHaveText('Administration')
      await expect(item).toHaveAttribute('aria-current', 'page')
      await expect(screen.getByRole('heading', { level: 2 })).toHaveText([
        'People',
        'Sites',
        'Languages',
        'Posts',
        'Meetings',
        'State requirements',
        'Records',
      ])
      await expect(page.locator('#all-settings')).toHaveCount(0)
      await expect(page).toHaveTitle(/\S/)
      expect(await blockingViolations(page)).toEqual([])
      expect(await smallestText(page, '#administration')).toBeGreaterThanOrEqual(16)

      const trail = page.locator('.step-nav')
      for (const [name, address] of [
        ['Users', /\/admin\/collections\/users(\?|$)/],
        ['Sites', /\/admin\/collections\/tenants(\?|$)/],
        ['Languages', /\/admin\/globals\/languages$/],
        ['Translations', /\/admin\/translations$/],
        ['Words to keep in English', /\/admin\/collections\/glossary-terms(\?|$)/],
        ['Post tags', /\/admin\/collections\/post-tags(\?|$)/],
        ['Meeting reminders', /\/admin\/globals\/meeting-reminders$/],
        ['Meeting types', /\/admin\/collections\/meeting-types(\?|$)/],
        ['Activity log', /\/admin\/collections\/audit-events(\?|$)/],
      ] as const) {
        await screen.getByRole('link', { name: new RegExp(`^${name}`) }).click()
        await expect(page).toHaveURL(address, { timeout: 20_000 })
        await expect(
          page.getByRole('heading', { level: 1, name: new RegExp(`^${name}`) }),
        ).toBeVisible({
          timeout: 20_000,
        })
        await expect(trail).toContainText('Administration')
        await expect(trail).toContainText(name)
        // Back to them all, to choose the next.
        await page.locator('#all-settings').click()
        await expect(screen).toBeVisible({ timeout: 20_000 })
      }

      // One person: the way back is there too, and gone on a screen that is not a setting.
      await screen.getByRole('link', { name: /^Users/ }).click()
      await page.locator('tbody tr a').first().click()
      await expect(page).toHaveURL(/\/admin\/collections\/users\/\d+$/, { timeout: 20_000 })
      await expect(trail).toContainText('Administration')
      await expect(page.locator('#all-settings')).toBeVisible()
      await page.locator('#nav-approvals').click()
      await expect(page).toHaveURL(/\/admin\/approvals$/, { timeout: 20_000 })
      await expect(page.locator('#all-settings')).toHaveCount(0)
      await expect(page.locator('.app-header')).not.toContainText('Administration')
    },
  )

  adminTest('on a phone, the page chosen shows, not the list over it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/admin')
    const pages = page.locator('#nav-menu-pages')
    // The menu button a phone has is the header's.
    await expect(async () => {
      if (
        !(await pages.click({ trial: true, timeout: 1_000 }).then(
          () => true,
          () => false,
        ))
      )
        await page.locator('.app-header__mobile-nav-toggler').click({ timeout: 2_000 })
      await pages.click({ trial: true, timeout: 1_000 })
    }).toPass({ timeout: 20_000 })
    await pages.click()
    const panel = page.locator('#site-flyout')
    await panel.getByRole('button', { name: 'School A', exact: true }).click()
    await panel.getByRole('link', { name: /^About Our School/ }).click()
    await expect(page).toHaveURL(/\/admin\/collections\/pages\/\d+$/, { timeout: 20_000 })
    await expect(panel).toBeHidden()
    await expect(page.locator('#field-title, .doc-header__title').first()).toBeVisible()
  })

  adminTest(`@a11y Events opens on every calendar, by site`, async ({ page }) => {
    await page.goto('/admin')
    await showNav(page)
    const button = page.locator('#nav-menu-events')
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    const panel = page.locator('#site-flyout')
    await expect(panel.getByRole('heading', { level: 2, name: 'Events' })).toBeFocused()
    // Every site's calendars, the district first (Jason, 2026-11-18: "all calendars too").
    await expect(panel.locator('h3').first()).toHaveText('DD2 District', { timeout: 20_000 })
    await expect(panel.getByRole('link', { name: 'Add an event' })).toHaveAttribute(
      'href',
      '/admin/collections/events/create',
    )
    await expect(panel.getByRole('link', { name: 'Manage calendars' })).toHaveAttribute(
      'href',
      '/admin/collections/calendars',
    )
    // Each site's main calendar is named after it.
    const main = panel
      .getByRole('region', { name: 'School B', exact: true })
      .getByRole('link', { name: /^School B Main calendar$/ })
    await expect(main).toBeVisible()
    expect(await blockingViolations(page)).toEqual([])
    expect(await smallestText(page, '#site-flyout')).toBeGreaterThanOrEqual(16)
    await main.click()
    await expect(page).toHaveURL(
      /\/admin\/collections\/events\?where%5Bcalendar%5D%5Bequals%5D=\d+/,
      {
        timeout: 20_000,
      },
    )
    await expect(panel).toBeHidden()
    await expect(button).toHaveAttribute('aria-current', 'page')
  })
})

schoolTest.describe('a school manager’s side navigation — the same workflow', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('Administration is the district’s: sent home', async ({ page }) => {
    await page.goto('/admin/administration')
    await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 })
  })

  schoolTest('their menu, and nothing else', async ({ page }) => {
    await page.goto('/admin')
    await expect(page.locator('#nav-school')).toBeAttached({ timeout: 20_000 })
    await showNav(page)
    // The district's, less what is the district's (Jason, 2026-11-18).
    await expect(page.locator('#action-menu > li')).toHaveText([
      'Pages',
      'Posts',
      'Events',
      'Files',
    ])
    await expect(page.locator('#nav-approvals')).toHaveCount(0)
    // No "Everything else" (Jason, 2026-12-01): it only repeated the menu, and Folders, which
    // Files reaches.
    await expect(page.locator('#nav-everything-else')).toHaveCount(0)
    await expect(page.locator('#nav-pages')).toHaveCount(0)
    expect(await smallestText(page, '#action-menu')).toBeGreaterThanOrEqual(16)
  })

  schoolTest(
    `@a11y Pages opens straight on their school’s pages; Posts and Events on theirs`,
    async ({ page }) => {
      await page.goto('/admin')
      await showNav(page)
      const panel = page.locator('#site-flyout')

      // One school: no site to choose.
      await page.locator('#nav-menu-pages').click()
      await expect(panel.getByRole('heading', { name: 'Pages — School A' })).toBeFocused()
      await expect(panel.getByRole('button', { name: 'All sites' })).toHaveCount(0)
      await expect(panel.locator('li a').first()).toBeVisible({ timeout: 20_000 })
      // Their ⋯ adds a child page and nothing else (Jason, 2026-12-16); none on the front page.
      const dialog = page.getByRole('dialog')
      await expect(panel.getByRole('button', { name: 'Page Home: actions' })).toHaveCount(0)
      await panel.getByRole('button', { name: 'Page About Our School: actions' }).click()
      await expect(dialog.getByRole('listitem')).toHaveText(['Add a child page'])
      await dialog.getByRole('button', { name: 'Add a child page' }).click()
      await expect(
        dialog.getByRole('heading', { name: 'Add a page under “About Our School”' }),
      ).toBeVisible()
      expect(await blockingViolations(page)).toEqual([])
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      // "Add a page" is the new-page task.
      await expect(panel.getByRole('link', { name: 'Add a page' })).toHaveAttribute(
        'href',
        '/admin/new-page',
      )
      expect(await blockingViolations(page)).toEqual([])
      expect(await smallestText(page, '#site-flyout')).toBeGreaterThanOrEqual(16)
      await page.keyboard.press('Escape')

      // Their boards, and only theirs.
      await page.locator('#nav-menu-posts').click()
      await expect(panel.getByRole('heading', { level: 2, name: 'Posts' })).toBeFocused()
      await panel.getByRole('button', { name: 'Boards', exact: true }).click()
      const news = panel
        .getByRole('region', { name: 'School A', exact: true })
        .getByRole('link', { name: 'News', exact: true })
      await expect(news).toBeVisible({ timeout: 20_000 })
      await expect(panel.getByRole('region', { name: 'School B', exact: true })).toHaveCount(0)
      expect(await blockingViolations(page)).toEqual([])
      // Folders and boards are the district's: no Add a folder, no folder ⋯.
      await expect(panel.getByRole('button', { name: 'Add a folder' })).toHaveCount(0)
      await expect(panel.getByRole('button', { name: /^Folder .*: actions$/ })).toHaveCount(0)
      // A board: its posts on the Posts screen, the panel beside them.
      await news.click()
      await expect(page).toHaveURL(/\/admin\/collections\/posts\?board=\d+(&|$)/, {
        timeout: 20_000,
      })
      await expect(news).toHaveAttribute('aria-current', 'page')
      expect(await blockingViolations(page)).toEqual([])
      // Escape shuts it.
      await page.keyboard.press('Escape')
      await expect(panel).toBeHidden()

      // Their calendars, and only theirs; "Add an event" is their task screen.
      await showNav(page)
      await page.locator('#nav-menu-events').click()
      await expect(panel.getByRole('heading', { level: 2, name: 'Events' })).toBeFocused()
      await expect(
        panel
          .getByRole('region', { name: 'School A', exact: true })
          .getByRole('link', { name: /^School A Main calendar$/ }),
      ).toBeVisible({ timeout: 20_000 })
      await expect(panel.getByRole('region', { name: 'School B', exact: true })).toHaveCount(0)
      await expect(panel.getByRole('link', { name: 'Add an event' })).toHaveAttribute(
        'href',
        '/admin/new-event',
      )
      expect(await blockingViolations(page)).toEqual([])
    },
  )

  schoolTest(
    `@a11y an imported calendar, chosen, says it is a feed; never offered to add to`,
    async ({ page, baseURL }) => {
      const admin = await playwrightRequest.newContext({
        ...(baseURL ? { baseURL } : {}),
        storageState: ADMIN_STORAGE_STATE,
      })
      const tenant = await tenantIdFor(admin, SCHOOL_HOSTNAME)
      const name = uniqueTitle('Athletics')
      const made = await admin.post('/api/calendars?depth=0', {
        data: {
          tenant,
          name,
          source: 'feed',
          feedUrl: 'https://calendar.google.com/calendar/ical/e2e/public/basic.ics',
        },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const calendar = ((await made.json()) as { doc: { id: number } }).doc.id
      const NOTE =
        'This calendar is a feed from Google Calendar. Its events are added there, not here.'
      try {
        // In the panel: listed, with no note there (Jason, 2026-11-18) — chosen, a dialog says so.
        await page.goto('/admin')
        await showNav(page)
        await page.locator('#nav-menu-events').click()
        const panel = page.locator('#site-flyout')
        const choice = panel.getByRole('button', { name, exact: true })
        await expect(choice).toBeVisible({ timeout: 20_000 })
        await expect(panel).not.toContainText(NOTE)
        await choice.click()
        const dialog = page.getByRole('dialog', { name })
        await expect(dialog).toContainText(NOTE)
        await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused()
        expect(await blockingViolations(page)).toEqual([])
        // Escape closes the dialog only; focus goes back to the calendar, the panel stays.
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(choice).toBeFocused()
        await expect(panel).toBeVisible()
        // Its events are a link away.
        await choice.click()
        await dialog.getByRole('link', { name: 'See its events' }).click()
        await expect(page).toHaveURL(
          new RegExp(`/admin/collections/events\\?where%5Bcalendar%5D%5Bequals%5D=${calendar}`),
          { timeout: 20_000 },
        )
        await expect(panel).toBeHidden()

        // On "Add an event": named with the same line, and not a choice.
        await page.goto('/admin/new-event')
        await expect(page.getByRole('heading', { level: 1, name: 'Add an event' })).toBeVisible({
          timeout: 20_000,
        })
        await expect(page.locator('#new-event')).toContainText(`${name}: ${NOTE}`)
        await expect(page.getByRole('radio', { name })).toHaveCount(0)
        expect(await blockingViolations(page)).toEqual([])
      } finally {
        await admin.delete(`/api/calendars/${calendar}`)
        await admin.dispose()
      }
    },
  )
})
