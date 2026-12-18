import { describe, expect, it } from 'vitest'

import { toTheme, toThemeStylesheet } from '@/content/theme-tokens'
import { REQUIRED_CONTRAST_PAIRS, checkContrastPairs, contrastRatio } from '@/lib/contrast'
import {
  BRAND_TEXT_PAIRS,
  DEFAULT_COLOR_TOKENS,
  THEME_FIELDS,
  accentFillTokens,
  brandFillTokens,
  brandTextWarnings,
  checkThemeColors,
  describeBrandWarnings,
  describeThemeFailures,
  textOn,
  toHexColor,
} from '@/lib/theme'

import { readRootTokens } from '../helpers/tokens'

/**
 * Per-tenant theme validation (`02` §4.4, `07` §3).
 *
 * A school may pick ANY brand color (Jason, 2026-11-18). What it is used FOR decides the rest:
 *   - on a FILL (buttons, the skip link, today's date) the text on it, its hover and the focus
 *     ring are DERIVED — white where it reads, else black — so every fill pair passes, whatever
 *     the color. The sweep below proves it against the same manifest the token suite runs.
 *   - as TEXT (links) the color is the school's choice; AA depends on size and weight, which
 *     Jason judges. Under 4.5:1 the form WARNS (`brandTextWarnings`) — it no longer refuses.
 */

describe('DEFAULT_COLOR_TOKENS', () => {
  const css = readRootTokens()

  it('mirrors tokens.css exactly — for every token a contrast pair names', () => {
    /**
     * A tenant overrides one color; every pair it appears in is judged against the
     * platform's OTHER colors, so production needs their values without parsing CSS. This
     * is the drift guard that makes a TypeScript mirror honest: change `tokens.css` alone
     * and this fails.
     */
    const named = new Set(
      REQUIRED_CONTRAST_PAIRS.flatMap((pair) => [pair.foreground, pair.background]),
    )

    expect(Object.keys(DEFAULT_COLOR_TOKENS).sort()).toEqual([...named].sort())
    for (const token of named) {
      expect(DEFAULT_COLOR_TOKENS[token], token).toBe(css[token])
    }
  })

  it('every themeable field targets a token the stylesheet declares', () => {
    // A field pointed at a misspelt token would save, validate, render — and change nothing.
    for (const { token } of Object.values(THEME_FIELDS)) {
      expect(css[token], token).toBeDefined()
    }
  })

  it('a school has a primary and a secondary color, and nothing else', () => {
    expect(THEME_FIELDS).toEqual({
      primaryColor: { token: '--color-brand' },
      secondaryColor: { token: '--color-accent' },
    })
  })
})

describe('toHexColor', () => {
  it.each([
    ['#0f4c81', '#0f4c81'],
    ['#0F4C81', '#0f4c81'],
    ['  #0f4c81 ', '#0f4c81'],
    // Expanded, so one color has one spelling in the database and in the markup.
    ['#abc', '#aabbcc'],
  ])('normalizes %j', (input, expected) => {
    expect(toHexColor(input)).toBe(expected)
  })

  it.each([
    ['0f4c81'],
    ['#0f4c8'],
    ['#0f4c81ff'],
    ['navy'],
    ['rgb(15, 76, 129)'],
    ['var(--color-text)'],
    // The value lands in a style attribute. Anything that is not six hex digits is not a color.
    ['#0f4c81;background:url(https://evil.example)'],
    ['#0f4c81}</style><script>'],
    [''],
    [null],
    [undefined],
    [0x0f4c81],
  ])('refuses %j', (input) => {
    expect(toHexColor(input)).toBeNull()
  })
})

describe('checkThemeColors — refuses only what is not a color (Jason, 2026-11-18)', () => {
  it('accepts any color as the main one — #1e891e, school-bus yellow, white', () => {
    for (const primaryColor of ['#1e891e', '#ffcc00', '#ffffff', '#000000', '#0f4c81'])
      expect(checkThemeColors({ primaryColor }), primaryColor).toEqual([])
  })

  it('accepts any second color', () => {
    expect(checkThemeColors({ secondaryColor: '#ffcc00' })).toEqual([])
  })

  it('refuses a value that is not a color, on either field', () => {
    for (const value of ['blue', '#12345', '#0f4c81;background:red', 'rgb(0,0,0)'])
      for (const field of ['primaryColor', 'secondaryColor'] as const)
        expect(checkThemeColors({ [field]: value }), `${field} ${value}`).toHaveLength(1)
  })

  it('ignores absent and empty overrides — they mean "use the default"', () => {
    expect(checkThemeColors({})).toEqual([])
    expect(checkThemeColors({ primaryColor: null, secondaryColor: '' })).toEqual([])
  })
})

describe('describeThemeFailures', () => {
  it('names a malformed value as malformed, with an example', () => {
    expect(describeThemeFailures(checkThemeColors({ primaryColor: 'blue' }))).toBe(
      'Enter the color as a # followed by six letters or numbers, like #0f4c81.',
    )
    expect(describeThemeFailures([])).toBe('')
  })
})

describe('textOn — the text that reads on a fill', () => {
  it('white on a dark fill, black on a light one', () => {
    expect(textOn('#0f4c81')).toBe('#ffffff')
    expect(textOn('#ffcc00')).toBe('#000000')
  })

  it('white wherever it reads, even where black reads a little better (Jason, 2026-12-18)', () => {
    // Summerville's green: white 4.51:1, black 4.65:1.
    expect(contrastRatio('#000000', '#1e891e')).toBeGreaterThan(contrastRatio('#ffffff', '#1e891e'))
    expect(textOn('#1e891e')).toBe('#ffffff')
    // A shade lighter and white no longer reads: black.
    expect(contrastRatio('#ffffff', '#228c22')).toBeLessThan(4.5)
    expect(textOn('#228c22')).toBe('#000000')
  })

  it('reaches 4.5:1 on EVERY fill — pure black is why: near-black tops out near 4.2:1', () => {
    for (let v = 0; v <= 255; v += 5) {
      for (const hex of [
        gray(v),
        rgb(v, 0, 0),
        rgb(0, v, 0),
        rgb(0, 0, v),
        rgb(v, v, 0),
        rgb(0, v, v),
      ]) {
        expect(contrastRatio(textOn(hex), hex), hex).toBeGreaterThanOrEqual(4.5)
      }
    }
  })
})

describe('brandFillTokens — everything that sits ON the brand color, derived', () => {
  it('a dark brand: white text, a dark hover, a white focus ring', () => {
    expect(brandFillTokens('#0f4c81')).toMatchObject({
      '--color-brand-contrast': '#ffffff',
      '--color-brand-hover': '#14172e',
      '--focus-ring-color-on-brand': '#ffffff',
    })
  })

  it('a light TINT of the brand, for icon chips and photo placeholders (Bold Plus, 2026-12-10)', () => {
    // 88% of the way to white: #0f4c81 → #e2eaf0. Light enough that body text reads on it.
    expect(brandFillTokens('#0f4c81')['--color-brand-tint']).toBe('#e2eaf0')
    expect(brandFillTokens('#2b3170')['--color-brand-tint']).toBe('#e6e6ee')
  })

  it('BRAND AS TEXT keeps the brand color when it already reads on every light surface', () => {
    expect(brandFillTokens('#2b3170')['--color-brand-text']).toBe('#2b3170')
    expect(brandFillTokens('#7a1f2b')['--color-brand-text']).toBe('#7a1f2b')
  })

  it('BRAND AS TEXT darkens a light brand until it reads — the footer never shows faint text', () => {
    for (const brand of ['#ffcc00', '#1e891e', '#99a1e7', '#ffffff']) {
      const text = brandFillTokens(brand)['--color-brand-text']!
      for (const surface of ['#ffffff', '#f5f6fb', '#f6f7f9']) {
        expect(contrastRatio(text, surface), `${brand} on ${surface}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  /**
   * THE BAND OVER A PHOTO (Principal's message, Jason 2026-12-14): the brand color, see-through so
   * the photo shows — but only as far as its text still reads whatever the photo is. The worst a
   * photo can be under it is pure black or pure white, so both are checked.
   */
  const overlayAlpha = (overlay: string) => Number.parseInt(overlay.slice(7, 9), 16) / 255
  const blend = (overlay: string, under: string) => {
    const a = overlayAlpha(overlay)
    const ch = (h: string, i: number) => Number.parseInt(h.slice(i, i + 2), 16)
    return `#${[1, 3, 5]
      .map((i) => Math.round(ch(under, i) + (ch(overlay, i) - ch(under, i)) * a))
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')}`
  }

  it('THE OVERLAY: the school color 80% see-through, WHITE text 4.5:1 over any photo (Jason, 2026-12-14)', () => {
    for (let v = 0; v <= 255; v += 15) {
      for (const brand of [
        gray(v),
        rgb(v, 0, 0),
        rgb(0, v, 0),
        rgb(0, 0, v),
        '#2b3170',
        '#ffcc00',
        '#1e891e',
      ]) {
        const overlay = brandFillTokens(brand)['--brand-overlay']!
        expect(overlay, brand).toMatch(/^#[\da-f]{6}cc$/)
        for (const under of ['#000000', '#ffffff']) {
          expect(
            contrastRatio('#ffffff', blend(overlay, under)),
            `${brand} over ${under}`,
          ).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })

  it('a dark school color is kept as it is; a lighter one is deepened just enough', () => {
    expect(brandFillTokens('#2b3170')['--brand-overlay']).toBe('#2b3170cc')
    expect(brandFillTokens('#7a1f2b')['--brand-overlay']).toBe('#7a1f2bcc')
    const green = brandFillTokens('#1e891e')['--brand-overlay']!
    expect(green).not.toBe('#1e891ecc')
    // Still green: the deepened color keeps the school's hue, darker.
    const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(green.slice(i, i + 2), 16))
    expect(g).toBeGreaterThan(r!)
    expect(g).toBeGreaterThan(b!)
  })

  it('a light brand: black text, a LIGHTER hover (more contrast, not less), a black ring', () => {
    const tokens = brandFillTokens('#ffcc00')
    expect(tokens['--color-brand-contrast']).toBe('#000000')
    expect(tokens['--focus-ring-color-on-brand']).toBe('#000000')
    const hover = tokens['--color-brand-hover']!
    expect(contrastRatio('#000000', hover)).toBeGreaterThan(contrastRatio('#000000', '#ffcc00'))
  })

  it('THE GUARANTEE: with any brand color, every pair except brand-as-link-text passes', () => {
    const notText = REQUIRED_CONTRAST_PAIRS.filter((pair) => !BRAND_TEXT_PAIRS.includes(pair.label))
    for (let v = 0; v <= 255; v += 15) {
      for (const brand of [
        gray(v),
        rgb(v, 0, 0),
        rgb(0, v, 0),
        rgb(0, 0, v),
        rgb(255, v, 0),
        '#1e891e',
      ]) {
        const tokens: Record<string, string> = {
          ...DEFAULT_COLOR_TOKENS,
          '--color-brand': brand,
          ...brandFillTokens(brand),
        }
        expect(
          checkContrastPairs(notText, (token) => tokens[token]!),
          brand,
        ).toEqual([])
      }
    }
  })
})

describe('accentFillTokens — the SECONDARY color as a box behind words (Jason, 2026-12-17)', () => {
  const COLORS = [
    '#ffcc00',
    '#1e891e',
    '#99a1e7',
    '#ffffff',
    '#000000',
    '#7a1f2b',
    '#0f4c81',
    '#f28c28',
  ]

  it('text on it reads, whatever the color', () => {
    for (const accent of COLORS) {
      const tokens = accentFillTokens(accent)
      expect(
        contrastRatio(tokens['--color-accent-contrast']!, accent),
        accent,
      ).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('body text reads on its light tint, whatever the color', () => {
    for (const accent of COLORS) {
      const tint = accentFillTokens(accent)['--color-accent-tint']!
      expect(contrastRatio('#14172e', tint), accent).toBeGreaterThanOrEqual(4.5)
    }
    expect(accentFillTokens('#99a1e7')['--color-accent-tint']).toBe('#f3f4fc')
  })

  it('a site with a secondary color serves both', async () => {
    const { toTheme } = await import('@/content/theme-tokens')
    expect(toTheme({ secondaryColor: '#ffcc00' }).tokens).toMatchObject({
      '--color-accent': '#ffcc00',
      '--color-accent-contrast': '#000000',
    })
  })
})

describe('brandTextWarnings — a warning, never a refusal', () => {
  it('none for a color that reads as link text on every surface', () => {
    expect(brandTextWarnings({ primaryColor: '#0f4c81' })).toEqual([])
    expect(brandTextWarnings({})).toEqual([])
    expect(brandTextWarnings({ primaryColor: 'blue' })).toEqual([])
  })

  it('#1e891e: fine on white, under 4.5:1 on the grey surfaces — and says so', () => {
    const warnings = brandTextWarnings({ primaryColor: '#1e891e' })
    // The page behind Bold Plus's cards is a grey surface too (2026-12-10).
    expect(warnings.map((w) => w.label)).toEqual([
      'link text on raised surface',
      'link text on the page',
    ])
    expect(warnings[0]!.ratio).toBeLessThan(4.5)
    expect(warnings[0]!.ratio).toBeGreaterThan(4)
  })

  it('the warning in plain words: the numbers, and that large or bold text needs only 3:1', () => {
    const text = describeBrandWarnings(brandTextWarnings({ primaryColor: '#ffcc00' }))
    expect(text).toContain('normal-size text')
    expect(text).toContain('3:1')
    expect(text).toMatch(/\d\.\d:1/)
    expect(describeBrandWarnings([])).toBe('')
  })
})

describe('toTheme', () => {
  it('maps a color and DERIVES what sits on it', () => {
    expect(toTheme({ id: 1, tenant: 2, primaryColor: '#7A1F2B' })).toEqual({
      tokens: { '--color-brand': '#7a1f2b', ...brandFillTokens('#7a1f2b') },
    })
  })

  it.each([
    [null],
    [undefined],
    [{}],
    ['theme'],
    [[]],
    [{ primaryColor: null }],
    [{ primaryColor: '' }],
  ])('yields no overrides for %j — a tenant with no theme renders the default palette', (doc) => {
    expect(toTheme(doc)).toEqual({ tokens: {} })
  })

  it('serves a low-contrast color — the school’s choice (Jason, 2026-11-18)', () => {
    expect(toTheme({ primaryColor: '#1e891e' }).tokens['--color-brand']).toBe('#1e891e')
    expect(toTheme({ primaryColor: '#ffcc00' }).tokens['--color-brand-contrast']).toBe('#000000')
  })

  it('drops a value that is not a color — nothing unsafe reaches a style attribute', () => {
    expect(toTheme({ primaryColor: '#0f4c81;background:red' })).toEqual({ tokens: {} })
  })

  it('maps both colors', () => {
    expect(toTheme({ primaryColor: '#14532d', secondaryColor: '#FC0' }).tokens).toMatchObject({
      '--color-brand': '#14532d',
      '--color-accent': '#ffcc00',
    })
  })

  it('a secondary color alone is a theme, and derives only what reads on it (Jason, 2026-12-17)', () => {
    expect(toTheme({ secondaryColor: '#ffcc00' })).toEqual({
      tokens: { '--color-accent': '#ffcc00', ...accentFillTokens('#ffcc00') },
    })
  })

  it('emits only known custom properties — no field on the row can name its own', () => {
    const theme = toTheme({ primaryColor: '#7a1f2b', '--color-surface': '#000000', extra: '#000' })
    expect(Object.keys(theme.tokens).sort()).toEqual(
      ['--color-brand', ...Object.keys(brandFillTokens('#7a1f2b'))].sort(),
    )
  })
})

const hex2 = (n: number) => n.toString(16).padStart(2, '0')
function rgb(r: number, g: number, b: number) {
  return `#${hex2(r)}${hex2(g)}${hex2(b)}`
}
function gray(v: number) {
  return rgb(v, v, v)
}

describe('toThemeStylesheet — a site’s colors as its own small stylesheet (Jason, 2026-12-10)', () => {
  it('writes the theme’s properties on :root, one per line', () => {
    const css = toThemeStylesheet(toTheme({ primaryColor: '#7a1f2b', secondaryColor: '#c9a227' }))
    expect(css).toMatch(/^:root \{\n/)
    expect(css).toContain('  --color-brand: #7a1f2b;\n')
    expect(css).toContain('  --color-accent: #c9a227;\n')
    expect(css).toContain('  --color-brand-text: #7a1f2b;\n')
    expect(css.trimEnd().endsWith('}')).toBe(true)
  })

  it('writes the see-through brand for a band over a photo — the one #rrggbbaa value', () => {
    const css = toThemeStylesheet(toTheme({ primaryColor: '#7a1f2b' }))
    expect(css).toContain('  --brand-overlay: #7a1f2bcc;\n')
    // An 8-digit value anywhere else is still refused.
    expect(
      toThemeStylesheet({
        tokens: { '--color-brand': '#7a1f2bcc', '--brand-overlay': '#7a1f2b80' },
      }),
    ).toBe(':root {\n  --brand-overlay: #7a1f2b80;\n}\n')
  })

  it('the default band (no site colors) is what the platform navy derives', () => {
    expect(readRootTokens()['--brand-overlay']).toBe(brandFillTokens('#2b3170')['--brand-overlay'])
  })

  it('an unthemed site gets an empty stylesheet — the defaults in tokens.css apply', () => {
    expect(toThemeStylesheet({ tokens: {} })).toBe('')
  })

  it('drops any property that is not a known theme token or any value that is not a hex color', () => {
    // toTheme never produces these; the writer still refuses them, as the last step into CSS.
    const css = toThemeStylesheet({
      tokens: {
        '--color-brand': '#7a1f2b',
        '--color-surface': '#000000',
        '--color-accent': 'red;} body{display:none',
      },
    })
    expect(css).toContain('--color-brand: #7a1f2b;')
    expect(css).not.toContain('--color-surface')
    expect(css).not.toContain('display')
  })
})
