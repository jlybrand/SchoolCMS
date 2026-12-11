import { expect, type Locator } from '@playwright/test'

/**
 * How a save button LOOKS, not just whether it is disabled (Jason, 2026-12-08: "the disabled button
 * bg color is not different enough … and the cursor is still a pointer"). Payload's greyed-out look
 * hangs on its own `btn--disabled` class, which our controls now carry with the `disabled`
 * attribute; this checks the result.
 */
export type ButtonLook = { cursor: string; background: string }

/**
 * Read once the button has SETTLED: Payload fades its fill between disabled and active, and a
 * color read mid-fade compared two in-between shades (seen 2026-12-11: 2.40, 1.24, 1.66 < 3 on
 * three runs of the same code).
 */
export const buttonLook = (button: Locator): Promise<ButtonLook> =>
  button.evaluate(async (el) => {
    await Promise.all(
      el
        .getAnimations()
        .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
        .map((animation) => animation.finished),
    )
    const style = getComputedStyle(el)
    return { cursor: style.cursor, background: style.backgroundColor }
  })

const luminance = (rgb: string): number => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map((v) => {
    const c = Number(v) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

/** WCAG's contrast ratio between two `rgb(…)` colors. */
export const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/**
 * Greyed out, plainly: disabled, the not-allowed cursor, and a fill at least 3:1 away from the
 * same button active — the non-text contrast bar (WCAG 1.4.11) used as "clearly different".
 */
export const expectLooksDisabled = async (button: Locator, active: ButtonLook) => {
  await expect(button).toBeDisabled()
  const look = await buttonLook(button)
  expect(look.cursor).toBe('not-allowed')
  expect(contrast(look.background, active.background)).toBeGreaterThanOrEqual(3)
}
