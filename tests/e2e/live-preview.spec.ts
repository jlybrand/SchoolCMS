import {
  expect,
  request as playwrightRequest,
  test,
  type Locator,
  type Page,
} from '@playwright/test'

import { ADMIN_STORAGE_STATE, adminCredentials } from './support/admin-session'
import {
  dropPage,
  expectNoBlockingViolations,
  makePage,
  uniqueTitle,
} from './support/fixture-pages'
import { SCHOOL_STORAGE_STATE, schoolTest } from './support/school-session'

/**
 * Live Preview (Jason, 2026-11-10): the page as it will look, beside its form, following the
 * editor's typing. The access rule — a draft is read as the person previewing — is
 * `tests/integration/page-preview.test.ts`; this is the screen, by keyboard, under axe.
 *
 * Payload remembers the panel per person. Every test closes it again, so it never leaks open
 * into another spec's form.
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const toggle = (page: Page) => page.getByRole('button', { name: 'Live Preview' })
const preview = (page: Page) => page.frameLocator('#live-preview-iframe')

/** Payload hides the frame when the panel closes; it does not remove it. */
const frameShown = (page: Page) => page.locator('#live-preview-iframe:visible')

const openPreview = async (page: Page) => {
  await expect(toggle(page)).toBeVisible({ timeout: 20_000 })
  if ((await frameShown(page).count()) === 0) {
    await toggle(page).focus()
    await page.keyboard.press('Enter')
  }
  await expect(frameShown(page)).toHaveCount(1, { timeout: 20_000 })
  // A screen reader hears that it is on (`A11yPatch`).
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true')
}

const closePreview = async (page: Page) => {
  if ((await frameShown(page).count()) > 0) await toggle(page).click()
  await expect(frameShown(page)).toHaveCount(0)
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false')
}

schoolTest.describe('Live Preview — a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest(
    '@smoke opens by keyboard, shows the page in its site, and follows the typing',
    async ({ page, baseURL }) => {
      const title = uniqueTitle('Field trip')
      const fixture = await makePage(baseURL, { title })
      try {
        await page.goto(`/admin/collections/pages/${fixture.id}`)
        await openPreview(page)
        try {
          // The site's own frame: its header, the page title as the h1, the words.
          await expect(preview(page).locator('h1')).toHaveText(title, { timeout: 20_000 })
          await expect(preview(page).locator('header').first()).toContainText('School A')
          await expect(preview(page).locator('main')).toContainText('Forms are due Friday.')

          // Typed in the form, by keyboard; the preview follows on the autosave.
          const editor = page.locator('#field-layout .ContentEditable__root').first()
          await editor.click()
          await page.keyboard.press('Control+End')
          await page.keyboard.type(' Bring a lunch.')
          await expect(preview(page).locator('main')).toContainText('Bring a lunch.', {
            timeout: 20_000,
          })
        } finally {
          await closePreview(page)
        }
      } finally {
        await dropPage(fixture)
      }
    },
  )

  schoolTest(
    'device tabs: opens on Desktop, and Mobile, Tablet and Responsive resize it (2026-11-12)',
    async ({ page, baseURL }) => {
      const fixture = await makePage(baseURL, { title: uniqueTitle('Device tabs') })
      try {
        await page.goto(`/admin/collections/pages/${fixture.id}`)
        await openPreview(page)
        try {
          const tabs = page.getByRole('group', { name: 'Preview size' })
          await expect(tabs.getByRole('button')).toHaveText([
            'Mobile',
            'Tablet',
            'Desktop',
            'Responsive',
          ])
          // Payload's own dropdown is gone; its width box stays and says the size.
          await expect(page.locator('.live-preview-toolbar-controls__breakpoint')).toBeHidden()
          const width = page.locator('input[name="live-preview-width"]')
          const pick = (name: string) => tabs.getByRole('button', { name, exact: true })

          await expect(pick('Desktop')).toHaveAttribute('aria-pressed', 'true')
          await expect(width).toHaveValue('1280')
          for (const [name, px] of [
            ['Mobile', '375'],
            ['Tablet', '768'],
            ['Desktop', '1280'],
          ] as const) {
            await pick(name).click()
            await expect(pick(name)).toHaveAttribute('aria-pressed', 'true')
            await expect(width).toHaveValue(px)
          }
          // Fitted to the pane (Jason, 2026-11-12): the whole device shows, laid out at its own width.
          for (const [name, px] of [
            ['Desktop', 1280],
            ['Tablet', 768],
          ] as const) {
            await pick(name).click()
            await expect(async () => {
              const pane = await page.locator('.live-preview-window__main').boundingBox()
              const frame = await page.locator('#live-preview-iframe').boundingBox()
              expect(frame!.x + frame!.width).toBeLessThanOrEqual(pane!.x + pane!.width)
              const laidOut = await preview(page)
                .locator('html')
                .evaluate(() => window.innerWidth)
              expect(Math.abs(laidOut - px)).toBeLessThanOrEqual(1)
            }).toPass({ timeout: 10_000 })
          }

          await pick('Responsive').click()
          await expect(pick('Responsive')).toHaveAttribute('aria-pressed', 'true')
          await expect(pick('Desktop')).toHaveAttribute('aria-pressed', 'false')
        } finally {
          await closePreview(page)
        }
      } finally {
        await dropPage(fixture)
      }
    },
  )

  schoolTest(`@a11y the page form with the preview open`, async ({ page, baseURL }) => {
    const fixture = await makePage(baseURL, { title: uniqueTitle('Axe preview') })
    try {
      await page.goto(`/admin/collections/pages/${fixture.id}`)
      await openPreview(page)
      try {
        await expect(preview(page).locator('h1')).toBeVisible({ timeout: 20_000 })
        // The repairs (`A11yPatch`) have landed before anything is audited.
        await expect(page.locator('#live-preview-iframe[title="Page preview"]')).toBeAttached()
        await expect(page.locator('input[name="live-preview-width"][aria-label]')).toBeAttached()
        await expectNoBlockingViolations(page, 'body')
      } finally {
        await closePreview(page)
      }
    } finally {
      await dropPage(fixture)
    }
  })
})

schoolTest.describe('Live Preview — who sees a draft', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('another school’s page, and no one signed in, get a 404', async ({ baseURL }) => {
    const theirs = await makePage(baseURL, {
      title: uniqueTitle('Not yours'),
      hostname: 'b.localhost',
    })
    const school = await playwrightRequest.newContext({
      ...(baseURL ? { baseURL } : {}),
      storageState: SCHOOL_STORAGE_STATE,
    })
    const nobody = await playwrightRequest.newContext({ ...(baseURL ? { baseURL } : {}) })
    try {
      expect((await school.get(`/admin-preview/pages/${theirs.id}`)).status()).toBe(404)
      expect((await nobody.get(`/admin-preview/pages/${theirs.id}`)).status()).toBe(404)
      // The district sees it.
      expect((await theirs.admin.get(`/admin-preview/pages/${theirs.id}`)).status()).toBe(200)
    } finally {
      await school.dispose()
      await nobody.dispose()
      await dropPage(theirs)
    }
  })
})

/**
 * The page's buttons stay with the preview open (Jason, 2026-12-03: "when the preview is selected
 * the page settings and publish button get removed"). The preview pane covered the end of the
 * bottom bar, where they sit. On screen is not enough: the middle of each must be the button
 * itself, not the pane drawn over it.
 */
const expectReachable = async (button: Locator) => {
  await expect(button).toBeInViewport()
  await expect(async () => {
    const onTop = await button.evaluate((el) => {
      const box = el.getBoundingClientRect()
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return hit !== null && (hit === el || el.contains(hit))
    })
    expect(onTop).toBe(true)
  }).toPass({ timeout: 5_000 })
}

schoolTest.describe('Live Preview keeps the save bar', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('a school manager can still send for approval', async ({ page, baseURL }) => {
    const fixture = await makePage(baseURL, { title: uniqueTitle('Preview save bar') })
    try {
      await page.goto(`/admin/collections/pages/${fixture.id}`)
      await openPreview(page)
      try {
        await expectReachable(
          page.locator('#save-bar').getByRole('button', { name: 'Send for approval' }),
        )
      } finally {
        await closePreview(page)
      }
    } finally {
      await dropPage(fixture)
    }
  })
})

test.describe('Live Preview keeps the page toolbar', () => {
  test.skip(credentials === null, SKIP)
  test.use({ storageState: ADMIN_STORAGE_STATE })

  test('the district can still open Page settings and Publish', async ({ page, baseURL }) => {
    const fixture = await makePage(baseURL, { title: uniqueTitle('Preview toolbar') })
    try {
      await page.goto(`/admin/collections/pages/${fixture.id}`)
      await expect(page.locator('#page-toolbar')).toBeVisible({ timeout: 20_000 })
      await openPreview(page)
      try {
        const toolbar = page.locator('#page-toolbar')
        for (const name of ['History', 'Clone', 'Delete', 'Page settings', 'Publish']) {
          await expectReachable(toolbar.getByRole(name === 'History' ? 'link' : 'button', { name }))
        }
        // None of the preview is hidden behind the bar: stuck at the top as the form scrolls, the
        // pane ends where the bar starts.
        await expect(async () => {
          const paneEnd = await page
            .locator('.live-preview-window')
            .evaluate(
              (el) => parseFloat(getComputedStyle(el).top) + el.getBoundingClientRect().height,
            )
          const bar = await toolbar.boundingBox()
          expect(paneEnd).toBeLessThanOrEqual(bar!.y + 1)
        }).toPass({ timeout: 5_000 })
        // And they work: the gear opens the dialog over the preview.
        await toolbar.getByRole('button', { name: 'Page settings' }).click()
        await expect(page.getByRole('dialog')).toBeVisible()
        // Nothing is drawn over it — Payload's status strip was, once the form was lifted
        // (Jason, 2026-12-08). Every point of a grid across the dialog is the dialog.
        await expect(async () => {
          const covered = await page.getByRole('dialog').evaluate((dialog) => {
            // The rest of the screen is `inert`, which hit-testing skips; drawn over the
            // dialog it still hides it, so measure with it off for a moment.
            const inert = [...document.querySelectorAll<HTMLElement>('[inert]')]
            for (const el of inert) el.inert = false
            const box = dialog.getBoundingClientRect()
            const misses: string[] = []
            for (let fx = 0.05; fx < 1; fx += 0.15) {
              for (let fy = 0.02; fy < 1; fy += 0.08) {
                const x = box.x + box.width * fx
                const y = Math.min(box.y + box.height * fy, window.innerHeight - 1)
                const hit = document.elementFromPoint(x, y)
                if (hit && !dialog.contains(hit))
                  misses.push(`${hit.className} @${Math.round(x)},${Math.round(y)}`)
              }
            }
            for (const el of inert) el.inert = true
            return misses
          })
          expect(covered).toEqual([])
        }).toPass({ timeout: 5_000 })
        await page.keyboard.press('Escape')
        await expect(page.getByRole('dialog')).toHaveCount(0)
      } finally {
        await closePreview(page)
      }
    } finally {
      await dropPage(fixture)
    }
  })
})
