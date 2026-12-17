import { THEME_FIELDS, accentFillTokens, brandFillTokens, toHexColor } from '@/lib/theme'

import type { Theme } from './types'

/**
 * Payload `theme` row -> the custom properties it overrides (`02` §4.4, `02` §11).
 *
 * PURE, and in its own file for the reason `menus.ts` is: `theme.ts` imports the Payload
 * config to run the query.
 *
 * ANY COLOR IS SERVED (Jason, 2026-11-18): only a value that is not a color is dropped — the
 * whole row then, since nothing in it can be trusted into a `style` attribute. With a brand
 * color, everything that sits ON a brand fill is derived from it (`brandFillTokens`: the fill's
 * text, its hover, the focus ring on it), so buttons and the skip link read whatever the color.
 * The brand color as link TEXT is the school's choice; the theme form warns under 4.5:1.
 */

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const NO_OVERRIDES: Theme = { tokens: {} }

export const toTheme = (doc: unknown): Theme => {
  if (!isRow(doc)) return NO_OVERRIDES

  const tokens: Record<string, string> = {}

  for (const [field, { token }] of Object.entries(THEME_FIELDS)) {
    const raw = doc[field]
    if (raw === null || raw === undefined || raw === '') continue

    const hex = toHexColor(raw)
    // Not a color: nothing here is safe to put in a style attribute.
    if (hex === null) return NO_OVERRIDES

    tokens[token] = hex
  }

  const brand = tokens['--color-brand']
  const accent = tokens['--color-accent']
  return {
    tokens: {
      ...tokens,
      ...(brand ? brandFillTokens(brand) : {}),
      ...(accent ? accentFillTokens(accent) : {}),
    },
  }
}

/** The only properties a site's stylesheet may set: its two colors and what derives from them. */
const THEME_PROPERTIES: ReadonlySet<string> = new Set([
  ...Object.values(THEME_FIELDS).map(({ token }) => token),
  ...Object.keys(brandFillTokens('#000000')),
  ...Object.keys(accentFillTokens('#000000')),
])

const EXACT_HEX = /^#[\da-f]{6}$/
/** The see-through brand over a photo (`--brand-overlay`) is the one `#rrggbbaa` value. */
const EXACT_HEX_ALPHA = /^#[\da-f]{8}$/
const valueFits = (property: string, value: string) =>
  property === '--brand-overlay' ? EXACT_HEX_ALPHA.test(value) : EXACT_HEX.test(value)

/**
 * A site's colors as its own small stylesheet, `/theme.css` (Jason, 2026-12-10) — in place of an
 * inline `style` on `<html>`, so a strict Content-Security-Policy needs no exception for inline
 * styles, and the CDN caches it like any file. Served outside the cascade layers, so it beats the
 * layered defaults in `tokens.css` whatever order the two load in.
 *
 * PURE. The last step into CSS, so it trusts nothing: only a known theme property with an exact
 * `#rrggbb` value is written. An unthemed site gets an empty file — the defaults apply.
 */
export const toThemeStylesheet = (theme: Theme): string => {
  const lines = Object.entries(theme.tokens)
    .filter(([property, value]) => THEME_PROPERTIES.has(property) && valueFits(property, value))
    .map(([property, value]) => `  ${property}: ${value};`)
  return lines.length === 0 ? '' : `:root {\n${lines.join('\n')}\n}\n`
}
