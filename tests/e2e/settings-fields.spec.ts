import AxeBuilder from '@axe-core/playwright'
import { expect } from '@playwright/test'

import { adminCredentials, adminTest as test } from './support/admin-session'

/**
 * The `settings` form (`03` §5).
 *
 * THIS SPEC IS WHY THE LANGUAGES ARE CHECKBOXES. They were a multi-select, and it failed here:
 * Payload's select nests a remove button inside a draggable `role="button"` and leaves its
 * search box without an accessible name (src/collections/Settings.ts). Non-negotiable rule 6
 * covers both admin planes, so the field changed and this stays as the check on whatever
 * renders it next.
 *
 * Scoped to the document's fields, for the reason `paste-normalizer.spec.ts` gives: Payload's
 * own chrome joins the gate in Phase 4 (`07` §2). ONE KNOWN FAILURE IS EXCLUDED BY NAME
 * rather than by narrowing the scope until it falls outside: the row-actions menu in every
 * array field's header is a `<button>` with no accessible name (critical, `button-name`).
 * It is Payload's markup, not a value, so `admin-overrides.css` cannot reach it; it is also
 * on the Menus form, and it is on the Phase 4 list. Remove the exclusion when it is fixed —
 * the test will say so by still passing.
 *
 * Opened for A SITE OF ITS OWN, made before each test and removed after, so this is always the
 * create form and no other spec can make it an edit form. Until 2026-11-18 it borrowed the
 * district, the only seeded site with no `settings` row — then the admin brand spec began setting
 * the district's logo there, and a row made mid-run turned this create form into an edit form. No tenant modal here,
 * unlike `pages`: an `isGlobal` collection belongs to whichever site the admin's tenant
 * selector names, and the plugin keeps that in the `payload-tenant` cookie — set explicitly,
 * because otherwise it is whatever the last spec left behind.
 */

const credentials = adminCredentials()

const BLOCKING_IMPACTS = ['critical', 'serious']

test.describe('the settings form', () => {
  test.skip(
    credentials === null,
    'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.',
  )

  let site: { id: number } | null = null

  test.beforeEach(async ({ page, baseURL }) => {
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`
    const made = await page.request.post('/api/tenants?depth=0', {
      data: {
        name: `Settings spec ${stamp}`,
        slug: `settings-spec-${stamp}`,
        hostname: `settings-spec-${stamp}.localhost`,
        type: 'school',
      },
    })
    expect(made.ok(), await made.text()).toBe(true)
    site = ((await made.json()) as { doc: { id: number } }).doc

    await page
      .context()
      .addCookies([{ name: 'payload-tenant', value: String(site!.id), url: baseURL ?? '' }])
    await page.goto('/admin/collections/settings/create')
  })

  test.afterEach(async ({ page }) => {
    if (site === null) return
    // A test that saved leaves a row; the site goes only once it holds nothing (`tenant-delete`).
    await page.request.delete(`/api/settings?where[tenant][equals]=${site.id}`)
    const gone = await page.request.delete(`/api/tenants/${site.id}`)
    expect(gone.ok(), `remove the spec's own site: ${await gone.text()}`).toBe(true)
    site = null
  })

  test('@smoke has the fields a site is described by, and no languages (Jason, 2026-11-18)', async ({
    page,
  }) => {
    await expect(page.locator('[name="siteTitle"]')).toBeEnabled({ timeout: 20_000 })
    for (const name of [
      'contact.street',
      'contact.city',
      'contact.state',
      'contact.zip',
      'contact.phone',
      'contact.fax',
      'contact.email',
      'defaultDescription',
    ]) {
      await expect(page.locator(`[name="${name}"]`), name).toBeVisible()
    }
    // Logos and thumbnails: images from the site's library, so alt text is the library's (rule 7).
    for (const field of ['logo', 'secondaryLogo', 'primaryThumbnail', 'secondaryThumbnail']) {
      await expect(page.locator(`#field-${field}`), field).toBeVisible()
    }
    // The old one-box address and the languages are kept but hidden (expand/contract).
    await expect(page.locator('#field-enabledLocales')).toBeHidden()
    await expect(page.getByRole('checkbox', { name: 'Español' })).toHaveCount(0)
    await expect(page.locator('[name="contact.address"]')).toBeHidden()
  })

  // Numbers (Jason, 2026-12-15): forty icon names say little, so each is chosen by its picture.
  test('@a11y a number’s icon is chosen by its picture, from the keyboard too', async ({
    page,
  }) => {
    await expect(page.locator('[name="siteTitle"]')).toBeEnabled({ timeout: 20_000 })
    // Payload draws a field only as it nears the screen, and this one is far down a long form.
    const add = page.getByRole('button', { name: 'Add Number' })
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await expect(add).toBeVisible({ timeout: 1_000 })
    }).toPass({ timeout: 20_000 })
    await add.click()

    const icon = page.locator('#field-figures details')
    await expect(icon.locator('summary')).toContainText('No icon')
    await icon.locator('summary').click()
    const partners = icon.getByRole('group', { name: 'Careers and business partners' })
    await partners.getByRole('radio', { name: 'Handshake' }).check()
    await expect(icon.locator('summary')).toContainText('Handshake')
    // One group of radio buttons across the topics: the arrow moves on to the next.
    await page.keyboard.press('ArrowDown')
    await expect(icon.locator('summary')).toContainText('Office building')

    const results = await new AxeBuilder({ page })
      .include('#field-figures')
      .exclude('.array-field__header .popup-button')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(results.violations.filter((v) => BLOCKING_IMPACTS.includes(v.impact ?? ''))).toEqual([])
  })

  test('refuses a state or zip that is not one, and says which field', async ({ page }) => {
    await expect(page.locator('[name="contact.state"]')).toBeEnabled({ timeout: 20_000 })
    await page.locator('[name="contact.state"]').fill('S1')
    await page.locator('[name="contact.zip"]').fill('2948')
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('Use the two-letter state code, like SC.')).toBeVisible({
      timeout: 10_000,
    })
    await expect(
      page.getByText('Use five digits, like 29483, or ZIP+4, like 29483-1234.'),
    ).toBeVisible()
    await expect(page).toHaveURL(/\/settings\/create/)
  })

  test('@smoke refuses a phone number nobody can dial, and says which field', async ({ page }) => {
    const phone = page.locator('[name="contact.phone"]')
    // Enabled, not just visible: Payload disables the form until it has hydrated, and a Save
    // clicked before then goes nowhere.
    await expect(phone).toBeEnabled({ timeout: 20_000 })
    await phone.fill('call the office')
    await page.getByRole('button', { name: 'Save' }).click()

    /**
     * The validator's own sentence, AT THE FIELD — not just Payload's toast naming it. This is
     * the production build, where that sentence used to be lost: see
     * `src/lib/validation-errors.ts`.
     */
    await expect(page.locator('.field-type.text', { has: phone })).toContainText(
      'Use a phone number people can dial, like (843) 555-0100, without an extension.',
      { timeout: 10_000 },
    )
    // Still the create form: nothing was saved.
    await expect(page).toHaveURL(/\/settings\/create/)
  })

  test('@smoke @a11y has zero critical or serious axe violations', async ({ page }) => {
    await expect(page.locator('#field-primaryThumbnail')).toBeVisible({ timeout: 20_000 })
    // Payload disables every input while the form initialises; a disabled input is greyed,
    // and axe would be measuring a state nobody types into.
    await expect(page.locator('[name="siteTitle"]')).toBeEnabled()

    const results = await new AxeBuilder({ page })
      .include('.document-fields')
      .exclude('.array-field__header .popup-button')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()

    const blocking = results.violations.filter((v) => BLOCKING_IMPACTS.includes(v.impact ?? ''))

    expect(
      blocking,
      `Blocking a11y violations in the settings form:\n${blocking
        .map(
          (v) =>
            `  [${v.impact}] ${v.id}: ${v.help}\n` +
            v.nodes
              .map((n) => `      ${n.html.slice(0, 160)}\n      ${n.any[0]?.message ?? ''}`)
              .join('\n'),
        )
        .join('\n')}`,
    ).toEqual([])
  })
})
