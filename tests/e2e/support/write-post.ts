import { expect, type Page } from '@playwright/test'

/**
 * Write a new post on its own form — the headline and the words on one screen — and save it the
 * first time, which creates it (Jason, 2026-12-02). `save` is the button: "Send for approval" for
 * a school manager, "Save Draft" or "Publish" for the district. Returns the new post's id.
 */
export const writeNewPost = async (
  page: Page,
  { title, words, save }: { title: string; words: string; save: string | RegExp },
): Promise<string> => {
  await expect(page).toHaveURL(/\/admin\/collections\/posts\/create\?board=\d+$/, {
    timeout: 20_000,
  })
  const headline = page.locator('#field-title')
  await expect(headline).toBeEditable({ timeout: 20_000 })
  await headline.fill(title)

  // The body's editor, once it accepts input (as `paste-normalizer.spec.ts` finds it).
  const editor = page.locator('[contenteditable="true"]')
  await expect(editor).toHaveCount(1, { timeout: 20_000 })
  await expect(async () => {
    await editor.click()
    await editor.pressSequentially(words)
    await expect(editor).toContainText(words, { timeout: 1_000 })
  }).toPass({ timeout: 15_000 })

  await page.locator('.doc-controls').getByRole('button', { name: save }).first().click()
  await page.waitForURL(/\/admin\/collections\/posts\/\d+/, { timeout: 20_000 })
  return /\/collections\/posts\/(\d+)/.exec(page.url())![1]!
}
