import { expect } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import { withFileFolder } from './support/file-folder'
import { schoolTest, tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * SVG uploads (Jason, 2026-12-11): the district's alone, served sandboxed. The rules are unit- and
 * integration-tested (`tests/unit/lib/resources.test.ts`, `tests/integration/resources.test.ts`); this checks
 * what only a real response and a real form show.
 */
const credentials = adminCredentials()
const SKIP = 'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD in .env'

const LOGO = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40" viewBox="0 0 120 40"><rect width="120" height="40" fill="#2b3170"/></svg>',
)

adminTest.describe('the district', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    'uploads an SVG; opened on its own address, it is sandboxed',
    async ({ page, baseURL }) => {
      const admin = page.request
      const tenant = await tenantIdFor(admin, 'a.localhost')
      const made = await admin.post('/api/resources?depth=0', {
        multipart: {
          file: { name: `logo-${Date.now()}.svg`, mimeType: 'image/svg+xml', buffer: LOGO },
          _payload: JSON.stringify(
            await withFileFolder(admin, { tenant, title: 'Logo', alt: 'School A logo' }),
          ),
        },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const doc = ((await made.json()) as { doc: { id: number; url: string } }).doc
      try {
        // On the admin's address and on the school's own, where the public sees it.
        for (const url of [doc.url, siteUrl(baseURL, 'a.localhost', doc.url)]) {
          const file = await page.request.get(url)
          expect(file.ok(), url).toBe(true)
          expect(file.headers()['content-type']).toContain('image/svg+xml')
          const policy = file.headers()['content-security-policy'] ?? ''
          expect(policy, url).toContain('sandbox')
          expect(policy, url).toContain("script-src 'none'")
        }
        // The district's file picker offers one.
        await page.goto('/admin/upload-file')
        await expect(page.getByLabel('The file')).toHaveAttribute('accept', /image\/svg\+xml/, {
          timeout: 20_000,
        })
      } finally {
        await admin.delete(`/api/resources/${doc.id}`)
      }
    },
  )
})

adminTest.describe('an SVG as a site’s logo', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    'one with only a viewBox — no width of its own — is drawn in the header and the footer (Jason, 2026-12-17)',
    async ({ page, baseURL }) => {
      const admin = page.request
      const tenant = await tenantIdFor(admin, 'a.localhost')
      const shapeOnly = Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320"><circle cx="160" cy="160" r="150" fill="#8a1c2b"/></svg>',
      )
      const made = await admin.post('/api/resources?depth=0', {
        multipart: {
          file: { name: `crest-${Date.now()}.svg`, mimeType: 'image/svg+xml', buffer: shapeOnly },
          _payload: JSON.stringify(
            await withFileFolder(admin, { tenant, title: 'Crest', alt: 'School A crest' }),
          ),
        },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const logo = ((await made.json()) as { doc: { id: number } }).doc.id
      const settings = (
        (await (
          await admin.get(`/api/settings?where[tenant][equals]=${tenant}&depth=0&limit=1`)
        ).json()) as { docs: { id: number; logo?: number | null; secondaryLogo?: number | null }[] }
      ).docs[0]!
      const was = { logo: settings.logo ?? null, secondaryLogo: settings.secondaryLogo ?? null }
      try {
        const set = await admin.patch(`/api/settings/${settings.id}?depth=0`, {
          data: { logo, secondaryLogo: logo },
        })
        expect(set.ok(), await set.text()).toBe(true)
        for (const width of [1280, 375]) {
          await page.setViewportSize({ width, height: 800 })
          await page.goto(siteUrl(baseURL, 'a.localhost', '/'))
          for (const where of ['header', 'footer']) {
            const img = page.locator(`${where} img[src*="crest-"]`).first()
            await expect(img, `${where} at ${width}`).toBeVisible({ timeout: 20_000 })
            const box = (await img.boundingBox())!
            expect(box.width, `${where} at ${width}`).toBeGreaterThan(30)
            // Round stays round: fitted, never stretched.
            expect(Math.abs(box.width - box.height), `${where} at ${width}`).toBeLessThan(2)
          }
        }
      } finally {
        await admin.patch(`/api/settings/${settings.id}?depth=0`, { data: was })
        await admin.delete(`/api/resources/${logo}`)
      }
    },
  )
})

schoolTest.describe('a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('is not offered SVG, and one sent anyway is refused in words', async ({ page }) => {
    await page.goto('/admin/upload-file')
    const file = page.getByLabel('The file')
    await expect(file).toHaveAttribute('accept', /image\/png/, { timeout: 20_000 })
    await expect(file).not.toHaveAttribute('accept', /svg/)

    const tenant = await tenantIdFor(page.request, 'a.localhost')
    const sent = await page.request.post('/api/resources?depth=0', {
      multipart: {
        file: { name: `logo-${Date.now()}.svg`, mimeType: 'image/svg+xml', buffer: LOGO },
        _payload: JSON.stringify(
          await withFileFolder(page.request, { tenant, title: 'Logo', alt: 'Our logo' }),
        ),
      },
    })
    expect(sent.status()).toBe(400)
    expect(await sent.text()).toContain('Only the district can upload an SVG')
  })
})
