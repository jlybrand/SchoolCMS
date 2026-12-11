import { expect, test } from '@playwright/test'

import { expectNoBlockingViolations } from './support/fixture-pages'

/**
 * The header in the Bold Plus design (Jason, 2026-12-10). Built, then locked here (CLAUDE.md: the
 * shape of a layout is found by looking at it; Playwright + axe hold it).
 *
 * On a phone: "the mobile version is not easy to open" — so the header stays at the top of the
 * screen, and the menu waits behind one labelled button. On a wide screen: no button, the menu in
 * the header.
 */

const PORT = process.env['PORT'] ?? '3000'

test.use({ baseURL: `http://a.localhost:${PORT}` })

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('@smoke @a11y a labelled Menu button opens the menu; Escape closes it, focus back on the button', async ({
    page,
  }) => {
    await page.goto('/about')
    const banner = page.getByRole('banner')
    const menu = banner.getByRole('button', { name: 'Menu' })
    await expect(menu).toBeVisible()
    await expect(menu).toHaveAttribute('aria-expanded', 'false')
    await expect(banner.getByRole('navigation', { name: 'Main' })).toBeHidden()
    // Closed: the name and the hamburger alone — search waits in the menu (Jason, 2026-12-11).
    await expect(banner.getByRole('button', { name: 'Search this site' })).toBeHidden()

    await menu.click()
    await expect(banner.getByRole('button', { name: 'Search this site' })).toBeVisible()
    const close = banner.getByRole('button', { name: 'Close' })
    await expect(close).toHaveAttribute('aria-expanded', 'true')
    await expect(banner.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await expect(banner.getByRole('navigation', { name: 'Quick links' })).toBeVisible()
    await expectNoBlockingViolations(page, 'header')

    await page.keyboard.press('Escape')
    await expect(banner.getByRole('navigation', { name: 'Main' })).toBeHidden()
    await expect(banner.getByRole('button', { name: 'Menu' })).toBeFocused()
  })

  test('the header stays at the top of the screen as the page scrolls', async ({ page }) => {
    await page.goto('/about')
    await page.mouse.wheel(0, 2000)
    await page.waitForTimeout(200)
    const box = await page.getByRole('banner').boundingBox()
    expect(box?.y ?? -1).toBe(0)
    await expect(page.getByRole('button', { name: 'Menu' })).toBeInViewport()
  })
})

test.describe('on a wide screen', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('@a11y the menu sits in the header — no Menu button', async ({ page }) => {
    await page.goto('/about')
    const banner = page.getByRole('banner')
    await expect(banner.getByRole('navigation', { name: 'Main' })).toBeVisible()
    await expect(banner.getByRole('button', { name: 'Menu' })).toBeHidden()
    await expect(banner.getByRole('button', { name: 'Search this site' })).toBeVisible()
    await expectNoBlockingViolations(page, 'header')
  })
})

/**
 * "OUR SCHOOLS" (Jason, 2026-12-10; Bold Plus 3b-2): the district's quick link opens a full-screen
 * list of every school, grouped by level; each school links to its own site. The seed gives the
 * district the link, School A middle and high, School B elementary.
 */
test.describe('the Our schools quick link', () => {
  test.use({ baseURL: `http://localhost:${PORT}`, viewport: { width: 1440, height: 900 } })

  test('@a11y opens every school by level over the page; Escape closes it, focus back on the link', async ({
    page,
  }) => {
    await page.goto('/about')
    const opener = page
      .getByRole('navigation', { name: 'Quick links' })
      .getByRole('button', { name: 'Our schools' })
    await opener.click()

    const dialog = page.getByRole('dialog', { name: 'Our schools' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('heading', { level: 3 })).toHaveText([
      'Elementary schools',
      'Middle schools',
      'High schools',
    ])
    const elementary = dialog.getByRole('region', { name: 'Elementary schools' })
    await expect(elementary.getByRole('link')).toHaveText(['School B'])
    await expect(dialog.getByRole('region', { name: 'High schools' }).getByRole('link')).toHaveText(
      ['School A'],
    )
    await expect(dialog.getByRole('link', { name: 'School A' }).first()).toHaveAttribute(
      'href',
      'http://a.localhost/',
    )
    await expectNoBlockingViolations(page, '#our-schools-dialog')

    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(opener).toBeFocused()
  })

  test('a school’s quick links have no Our schools button — the seed gives it to the district only', async ({
    page,
  }) => {
    await page.goto('http://a.localhost:' + PORT + '/about')
    await expect(page.getByRole('button', { name: 'Our schools' })).toHaveCount(0)
  })
})
