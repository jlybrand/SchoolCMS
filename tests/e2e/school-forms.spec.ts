import { expect, request as playwrightRequest } from '@playwright/test'

import { adminCredentials, ADMIN_STORAGE_STATE, adminTest } from './support/admin-session'
import { expectNoBlockingViolations } from './support/fixture-pages'
import { SCHOOL_HOSTNAME, schoolTest, tenantIdFor } from './support/school-session'
import { sendForApproval } from './support/write-post'

/**
 * THE SCHOOL TASK FORMS (Jason, 2026-12-10/11) — the first one, "Update administrators". Built,
 * then locked here (CLAUDE.md: custom admin screens get a Playwright flow and axe).
 *
 *   - Site settings → "Forms for this site": a box per form, and "Select all" (district only).
 *   - A manager sees the task only when their site has the form on; it opens their school's list,
 *     where they add a person and send the list for approval.
 *
 * ONE AT A TIME, the whole file: the tests share School A's settings row, and turning one form on while
 * another is being turned on or off can undo it. Each puts its own back.
 */
schoolTest.describe.configure({ mode: 'default' })

const credentials = adminCredentials()
const SKIP = 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run the seed.'

/** As the district, through the API: School A's settings id, and its list of administrators. */
const asDistrict = async <T>(
  baseURL: string | undefined,
  fn: (r: Awaited<ReturnType<typeof playwrightRequest.newContext>>) => Promise<T>,
) => {
  const district = await playwrightRequest.newContext({
    ...(baseURL ? { baseURL } : {}),
    storageState: ADMIN_STORAGE_STATE,
  })
  try {
    return await fn(district)
  } finally {
    await district.dispose()
  }
}

const setForm = (
  baseURL: string | undefined,
  form: 'administrators' | 'reportCard' | 'contactInfo' | 'meetings',
  on: boolean,
) =>
  asDistrict(baseURL, async (district) => {
    const tenant = await tenantIdFor(district, SCHOOL_HOSTNAME)
    const found = await district.get(
      `/api/settings?where[tenant][equals]=${tenant}&limit=1&depth=0`,
    )
    const [settings] = (await found.json()).docs as { id: number }[]
    expect(settings, 'the seed gives School A its settings').toBeDefined()
    const res = await district.patch(`/api/settings/${settings!.id}`, {
      data: { forms: { [form]: on } },
    })
    expect(res.ok(), `turn the form ${on ? 'on' : 'off'}: ${res.status()}`).toBe(true)
  })

/** Removes School A's records of a form, so each run starts with none. */
const dropSchoolA = (
  baseURL: string | undefined,
  collection:
    'school-leaders' | 'report-cards' | 'meeting-papers' | 'meetings' | 'meeting-contacts',
) =>
  asDistrict(baseURL, async (district) => {
    const tenant = await tenantIdFor(district, SCHOOL_HOSTNAME)
    const found = await district.get(
      `/api/${collection}?where[tenant][equals]=${tenant}&limit=50&depth=0&draft=true`,
    )
    for (const { id } of (await found.json()).docs as { id: number }[])
      // Payload locks a record the manager has just had open; this is the spec's own clearing up.
      expect((await district.delete(`/api/${collection}/${id}?overrideLock=true`)).ok()).toBe(true)
  })

schoolTest.describe.serial('Update administrators — a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest.afterAll(async ({ baseURL }) => {
    await setForm(baseURL, 'administrators', false)
    await dropSchoolA(baseURL, 'school-leaders')
  })

  schoolTest(
    'not offered while the site has the form off — and the address leads home',
    async ({ page, baseURL }) => {
      await setForm(baseURL, 'administrators', false)
      await page.goto('/admin')
      const home = page.locator('#school-home')
      await expect(home.getByRole('link', { name: /Add a post/ })).toBeVisible()
      await expect(home.getByRole('link', { name: /Update administrators/ })).toHaveCount(0)

      await page.goto('/admin/update-administrators')
      await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 })
    },
  )

  schoolTest(
    '@a11y on: the task opens the school’s list; a person added is sent for approval',
    async ({ page, baseURL }) => {
      await dropSchoolA(baseURL, 'school-leaders')
      await setForm(baseURL, 'administrators', true)

      await page.goto('/admin')
      await page
        .locator('#school-home')
        .getByRole('link', { name: /Update administrators/ })
        .click()
      await expect(page).toHaveURL(/\/admin\/collections\/school-leaders\/\d+$/, {
        timeout: 30_000,
      })
      await expectNoBlockingViolations(page, 'main')

      await page.getByRole('button', { name: 'Add Person' }).click()
      await page.locator('#field-leaders__0__name').fill('Ana Ruiz')
      // Payload draws its own radio over the input; a person clicks the words.
      await page.locator('label[for="field-leaders.0.title-principal"]').click()
      await expect(page.getByRole('radio', { name: 'Principal', exact: true })).toBeChecked()

      await sendForApproval(page)
      await expect(
        page.getByRole('status').filter({ hasText: /^Sent for approval on / }),
      ).toBeVisible({ timeout: 20_000 })
    },
  )
})

/** The second form (Jason, 2026-12-15): one address, sent for approval. */
schoolTest.describe.serial('Update state report card — a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest.afterAll(async ({ baseURL }) => {
    await setForm(baseURL, 'reportCard', false)
    await dropSchoolA(baseURL, 'report-cards')
  })

  schoolTest(
    '@a11y on: the task opens the school’s form; told what is missing; an address is sent for approval',
    async ({ page, baseURL }) => {
      await dropSchoolA(baseURL, 'report-cards')
      await setForm(baseURL, 'reportCard', true)

      await page.goto('/admin')
      await page
        .locator('#school-home')
        .getByRole('link', { name: /Update state report card/ })
        .click()
      await expect(page).toHaveURL(/\/admin\/collections\/report-cards\/\d+$/, {
        timeout: 30_000,
      })
      const address = page.locator('#field-url')
      await expect(address).toBeEnabled({ timeout: 20_000 })
      await expectNoBlockingViolations(page, 'main')

      // Not an address: told what is needed, before the dialog.
      await address.fill('our report card')
      await page.locator('#action-send-for-approval').click()
      await expect(
        page.getByText(/Paste the web address of your school’s report card/),
      ).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)

      // Copied without its https://: taken as it is.
      await address.fill('screportcards.com/overview/?school=a')
      await sendForApproval(page)
      await expect(
        page.getByRole('status').filter({ hasText: /^Sent for approval on / }),
      ).toBeVisible({ timeout: 20_000 })
    },
  )
})

/**
 * The third (Jason, 2026-12-15): contact information. School A's live record is the seed's, which the
 * footer tests read — so the change sent here is never approved, and the record is put back.
 */
schoolTest.describe.serial('Update contact information — a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest.afterAll(async ({ baseURL }) => {
    await setForm(baseURL, 'contactInfo', false)
    await asDistrict(baseURL, async (district) => {
      const tenant = await tenantIdFor(district, SCHOOL_HOSTNAME)
      const found = await district.get(
        `/api/contact-info?where[tenant][equals]=${tenant}&limit=1&depth=0`,
      )
      const [live] = (await found.json()).docs as { id: number; phone: string }[]
      await district.patch(`/api/contact-info/${live!.id}`, {
        data: { phone: live!.phone, reviewState: null, _status: 'published' },
      })
    })
  })

  schoolTest(
    '@a11y opens filled in; a phone nobody can dial is explained; a real one is sent',
    async ({ page, baseURL }) => {
      await setForm(baseURL, 'contactInfo', true)
      await page.goto('/admin')
      await page
        .locator('#school-home')
        .getByRole('link', { name: /Update contact information/ })
        .click()
      await expect(page).toHaveURL(/\/admin\/collections\/contact-info\/\d+$/, {
        timeout: 30_000,
      })
      const phone = page.locator('#field-phone')
      await expect(phone).toBeEnabled({ timeout: 20_000 })
      await expect(page.locator('#field-street')).toHaveValue('100 School A Road')
      await expectNoBlockingViolations(page, 'main')

      await phone.fill('call the office')
      await page.locator('#action-send-for-approval').click()
      await expect(page.getByText(/Use a phone number people can dial/)).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)

      await phone.fill('(843) 555-0188')
      // The message is above the bar, never over the button it is about (2026-12-16).
      const toast = page.locator('[data-sonner-toast]').first()
      await expect(toast).toBeVisible()
      await expect
        .poll(async () => {
          const [message, bar] = [
            await toast.boundingBox(),
            await page.locator('#save-bar').boundingBox(),
          ]
          return message !== null && bar !== null && message.y + message.height <= bar.y
        })
        .toBe(true)
      await sendForApproval(page)
      await expect(
        page.getByRole('status').filter({ hasText: /^Sent for approval on / }),
      ).toBeVisible({ timeout: 20_000 })
    },
  )
})

/**
 * The fourth (Jason, 2026-12-15): meetings. The dates first, live at once; each one's agenda and
 * minutes through approval.
 */
schoolTest.describe.serial('Update meetings — a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  const clear = async (baseURL: string | undefined) => {
    await dropSchoolA(baseURL, 'meeting-papers')
    await dropSchoolA(baseURL, 'meetings')
    await dropSchoolA(baseURL, 'meeting-contacts')
  }

  schoolTest.afterAll(async ({ baseURL }) => {
    await setForm(baseURL, 'meetings', false)
    await clear(baseURL)
  })

  schoolTest(
    '@a11y dates first, with no approval; then an agenda, which is sent; a bare date can be removed',
    async ({ page, baseURL }) => {
      await clear(baseURL)
      await setForm(baseURL, 'meetings', true)
      await page.goto('/admin')
      await page
        .locator('#school-home')
        .getByRole('link', { name: /Update meetings/ })
        .click()
      await expect(page.getByRole('heading', { name: 'Meetings', level: 1 })).toBeVisible({
        timeout: 30_000,
      })
      const add = page.getByRole('button', { name: 'Add this date' })
      const date = page.getByLabel('Meeting date')
      await add.click()
      await expect(page.getByText('Choose the type of meeting.')).toBeVisible()
      await page.getByRole('radio', { name: 'SIC' }).check()
      await add.click()
      await expect(page.getByText('Choose the day of the meeting.')).toBeVisible()

      // One after another, staying here.
      for (const [typed, day] of [
        ['2027-01-06', 'January 6, 2027'],
        ['2027-02-03', 'February 3, 2027'],
      ] as const) {
        await date.fill(typed)
        await add.click()
        await expect(page.getByText(`SIC: ${day} added.`)).toBeVisible({ timeout: 20_000 })
        await expect(page.getByRole('row', { name: new RegExp(day) })).toBeVisible()
      }
      await date.fill('2027-01-06')
      await add.click()
      await expect(
        page.getByText(/You already have this type of meeting on January 6, 2027/),
      ).toBeVisible()
      // A PTA meeting may share the day.
      await page.getByRole('radio', { name: 'PTA' }).check()
      await add.click()
      await expect(page.getByText('PTA: January 6, 2027 added.')).toBeVisible({ timeout: 20_000 })
      await expectNoBlockingViolations(page, '#meetings')

      // A mistaken date goes, after asking once.
      await page.getByRole('button', { name: 'Remove SIC, February 3, 2027' }).click()
      await page.getByRole('button', { name: 'Yes, remove SIC, February 3, 2027' }).click()
      await expect(page.getByRole('row', { name: /February 3, 2027/ })).toHaveCount(0, {
        timeout: 20_000,
      })

      // The meeting's own form: its date on top, saved by itself; then the agenda, sent.
      await page
        .getByRole('row', { name: /January 6, 2027.*SIC/ })
        .getByRole('link')
        .click()
      await expect(page).toHaveURL(/\/admin\/collections\/meeting-papers\/\d+$/, {
        timeout: 30_000,
      })
      const agenda = page.locator('.ContentEditable__root').first()
      await expect(agenda).toBeVisible({ timeout: 30_000 })
      await expect(date).toHaveValue('2027-01-06')
      await date.fill('2027-01-13')
      await page.getByRole('button', { name: 'Save the new date' }).click()
      await expect(page.getByText('Saved. The meeting is on January 13, 2027.')).toBeVisible({
        timeout: 20_000,
      })
      await expectNoBlockingViolations(page, 'main')

      await page.locator('#action-send-for-approval').click()
      await expect(page.getByText(/Add the agenda or the minutes/)).toBeVisible()
      await agenda.click()
      await page.keyboard.type('Budget for the spring')
      await sendForApproval(page)
      await expect(
        page.getByRole('status').filter({ hasText: /^Sent for approval on / }),
      ).toBeVisible({ timeout: 20_000 })

      await page.goto('/admin/meetings')
      const row = page.getByRole('row', { name: /January 13, 2027/ })
      await expect(row.getByRole('cell').nth(1)).toHaveText('Added')
      await expect(row.getByRole('cell').nth(2)).toHaveText('Not yet')
      await expect(row).toContainText('Sent for approval')
      await expect(row.getByRole('button')).toHaveCount(0)
    },
  )

  schoolTest(
    '@a11y who is emailed about a missing agenda: everyone, or someone by name (2026-12-16)',
    async ({ page, baseURL }) => {
      await dropSchoolA(baseURL, 'meeting-contacts')
      await setForm(baseURL, 'meetings', true)
      await page.goto('/admin/meetings')
      const who = page.getByRole('group', { name: 'Who should we email?' })
      await expect(
        who.getByRole('radio', { name: 'Everyone who manages this website' }),
      ).toBeChecked({ timeout: 30_000 })
      await who.getByRole('radio', { name: 'Someone else' }).check()
      const save = page.getByRole('button', { name: 'Save', exact: true })
      await page.getByLabel('Name', { exact: true }).fill('Pat Reed')
      await page.getByLabel('Email', { exact: true }).fill('pat')
      await save.click()
      await expect(page.getByText('Enter one email address, like name@example.org.')).toBeVisible()
      await expectNoBlockingViolations(page, '#meetings')
      await page.getByLabel('Email', { exact: true }).fill('pat@example.org')
      await save.click()
      await expect(page.getByText('Saved.')).toBeVisible({ timeout: 20_000 })

      await page.reload()
      await expect(who.getByRole('radio', { name: 'Someone else' })).toBeChecked()
      await expect(page.getByLabel('Email', { exact: true })).toHaveValue('pat@example.org')
    },
  )

  schoolTest(
    '@a11y a late agenda is on the school’s home, and on the district’s dashboard (2026-12-16)',
    async ({ page, baseURL, browser }) => {
      await clear(baseURL)
      await setForm(baseURL, 'meetings', true)
      const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)
      await asDistrict(baseURL, async (district) => {
        const tenant = await tenantIdFor(district, SCHOOL_HOSTNAME)
        const res = await district.post('/api/meetings', {
          data: { tenant, type: 'sic', date: `${twoDaysAgo}T12:00:00.000Z` },
        })
        expect(res.ok(), await res.text()).toBe(true)
      })
      await page.goto('/admin')
      const attention = page.getByRole('region', { name: 'Needs attention' })
      await expect(attention).toContainText('Agenda late', { timeout: 30_000 })
      await expectNoBlockingViolations(page, '#school-home')

      const context = await browser.newContext({
        ...(baseURL ? { baseURL } : {}),
        storageState: ADMIN_STORAGE_STATE,
      })
      try {
        const district = await context.newPage()
        await district.goto('/admin')
        const panel = district.locator('#meetings-panel')
        await expect(panel).toContainText('Agenda late', { timeout: 30_000 })
        await expectNoBlockingViolations(district, '#meetings-panel')
        // And every school's meetings, on one screen, with the way to when reminders go.
        await district.goto('/admin/all-meetings')
        const all = district.locator('#all-meetings')
        await expect(all.getByRole('row', { name: /School A.*SIC.*Late/ }).first()).toBeVisible({
          timeout: 20_000,
        })
        await expect(all.getByRole('link', { name: 'When reminders go' })).toHaveAttribute(
          'href',
          '/admin/globals/meeting-reminders',
        )
      } finally {
        await context.close()
      }

      await attention.getByRole('link').click()
      await expect(page).toHaveURL(/\/admin\/collections\/meeting-papers\/\d+$/, {
        timeout: 30_000,
      })
    },
  )
})

/** The district's own meetings (Jason, 2026-12-15): the same screen, with types only it has. */
adminTest.describe('Meetings — the district’s own', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y a type added first, then a date of that type; SIC and PTA are not offered',
    async ({ page, baseURL }) => {
      const name = `Calendar committee ${Date.now()}`
      const type = await asDistrict(baseURL, async (district) => {
        const made = await district.post('/api/meeting-types', { data: { name } })
        expect(made.ok(), await made.text()).toBe(true)
        return ((await made.json()) as { doc: { id: number } }).doc.id
      })
      try {
        await page.goto('/admin/meetings')
        await expect(
          page.getByRole('heading', { name: 'The district’s meetings', level: 1 }),
        ).toBeVisible({ timeout: 30_000 })
        await expect(page.getByRole('radio', { name: 'SIC' })).toHaveCount(0)
        await page.getByRole('radio', { name }).check()
        await page.getByLabel('Meeting date').fill('2027-08-04')
        await page.getByRole('button', { name: 'Add this date' }).click()
        await expect(
          page.getByRole('row', { name: new RegExp(`August 4, 2027.*${name}`) }),
        ).toBeVisible({ timeout: 20_000 })
        await expectNoBlockingViolations(page, '#meetings')
      } finally {
        await asDistrict(baseURL, async (district) => {
          await district.delete(
            `/api/meetings?where[districtType][equals]=${type}&overrideLock=true`,
          )
          await district.delete(`/api/meeting-types/${type}?overrideLock=true`)
        })
      }
    },
  )
})

adminTest.describe('Site settings — Forms for this site', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest('@a11y a box per form, and Select all ticks them', async ({ page, baseURL }) => {
    const id = await asDistrict(baseURL, async (district) => {
      const tenant = await tenantIdFor(district, 'b.localhost')
      const found = await district.get(
        `/api/settings?where[tenant][equals]=${tenant}&limit=1&depth=0`,
      )
      return ((await found.json()).docs as { id: number }[])[0]?.id
    })
    expect(id, 'the seed gives School B its settings').toBeDefined()

    await page.goto(`/admin/collections/settings/${id}`)
    const box = page.getByRole('checkbox', { name: 'Administrators' })
    // Payload draws a field only as it nears the screen, and these are far down a long form.
    await expect(async () => {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
      await expect(box).toBeVisible({ timeout: 1_000 })
    }).toPass({ timeout: 25_000 })
    await expect(box).not.toBeChecked()
    await page.locator('#select-all-forms').click()
    await expect(box).toBeChecked()
    await expect(page.getByRole('checkbox', { name: 'State report card' })).toBeChecked()
    await expectNoBlockingViolations(page, 'main')
    // Not saved: School B's setting is left as it was.
  })
})
