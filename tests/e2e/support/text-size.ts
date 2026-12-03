import type { Page } from '@playwright/test'

/** The smallest text anyone may be shown (Jason, 2026-12-02: "all font need to be at least 16px"). */
export const MIN_TEXT_PX = 16

/**
 * Every piece of VISIBLE text on the page under `MIN_TEXT_PX`, as "12px label.field-label: Email".
 * An element counts when it holds text of its own and is drawn — at least 2px each way, not
 * hidden — so a screen-reader-only label (clipped to 1px) is left out, as it is never seen.
 */
export const textUnderMinimum = (page: Page): Promise<string[]> =>
  page.evaluate((min) => {
    const found = new Set<string>()
    for (const el of document.querySelectorAll('body *')) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue
      const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim())
      if (!own) continue
      const box = el.getBoundingClientRect()
      if (box.width < 2 || box.height < 2) continue
      const style = getComputedStyle(el)
      if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0')
        continue
      const size = parseFloat(style.fontSize)
      if (size >= min) continue
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/)[0] : ''
      const text = el.textContent?.trim().slice(0, 40) ?? ''
      found.add(`${size}px ${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}: ${text}`)
    }
    return [...found]
  }, MIN_TEXT_PX)
