import { describe, expect, it } from 'vitest'

import { MENU_SHADES, menuColors } from '@/admin/Brand/menu-colors'
import { contrastRatio } from '@/lib/contrast'
import { mix } from '@/lib/theme'

/**
 * The side menu in the site's own colors (Jason, 2026-12-18). A school may pick ANY color, so what is held
 * here is held for all of them: the menu's words, its lines and its current item read on it.
 */
const STEPS = ['00', '33', '66', '99', 'cc', 'ff']
const EVERY = STEPS.flatMap((r) => STEPS.flatMap((g) => STEPS.map((b) => `#${r}${g}${b}`)))
const shade = (base: string, step: number) => mix(base, '#ffffff', step / 1000)

describe('menuColors', () => {
  it('reads whatever the main color: words 4.5:1, control lines 3:1', () => {
    for (const primary of EVERY) {
      const { base } = menuColors(primary, '#99a1e7')
      expect(contrastRatio(shade(base, 800), base), primary).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(shade(base, 1000), shade(base, 150)), primary).toBeGreaterThanOrEqual(
        4.5,
      )
      expect(contrastRatio(shade(base, 400), base), primary).toBeGreaterThanOrEqual(3)
    }
  })

  it('and whatever the second color, for the current item and the words on a button in it', () => {
    for (const primary of ['#2b3170', '#1e891e', '#000000', '#ffcc00', '#7a1f2b', '#ffffff'])
      for (const secondary of EVERY) {
        const { base, accent, accentHover, onAccent } = menuColors(primary, secondary)
        expect(contrastRatio(accent, base), `${primary} ${secondary}`).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(onAccent, accent)).toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(onAccent, accentHover)).toBeGreaterThanOrEqual(4.5)
      }
  })

  it('keeps a second color that already reads', () => {
    expect(menuColors('#2b3170', '#99a1e7').accent).toBe('#99a1e7')
    expect(menuColors('#1e891e', '#ffcc00').accent).toBe('#ffcc00')
  })

  it('the shades it is held to are the ones the stylesheet draws', () => {
    expect(MENU_SHADES).toContain(800)
    expect(MENU_SHADES).toHaveLength(21)
  })
})
