import stylelint from 'stylelint'
import { describe, expect, it } from 'vitest'

/**
 * GUARDRAIL — how the public design system's CSS is written (Bold Plus, 2026-12-10).
 *
 *   - Colors only by purpose name: no hex or color function outside the token files, so one
 *     school's theme changes a purpose everywhere and contrast is checked in one place.
 *   - The only global classes are the shared section layout, named `dd2-*`
 *     (`src/styles/sections/`); a component's stylesheet never defines a global class.
 *   - No `!important` in components, blocks or the section layout: a style that has to shout is a
 *     missing variant. (The reduced-motion reset in `globals.css` is the one place it belongs.)
 *
 * As with the logical-properties guard, this tests the rules, not the stylesheets — each probe
 * is linted as though it lived at the path given, which is what scopes the rules.
 */

async function warningsFor(code: string, path: string) {
  const result = await stylelint.lint({ code, codeFilename: path })
  return (result.results[0]?.warnings ?? []).map((warning) => warning.rule)
}

const COMPONENT = 'src/components/Probe/Probe.module.css'
const BLOCK = 'src/blocks/Probe/Probe.module.css'
const SECTIONS = 'src/styles/sections/sections.css'

describe('colors only by purpose name', () => {
  it.each([COMPONENT, BLOCK, SECTIONS])('refuses a hex color in %s', async (path) => {
    expect(await warningsFor('.a { color: #fff; }', path)).not.toHaveLength(0)
  })

  it.each([
    'rgb(0 0 0 / 50%)',
    'rgba(0, 0, 0, 0.5)',
    'hsl(210 50% 40%)',
    'oklch(60% 0.1 250)',
    'color-mix(in srgb, red, blue)',
  ])('refuses %s in a component', async (value) => {
    expect(await warningsFor(`.a { background: ${value}; }`, COMPONENT)).not.toHaveLength(0)
  })

  it('accepts a purpose-named token', async () => {
    expect(await warningsFor('.a { color: var(--color-text); }', COMPONENT)).toEqual([])
  })

  it('allows raw colors where they are defined: the token files', async () => {
    expect(
      await warningsFor(':root { --palette-white: #ffffff; }', 'src/styles/tokens/primitives.css'),
    ).toEqual([])
  })

  it('leaves the admin’s stylesheets to their own rules', async () => {
    expect(
      await warningsFor('.a { color: #14171c; }', 'src/app/(payload)/admin-overrides.css'),
    ).toEqual([])
  })
})

describe('global classes are the dd2- section layout, and nothing else', () => {
  it('accepts a dd2- class in the section layout', async () => {
    expect(await warningsFor('.dd2-band { display: block; }', SECTIONS)).toEqual([])
    expect(await warningsFor('.dd2-section-head { display: flex; }', SECTIONS)).toEqual([])
  })

  it('refuses an unprefixed global class in the section layout', async () => {
    expect(await warningsFor('.band { display: block; }', SECTIONS)).not.toHaveLength(0)
  })

  it.each([COMPONENT, BLOCK])('refuses a :global class in %s', async (path) => {
    expect(await warningsFor(':global(.band) .a { display: block; }', path)).not.toHaveLength(0)
  })

  it('still allows :global for an attribute or the print view', async () => {
    expect(await warningsFor(':global([data-column]) .a { display: block; }', BLOCK)).toEqual([])
  })
})

describe('no !important', () => {
  it.each([COMPONENT, BLOCK, SECTIONS])('refuses !important in %s', async (path) => {
    expect(await warningsFor('.dd2-a { display: none !important; }', path)).toContain(
      'declaration-no-important',
    )
  })

  it('allows it in the global reduced-motion reset', async () => {
    expect(
      await warningsFor(
        '@media (prefers-reduced-motion: reduce) { * { animation-duration: 0.01ms !important; } }',
        'src/styles/globals.css',
      ),
    ).toEqual([])
  })
})
