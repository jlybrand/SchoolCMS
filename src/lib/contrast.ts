/**
 * Token-level contrast validation (`07` §3).
 *
 * The design suite makes a specific promise: per-tenant palettes are validated against AA
 * contrast **at token level, so a school cannot pick a brand color that fails**. That is
 * only meaningful if one function answers the question everywhere it is asked —
 *
 *   - `tests/unit/tokens.test.ts` runs it over the shipped defaults in `tokens.css`
 *   - `src/lib/theme.ts` runs it over a tenant's overrides, before they can be saved and
 *     again before they are rendered (`03` §5)
 *
 * — because two implementations would eventually disagree, and the one that disagreed
 * generously would be the one that let a failing palette ship.
 *
 * Deliberately dependency-free and deliberately narrow: hex only, no alpha, no `var()`
 * indirection. Every case it cannot evaluate is reported as a failure rather than skipped
 * (see `checkContrastPairs`). A checker that quietly ignores what it does not understand
 * shrinks its own gate over time.
 */

export type Rgb = { readonly r: number; readonly g: number; readonly b: number }

const HEX = /^#([\da-f]{3}|[\da-f]{6})$/i

/**
 * Hex only — `#rgb` or `#rrggbb`.
 *
 * `#rrggbbaa` is rejected rather than composited: the contrast of a translucent color
 * depends on whatever is painted behind it, which a token does not know. Named colors and
 * `rgb()`/`hsl()` are rejected because the theme UI produces hex, and a parser that guesses
 * at the rest would be a parser nobody can reason about.
 */
export const parseHexColor = (value: string): Rgb | null => {
  const trimmed = value.trim()
  if (!HEX.test(trimmed)) return null

  const digits = trimmed.slice(1)
  const pairs =
    digits.length === 3
      ? [...digits].map((digit) => `${digit}${digit}`)
      : [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 6)]

  const [r, g, b] = pairs.map((pair) => Number.parseInt(pair, 16))
  return { r: r ?? 0, g: g ?? 0, b: b ?? 0 }
}

/** WCAG 2.x relative luminance (sRGB). 0 for black, 1 for white. */
export const relativeLuminance = ({ r, g, b }: Rgb): number => {
  const linear = (channel: number) => {
    const srgb = channel / 255
    return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
  }

  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

/**
 * WCAG 2.x contrast ratio, 1–21. Symmetric in its arguments.
 *
 * Throws on a color it cannot evaluate. The alternative — returning a number — would mean
 * a typo'd token reporting conformance the platform does not have.
 */
export const contrastRatio = (a: string, b: string): number => {
  const first = parseHexColor(a)
  const second = parseHexColor(b)
  if (!first) throw new Error(`Cannot evaluate contrast: unsupported color value "${a}"`)
  if (!second) throw new Error(`Cannot evaluate contrast: unsupported color value "${b}"`)

  const lighter = Math.max(relativeLuminance(first), relativeLuminance(second))
  const darker = Math.min(relativeLuminance(first), relativeLuminance(second))

  return (lighter + 0.05) / (darker + 0.05)
}

/**
 * AA thresholds.
 *
 * `largeText` is 18pt / 14pt bold or larger (1.4.3); `nonText` covers UI component
 * boundaries, meaningful graphics and focus indicators (1.4.11, 2.4.11).
 */
export const CONTRAST_MINIMUMS = {
  bodyText: 4.5,
  largeText: 3,
  nonText: 3,
} as const

export type ContrastRequirement = keyof typeof CONTRAST_MINIMUMS

/** A pair of token *names* — resolved by the caller, so defaults and tenant overrides share one manifest. */
export type ContrastPair = {
  readonly label: string
  readonly foreground: string
  readonly background: string
  readonly requirement: ContrastRequirement
}

export type ContrastFailure = {
  readonly label: string
  readonly foreground: string
  readonly background: string
  readonly required: number
  readonly reason: 'unresolved-token' | 'unevaluable-color' | 'insufficient-contrast'
  /** Absent when the pair could not be evaluated at all. */
  readonly ratio?: number
}

export type TokenResolver = (token: string) => string | undefined

/**
 * Checks every pair and returns *all* failures.
 *
 * All of them, not the first: a school submitting a brand palette needs to see everything
 * that has to change, and one-at-a-time correction of a color scheme is how a validator
 * becomes the thing people work around.
 */
export const checkContrastPairs = (
  pairs: readonly ContrastPair[],
  resolve: TokenResolver,
): ContrastFailure[] => {
  const failures: ContrastFailure[] = []

  for (const { label, foreground, background, requirement } of pairs) {
    const required = CONTRAST_MINIMUMS[requirement]
    const base = { label, foreground, background, required }

    const foregroundValue = resolve(foreground)
    const backgroundValue = resolve(background)

    if (foregroundValue === undefined || backgroundValue === undefined) {
      failures.push({ ...base, reason: 'unresolved-token' })
      continue
    }

    let ratio: number
    try {
      ratio = contrastRatio(foregroundValue, backgroundValue)
    } catch {
      failures.push({ ...base, reason: 'unevaluable-color' })
      continue
    }

    // Rounded to two decimals before comparison, matching how every contrast tool reports
    // a ratio. Without this a 4.4996 reads as "4.50:1, failed" in the message, which sends
    // whoever sees it looking for a bug in the checker.
    if (Math.round(ratio * 100) / 100 < required) {
      failures.push({ ...base, reason: 'insufficient-contrast', ratio })
    }
  }

  return failures
}

/**
 * The pairs that must hold for the default palette and for every tenant theme.
 *
 * A color token that appears in no pair is a color token free to drift below AA, so the
 * token suite asserts this manifest covers all of them. Two tokens are excluded there by
 * name, with reasons:
 *
 *   - `--color-border` is a decorative hairline. 1.4.11 covers the boundaries of
 *     *interactive components* and meaningful graphics, not every rule on the page; forcing
 *     3:1 here would mean heavy grey lines between every section for no accessibility gain.
 *     Interactive boundaries use `--color-border-strong`, which is checked.
 *   - `--color-surface` and `--color-surface-raised` are backgrounds; they are checked as
 *     the background half of the pairs below.
 *
 * Alert severity colors are checked as text/icon colors. When the alert block lands with
 * tinted backgrounds (Phase 5, `03` §2) it adds its own pairs here.
 */
export const REQUIRED_CONTRAST_PAIRS: readonly ContrastPair[] = [
  // A box behind words (Jason, 2026-12-17): the secondary color and the two light tints.
  {
    label: 'text on a secondary fill',
    foreground: '--color-accent-contrast',
    background: '--color-accent',
    requirement: 'bodyText',
  },
  {
    label: 'body text on the secondary tint',
    foreground: '--color-text',
    background: '--color-accent-tint',
    requirement: 'bodyText',
  },
  {
    label: 'body text on the brand tint',
    foreground: '--color-text',
    background: '--color-brand-tint',
    requirement: 'bodyText',
  },
  {
    label: 'body text on surface',
    foreground: '--color-text',
    background: '--color-surface',
    requirement: 'bodyText',
  },
  {
    label: 'body text on raised surface',
    foreground: '--color-text',
    background: '--color-surface-raised',
    requirement: 'bodyText',
  },
  {
    label: 'muted text on surface',
    foreground: '--color-text-muted',
    background: '--color-surface',
    requirement: 'bodyText',
  },
  {
    label: 'muted text on raised surface',
    foreground: '--color-text-muted',
    background: '--color-surface-raised',
    requirement: 'bodyText',
  },
  {
    label: 'search-match text on its highlight',
    foreground: '--color-text',
    background: '--color-highlight',
    requirement: 'bodyText',
  },
  {
    label: 'link text on surface',
    foreground: '--color-brand',
    background: '--color-surface',
    requirement: 'bodyText',
  },
  {
    label: 'link text on raised surface',
    foreground: '--color-brand',
    background: '--color-surface-raised',
    requirement: 'bodyText',
  },
  {
    label: 'text on a brand fill',
    foreground: '--color-brand-contrast',
    background: '--color-brand',
    requirement: 'bodyText',
  },
  /**
   * The footer's social icons (Jason, 2026-12-11): a white drawing on the site's color as links use
   * it, and on the body text color when hovered.
   */
  {
    label: 'white icon on the link color',
    foreground: '--color-text-inverse',
    background: '--color-brand-text',
    requirement: 'bodyText',
  },
  /**
   * The page behind the cards (Bold Plus, 2026-12-10): a light slate, where section headings, the
   * events band's neighbours and the news column sit.
   */
  {
    label: 'body text on the page',
    foreground: '--color-text',
    background: '--color-page',
    requirement: 'bodyText',
  },
  {
    label: 'muted text on the page',
    foreground: '--color-text-muted',
    background: '--color-page',
    requirement: 'bodyText',
  },
  {
    label: 'link text on the page',
    foreground: '--color-brand',
    background: '--color-page',
    requirement: 'bodyText',
  },
  /**
   * The brand AS TEXT (Bold Plus: the footer's words and links in the site's color) — derived per
   * site so it reads on every light surface, whatever the brand (`brandFillTokens`).
   */
  {
    label: 'brand text on surface',
    foreground: '--color-brand-text',
    background: '--color-surface',
    requirement: 'bodyText',
  },
  {
    label: 'brand text on raised surface',
    foreground: '--color-brand-text',
    background: '--color-surface-raised',
    requirement: 'bodyText',
  },
  {
    label: 'brand text on the page',
    foreground: '--color-brand-text',
    background: '--color-page',
    requirement: 'bodyText',
  },
  /** The brand's light tint (icon chips, photo placeholders) with body text on it. */
  {
    label: 'text on the brand tint',
    foreground: '--color-text',
    background: '--color-brand-tint',
    requirement: 'bodyText',
  },
  {
    label: 'interactive boundary on surface',
    foreground: '--color-border-strong',
    background: '--color-surface',
    requirement: 'nonText',
  },
  {
    label: 'interactive boundary on raised surface',
    foreground: '--color-border-strong',
    background: '--color-surface-raised',
    requirement: 'nonText',
  },
  {
    label: 'interactive boundary on the page',
    foreground: '--color-border-strong',
    background: '--color-page',
    requirement: 'nonText',
  },
  {
    label: 'focus ring on the page',
    foreground: '--focus-ring-color',
    background: '--color-page',
    requirement: 'nonText',
  },
  {
    label: 'focus ring on surface',
    foreground: '--focus-ring-color',
    background: '--color-surface',
    requirement: 'nonText',
  },
  {
    label: 'focus ring on raised surface',
    foreground: '--focus-ring-color',
    background: '--color-surface-raised',
    requirement: 'nonText',
  },
  {
    /**
     * `Link`'s button variant swaps its fill to `--color-text` on hover and keeps its label
     * color. Unlisted, that was a pair the stylesheet used and nothing checked — harmless
     * while both values were the platform's, and exactly the gap a tenant theme would find.
     */
    label: 'text on a hovered brand fill',
    foreground: '--color-brand-contrast',
    background: '--color-brand-hover',
    requirement: 'bodyText',
  },
  {
    /**
     * The pair most often missed. A single dark focus ring is invisible on a brand-colored
     * control — which is exactly where focus lands first on every page, the skip link.
     * `--focus-ring-color-on-brand` is the ring used on brand fills (2.4.11) — its own token,
     * derived per school with the fill's text (`brandFillTokens`), apart from the inverse ring
     * the alert banners use, which must stay white on their fixed dark fills.
     */
    label: 'focus ring on a brand fill',
    foreground: '--focus-ring-color-on-brand',
    background: '--color-brand',
    requirement: 'nonText',
  },
  {
    label: 'informational text on surface',
    foreground: '--color-info',
    background: '--color-surface',
    requirement: 'bodyText',
  },
  {
    label: 'warning text on surface',
    foreground: '--color-warning',
    background: '--color-surface',
    requirement: 'bodyText',
  },
  {
    label: 'emergency text on surface',
    foreground: '--color-emergency',
    background: '--color-surface',
    requirement: 'bodyText',
  },
  /**
   * The alert banners — Bold Plus (Jason, 2026-12-14, option B): every alert on ONE dark bar, white
   * text, the inverse focus ring for its link and close button. The kind is a LABEL in words
   * ("Emergency", "Warning", "Notice") on a fill of its own — never color alone (1.4.1).
   */
  {
    label: 'alert bar text',
    foreground: '--color-text-inverse',
    background: '--color-alert-bar',
    requirement: 'bodyText',
  },
  {
    label: 'focus ring on the alert bar',
    foreground: '--focus-ring-color-inverse',
    background: '--color-alert-bar',
    requirement: 'nonText',
  },
  ...(['info', 'warning', 'emergency'] as const).map((severity): ContrastPair => ({
    label: `${severity} label text`,
    foreground: `--color-alert-label-${severity}-text`,
    background: `--color-alert-label-${severity}`,
    requirement: 'bodyText',
  })),
] as const
