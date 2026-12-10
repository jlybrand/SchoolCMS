import type { Decorator, Preview } from '@storybook/nextjs-vite'

import { brandFillTokens } from '../src/lib/theme'

import '../src/styles/globals.css'
// The admin's own values, for the admin components with stories (the paste prompt, the HTML
// source dialog) — the admin layout loads the same file.
import '../src/app/(payload)/admin-tokens.css'

/**
 * Every story renders under a `lang` and `dir` chosen from the toolbar, defaulting to
 * `en`/`ltr`.
 *
 * Both attributes go on `<html>`, not on a wrapper: that is where the public layout puts them
 * (`08` §6), and it is the only place the `:root:lang()` typography tokens in `tokens.css`
 * will match. A wrapper `dir` would mirror the layout but leave CJK line-height and the
 * Arabic font stack untested, which is the half most likely to be wrong.
 *
 * `tests/a11y/storybook.spec.ts` drives these globals over the URL, which is how one story
 * set produces both the LTR and the RTL axe run.
 */

const DIRECTIONS = ['ltr', 'rtl'] as const

/**
 * A school's color, from the toolbar (Bold Plus, 2026-12-10): colors are the one thing that
 * differs between the 28 sites, so every story can be seen in any of them. Set the way a site's
 * theme sets them — the brand, and everything `brandFillTokens` derives from it — on `<html>`.
 * DDTwo navy is the stylesheet's own default, so it sets nothing.
 */
const SCHOOL_COLORS: Readonly<Record<string, string | null>> = {
  navy: null,
  maroon: '#7a1f2b',
  green: '#1f5f3a',
  yellow: '#ffcc00',
}

const applySchoolColor = (name: string) => {
  const style = document.documentElement.style
  const brand = SCHOOL_COLORS[name] ?? null
  const tokens = brand ? { '--color-brand': brand, ...brandFillTokens(brand) } : {}
  for (const property of ['--color-brand', ...Object.keys(brandFillTokens('#000000'))]) {
    style.removeProperty(property)
  }
  for (const [property, value] of Object.entries(tokens)) style.setProperty(property, value)
}

const withDocumentLanguage: Decorator = (Story, context) => {
  const direction = String(context.globals['direction'] ?? 'ltr')
  const locale = String(context.globals['locale'] ?? 'en')

  document.documentElement.dir = DIRECTIONS.includes(direction as (typeof DIRECTIONS)[number])
    ? direction
    : 'ltr'
  document.documentElement.lang = locale
  applySchoolColor(String(context.globals['school'] ?? 'navy'))

  return <Story />
}

const preview: Preview = {
  decorators: [withDocumentLanguage],

  initialGlobals: { direction: 'ltr', locale: 'en', school: 'navy' },

  globalTypes: {
    school: {
      description: 'A school’s color — what differs between the sites',
      toolbar: {
        title: 'School color',
        icon: 'paintbrush',
        items: [
          { value: 'navy', title: 'DDTwo navy (default)' },
          { value: 'maroon', title: 'Maroon' },
          { value: 'green', title: 'Green' },
          { value: 'yellow', title: 'Yellow (light)' },
        ],
        dynamicTitle: true,
      },
    },
    direction: {
      description: 'Text direction on <html>',
      toolbar: {
        title: 'Direction',
        icon: 'transfer',
        items: [
          { value: 'ltr', title: 'LTR' },
          { value: 'rtl', title: 'RTL' },
        ],
        dynamicTitle: true,
      },
    },
    locale: {
      description: 'Locale on <html> — drives the per-locale typography tokens (`08` §7)',
      toolbar: {
        title: 'Locale',
        icon: 'globe',
        items: [
          { value: 'en', title: 'English' },
          { value: 'es', title: 'Español' },
          { value: 'zh-Hans', title: '简体中文' },
          { value: 'ko', title: '한국어' },
          { value: 'pt', title: 'Português' },
          { value: 'ar', title: 'العربية' },
        ],
        dynamicTitle: true,
      },
    },
  },

  parameters: {
    // Violations fail the story in the addon panel as well as in CI, so a component is not
    // "done" in development either until it is clean (`07` §7).
    a11y: { test: 'error' },
    layout: 'padded',
  },
}

export default preview
