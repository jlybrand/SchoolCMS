import { expect, request as playwrightRequest } from '@playwright/test'

import { DISTRICT_TIME_ZONE } from '@/lib/queue-age'
import { localDateOf } from '@/lib/recurrence'
import { adminCredentials, ADMIN_STORAGE_STATE, adminTest as test } from './support/admin-session'
import { expectNoBlockingViolations } from './support/fixture-pages'
import { tenantIdFor } from './support/school-session'

/**
 * MEETINGS ON A PAGE (Jason, 2026-12-15): the district places "Meeting dates" and "Meetings" on a
 * school's page, and a visitor reads the dates, the agendas and the minutes there. School B, whose
 * meetings no other spec touches.
 */
const credentials = adminCredentials()
const HOST = 'b.localhost'

const words = (text: string) => ({
  root: {
    type: 'root',
    format: '',
    indent: 0,
    version: 1,
    direction: 'ltr',
    children: [
      {
        type: 'paragraph',
        format: '',
        indent: 0,
        version: 1,
        direction: 'ltr',
        children: [
          { type: 'text', text, format: 0, style: '', mode: 'normal', detail: 0, version: 1 },
        ],
      },
    ],
  },
})

/**
 * `YYYY-MM-DDT12:00:00.000Z`, some days from today in the DISTRICT's time, as the page counts it. In the
 * evening UTC is already on the next day, and "yesterday" there is still today here.
 */
const inDays = (n: number) => {
  const day = new Date(`${localDateOf(new Date().toISOString(), DISTRICT_TIME_ZONE)}T12:00:00.000Z`)
  day.setUTCDate(day.getUTCDate() + n)
  return day.toISOString()
}

test.describe('meetings on a page', () => {
  test.skip(credentials === null, 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD')

  test('@a11y the dates to come, and a meeting’s agenda and minutes; a wrong type is explained', async ({
    page,
    baseURL,
  }) => {
    const district = await playwrightRequest.newContext({
      ...(baseURL ? { baseURL } : {}),
      storageState: ADMIN_STORAGE_STATE,
    })
    const made: [string, number][] = []
    const add = async (collection: string, data: object) => {
      const res = await district.post(`/api/${collection}?depth=0`, { data })
      expect(res.ok(), await res.text()).toBe(true)
      const { id } = ((await res.json()) as { doc: { id: number } }).doc
      made.unshift([collection, id])
      return id
    }
    try {
      const tenant = await tenantIdFor(district, HOST)
      await add('meetings', { tenant, type: 'pta', date: inDays(30) })
      const past = await add('meetings', { tenant, type: 'pta', date: inDays(-1) })
      await add('meeting-papers', {
        tenant,
        meeting: past,
        agenda: words('Budget for the spring'),
        minutes: words('Seven members were present.'),
        _status: 'published',
      })
      const slug = `pta-${Date.now()}`
      const layout = (meetingType: string) => [
        { blockType: 'meetingDates', meetingType },
        { blockType: 'meetings', meetingType },
      ]
      const wrong = await district.post('/api/pages', {
        data: { tenant, title: 'PTA', slug, layout: layout('other'), _status: 'published' },
      })
      expect(wrong.ok()).toBe(false)
      expect(await wrong.text()).toContain('Choose SIC or PTA for a school’s page.')
      await add('pages', {
        tenant,
        title: 'PTA',
        slug,
        layout: layout('pta'),
        visibility: 'public',
        _status: 'published',
      })

      await page.goto(`http://${HOST}:${new URL(baseURL ?? 'http://localhost:3000').port}/${slug}`)
      const dates = page.getByRole('region', { name: 'PTA meeting dates' })
      await expect(dates.getByRole('listitem')).toHaveCount(1)

      const meetings = page.getByRole('region', { name: 'PTA meetings' })
      await meetings.locator('summary').first().click()
      await expect(meetings.getByText('Budget for the spring')).toBeVisible()
      await expect(meetings.getByText('Seven members were present.')).toBeHidden()
      await meetings.getByRole('tab', { name: 'Agenda' }).press('ArrowRight')
      await expect(meetings.getByRole('tab', { name: 'Minutes' })).toBeFocused()
      await expect(meetings.getByText('Seven members were present.')).toBeVisible()
      await expectNoBlockingViolations(page, 'main')
    } finally {
      // Newest first: the page, then the papers, then the meetings they belong to.
      for (const [collection, id] of made)
        await district.delete(`/api/${collection}/${id}?overrideLock=true`)
      await district.dispose()
    }
  })
})

test.describe('meeting reminders: the district’s setting', () => {
  test.skip(credentials === null, 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD')

  test('@a11y opens with its days filled in, and refuses days that make no sense', async ({
    page,
  }) => {
    await page.goto('/admin/globals/meeting-reminders')
    const second = page.getByLabel(/^Agenda: second reminder/)
    await expect(second).toHaveValue('2', { timeout: 30_000 })
    await expectNoBlockingViolations(page, 'main')
    await second.fill('9')
    await page.locator('#action-save').click()
    await expect(
      page.getByText('The second reminder must be closer to the meeting than the first.').first(),
    ).toBeVisible({ timeout: 20_000 })
  })
})
