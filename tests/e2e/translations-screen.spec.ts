import { expect, type Page } from '@playwright/test'

import { adminCredentials, adminTest } from './support/admin-session'
import { expectNoBlockingViolations } from './support/fixture-pages'
import { SCHOOL_HOSTNAME, schoolTest, tenantIdFor } from './support/school-session'
import { siteUrl } from './support/site-url'

/**
 * "Translations" (Phase 7 PR 3; Jason, 2026-12-08/09): a page's sentences, English beside Spanish,
 * each corrected in the usual text editor. A correction shows on the public page at once; one that
 * loses a sentence's link is refused in words; removing it returns the machine's. Built, then locked
 * here (CLAUDE.md: admin views are not test-first). Precedence and the tag check are unit- and
 * integration-tested.
 */

const credentials = adminCredentials()
const SKIP =
  'No SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD — set them in .env and re-run `pnpm run seed`.'

const paragraph = (children: unknown[]) => ({ type: 'paragraph', version: 1, children })
const text = (t: string) => ({ type: 'text', version: 1, text: t })

const stamp = () => `${Date.now()}-${Math.floor(Math.random() * 1e6)}`

adminTest.describe('correcting a translation', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y a sentence corrected, shown on the site, refused if its link is lost, and removed',
    async ({ page, baseURL }) => {
      const id = stamp()
      const plain = `Forms are due Friday ${id}.`
      const linked = `Read the supply list ${id}.`
      const made = await page.request.post('/api/pages?depth=0', {
        data: {
          tenant: await tenantIdFor(page.request, SCHOOL_HOSTNAME),
          title: `Supplies ${id}`,
          slug: `supplies-${id}`,
          visibility: 'public',
          _status: 'published',
          layout: [
            {
              blockType: 'richText',
              content: {
                root: {
                  type: 'root',
                  version: 1,
                  children: [
                    paragraph([text(plain)]),
                    paragraph([
                      text('Read the '),
                      {
                        type: 'link',
                        version: 3,
                        fields: {
                          linkType: 'custom',
                          url: 'https://example.org/list',
                          newTab: false,
                        },
                        children: [text('supply list')],
                      },
                      text(` ${id}.`),
                    ]),
                  ],
                },
              },
            },
          ],
        },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const doc = (await made.json()).doc as { id: number; slug: string }
      const spanish = siteUrl(baseURL, SCHOOL_HOSTNAME, `/es/${doc.slug}`)
      try {
        // The Spanish page once, so the (fake) engine's translations are stored.
        await page.goto(spanish)
        await expect(page.getByRole('main')).toContainText(`[es] ${plain}`)

        // From the page's own toolbar.
        await page.goto(`/admin/collections/pages/${doc.id}`)
        // Pressed again if a press lands before the page is ready for it (busy runs).
        const toTranslations = new RegExp(`/admin/translations\\?collection=pages&id=${doc.id}`)
        await expect(async () => {
          if (!toTranslations.test(page.url())) {
            await page.locator('#page-toolbar-translations').click({ timeout: 5_000 })
          }
          await expect(page).toHaveURL(toTranslations, { timeout: 5_000 })
        }).toPass({ timeout: 30_000 })
        await page.goto(`/admin/translations?collection=pages&id=${doc.id}&locale=es`)
        const plainRow = page.getByRole('row').filter({ hasText: plain })
        await expect(plainRow).toContainText('Machine translation', { timeout: 20_000 })

        // Correct it in the editor.
        await plainRow.getByRole('button', { name: /^Correct/ }).click()
        const editor = plainRow.getByRole('textbox', { name: 'Correction in Español' })
        await expect(editor).toBeVisible()
        await expectNoBlockingViolations(page, '#translations')
        await editor.click()
        await page.keyboard.press('Control+A')
        await page.keyboard.type(`Los formularios vencen el viernes ${id}.`)
        await plainRow.getByRole('button', { name: 'Save correction' }).click()
        await expect(plainRow).toContainText('Corrected by the district', { timeout: 20_000 })
        await expect(plainRow).toContainText(`Los formularios vencen el viernes ${id}.`)

        // On the site, at once.
        await expect(async () => {
          await page.goto(spanish)
          await expect(page.getByRole('main')).toContainText(
            `Los formularios vencen el viernes ${id}.`,
            { timeout: 2_000 },
          )
        }).toPass({ timeout: 20_000 })

        // A linked sentence retyped wholesale loses its link: refused, in words, nothing saved.
        await page.goto(`/admin/translations?collection=pages&id=${doc.id}&locale=es`)
        const linkedRow = page.getByRole('row').filter({ hasText: linked })
        await linkedRow.getByRole('button', { name: /^Correct/ }).click()
        const linkedEditor = linkedRow.getByRole('textbox', { name: 'Correction in Español' })
        await linkedEditor.click()
        await page.keyboard.press('Control+A')
        await page.keyboard.type('Lea la lista.')
        await linkedRow.getByRole('button', { name: 'Save correction' }).click()
        await expect(linkedRow.getByRole('alert')).toContainText('Keep each highlighted part')
        await linkedRow.getByRole('button', { name: 'Cancel' }).click()
        await expect(linkedRow).toContainText('Machine translation')

        // Removed: the machine's again.
        await plainRow.getByRole('button', { name: /^Remove correction/ }).click()
        await expect(plainRow).toContainText('Machine translation', { timeout: 20_000 })
      } finally {
        await page.request.delete(`/api/pages/${doc.id}`)
      }
    },
  )
})

adminTest.describe('site words and menus (PR 3b)', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y found by its English, corrected, shown on every site, removed',
    async ({ page, baseURL }) => {
      const about = siteUrl(baseURL, SCHOOL_HOSTNAME, '/es/about')
      const skip = page.locator('a[href="#main-content"]').first()
      // The site's own words once in Spanish, so the (fake) engine's translations are stored.
      await page.goto(about)
      await expect(skip).toHaveText('[es] Skip to main content')

      // Where the side menu's "Translations" leads (its link is checked in side-nav.spec.ts).
      await page.goto('/admin/translations')
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Site words and menus')
      await expect(page.getByRole('link', { name: 'Words to keep in English' })).toHaveAttribute(
        'href',
        '/admin/collections/glossary-terms',
      )
      await page.getByLabel('Find English words').fill('skip to main')
      await page.getByRole('button', { name: 'Find', exact: true }).click()
      const row = page.getByRole('row').filter({ hasText: 'Skip to main content' })
      await expect(row).toContainText('Machine translation', { timeout: 20_000 })
      await expect(page.getByRole('row')).toHaveCount(2) // the header and this one
      await expectNoBlockingViolations(page, '#translations')

      const corrected = `Ir al contenido ${Date.now()}`
      await row.getByRole('button', { name: /^Correct/ }).click()
      await row.getByRole('textbox', { name: 'Correction in Español' }).click()
      await page.keyboard.press('Control+A')
      await page.keyboard.type(corrected)
      await row.getByRole('button', { name: 'Save correction' }).click()
      await expect(row).toContainText('Corrected by the district', { timeout: 20_000 })

      try {
        await expect(async () => {
          await page.goto(about)
          await expect(skip).toHaveText(corrected, { timeout: 2_000 })
        }).toPass({ timeout: 20_000 })
      } finally {
        await page.goto('/admin/translations?q=skip+to+main')
        const again = page.getByRole('row').filter({ hasText: 'Skip to main content' })
        await again.getByRole('button', { name: /^Remove correction/ }).click()
        await expect(again).toContainText('Machine translation', { timeout: 20_000 })
      }
    },
  )
})

adminTest.describe('the review hold (PR 4)', () => {
  adminTest.skip(credentials === null, SKIP)

  adminTest(
    '@a11y held in English until checked; checked, it is translated; changed, held again',
    async ({ page, baseURL }) => {
      const id = stamp()
      const body = (t: string) => [
        {
          blockType: 'richText',
          content: { root: { type: 'root', version: 1, children: [paragraph([text(t)])] } },
        },
      ]
      const made = await page.request.post('/api/pages?depth=0', {
        data: {
          tenant: await tenantIdFor(page.request, SCHOOL_HOSTNAME),
          title: `Enrollment ${id}`,
          slug: `enrollment-${id}`,
          visibility: 'public',
          requiresTranslationReview: true,
          _status: 'published',
          layout: body(`Bring a birth certificate ${id}.`),
        },
      })
      expect(made.ok(), await made.text()).toBe(true)
      const doc = (await made.json()).doc as { id: number; slug: string }
      const spanish = siteUrl(baseURL, SCHOOL_HOSTNAME, `/es/${doc.slug}`)
      const screen = `/admin/translations?collection=pages&id=${doc.id}&locale=es`
      try {
        // Held: English, said so, and marked English for screen readers.
        await page.goto(spanish)
        await expect(page.getByRole('note')).toContainText('[es] This page has not been checked')
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Enrollment ${id}`)
        await expect(page.locator('div[lang="en"] h1')).toHaveCount(1)
        await expectNoBlockingViolations(page, 'body')

        // Checked on its Translations screen.
        await page.goto(screen)
        const review = page.locator('#translation-review')
        await expect(review).toContainText('Held in English in Español', { timeout: 20_000 })
        // Something to check, though visitors have only seen the English: translated on opening.
        await expect(
          page.getByRole('row').filter({ hasText: `Bring a birth certificate ${id}.` }),
        ).toContainText('Machine translation')
        await expectNoBlockingViolations(page, '#translations')
        await review.getByRole('button', { name: 'Mark as checked' }).click()
        await expect(review).toContainText('Checked by', { timeout: 20_000 })

        await expect(async () => {
          await page.goto(spanish)
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(
            `[es] Enrollment ${id}`,
            {
              timeout: 2_000,
            },
          )
        }).toPass({ timeout: 20_000 })

        // The English changes: the check no longer covers it.
        const changed = await page.request.patch(`/api/pages/${doc.id}?depth=0`, {
          data: {
            layout: body(`Bring a birth certificate and a lease ${id}.`),
            _status: 'published',
          },
        })
        expect(changed.ok(), await changed.text()).toBe(true)
        await page.goto(screen)
        await expect(page.locator('#translation-review')).toContainText(
          'The English changed after it was checked',
          { timeout: 20_000 },
        )
      } finally {
        await page.request.delete(`/api/pages/${doc.id}`)
      }
    },
  )
})

schoolTest.describe('a school manager', () => {
  schoolTest.skip(credentials === null, SKIP)

  schoolTest('is sent home from Translations', async ({ page }: { page: Page }) => {
    await page.goto('/admin/translations?collection=pages&id=1&locale=es')
    await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 20_000 })
  })
})
