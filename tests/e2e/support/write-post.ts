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

  if (save === 'Send for approval' || (save instanceof RegExp && save.test('Send for approval'))) {
    await sendForApproval(page)
  } else {
    await page.locator('#save-controls').getByRole('button', { name: save }).first().click()
  }
  await page.waitForURL(/\/admin\/collections\/posts\/\d+/, { timeout: 20_000 })
  return /\/collections\/posts\/(\d+)/.exec(page.url())![1]!
}

/**
 * Press Send for approval, then confirm in its dialog (Jason, 2026-12-02: the dialog asks for an
 * optional comment for the district, as Publish does). `comment` is typed into it when given.
 */
export const sendForApproval = async (page: Page, comment?: string): Promise<void> => {
  const dialog = page.getByRole('dialog', { name: 'Send for approval' })
  // Payload's rich-text editor hands its words to the form when the browser is next idle (up to
  // 500 ms later — `useRunDeprioritized`, Payload 3.93). Send checks the form for words before its
  // dialog opens, so a press straight after typing can be refused with "Write the post before
  // sending it". Press again until the dialog opens, as a person would.
  await expect(async () => {
    if (!(await dialog.isVisible())) {
      await page.locator('#action-send-for-approval').click({ timeout: 2_000 })
    }
    await expect(dialog).toBeVisible({ timeout: 2_000 })
  }).toPass({ timeout: 15_000 })
  if (comment) await dialog.getByLabel('Comment for the district').fill(comment)
  await dialog.locator('#send-for-approval-confirm').click()
}
