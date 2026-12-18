import { contrastRatio } from '@/lib/contrast'
import { brandFillTokens, mix, textOn } from '@/lib/theme'

/**
 * The admin's dark parts in the SITE'S colors (Jason, 2026-12-18) — PURE: the band across the dashboard
 * (`BrandBand`) and the side menu (`ActionNav`), one color between them. As the Leader's message on the
 * public site: the site's color at `--brand-overlay`'s strength over a dark base, deepened further only for a
 * color so bright that the menu's lines would not show. Everything else in the menu is that shade
 * lightened (`admin-brand.css`), or the site's second color, lightened only as far as it takes to read.
 */

/** The public site's ink (`--color-text`), the dark base under the Leader's message. */
const INK = '#14172e'
const WHITE = '#ffffff'
const BLACK = '#000000'
const TEXT = 4.5
const LINES = 3

/** Payload's elevation steps, each drawn as the base that far toward white, in thousandths. */
export const MENU_SHADES: readonly number[] = Array.from({ length: 21 }, (_, i) => i * 50)

export type MenuColors = { base: string; accent: string; accentHover: string; onAccent: string }

/** `color` a step at a time toward white, until it reads on `base`. White reads on every base. */
const readable = (color: string, base: string): string => {
  for (let step = 0; step < 20; step += 1) {
    const lighter = mix(color, WHITE, step / 20)
    if (contrastRatio(lighter, base) >= TEXT) return lighter
  }
  return WHITE
}

/** `shade` a step at a time toward black, until the menu's fainter words (800) and its lines (400) show on it. */
const deepened = (shade: string): string => {
  for (let step = 0; step < 20; step += 1) {
    const darker = mix(shade, BLACK, step / 20)
    const on = (at: number) => contrastRatio(mix(darker, WHITE, at / 1000), darker)
    if (on(800) >= TEXT && on(400) >= LINES) return darker
  }
  return BLACK
}

export const menuColors = (primary: string, secondary: string): MenuColors => {
  const veil = brandFillTokens(primary)['--brand-overlay']!
  // `#rrggbbaa`: the color, and how strong it is over the base.
  const base = deepened(mix(INK, veil.slice(0, 7), Number.parseInt(veil.slice(7), 16) / 255))
  const accent = readable(secondary, base)
  const onAccent = textOn(accent)
  // Away from its own text, so the words on a button read on the hover too.
  const accentHover = mix(accent, onAccent === WHITE ? BLACK : WHITE, 0.25)
  return { base, accent, accentHover, onAccent }
}
