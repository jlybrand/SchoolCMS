import type { CollectionBeforeValidateHook, Field, TextField } from 'payload'

import { THEME_FIELDS, checkThemeColors, describeThemeFailures, toHexColor } from '@/lib/theme'
import type { ThemeField } from '@/lib/theme'

/**
 * A SITE'S TWO COLORS, as fields (Jason, 2026-12-10: they live in Site settings now; the old
 * Colors screen, `theme`, shares them until it is removed). What a color is used for, and that any
 * color is accepted, is `THEME_FIELDS` and `checkThemeColors` (`src/lib/theme.ts`, tested).
 *
 * Per CLAUDE.md's TDD exception table the declarations are not test-first; the behaviour is.
 */

/**
 * Each field is validated ON ITS OWN, so the error lands under the color that caused it — and
 * only a value that is not a color is refused.
 */
const colorField = (
  name: ThemeField,
  label: string,
  description: string,
  placeholder: string,
): TextField => ({
  name,
  type: 'text',
  label,
  admin: { description, placeholder },
  validate: (value: unknown) => {
    if (value === null || value === undefined || value === '') return true
    const failures = checkThemeColors({ [name]: String(value) })
    return failures.length === 0 ? true : describeThemeFailures(failures)
  },
})

export const siteColorFields: Field[] = [
  colorField(
    'primaryColor',
    'Main color',
    "Used for buttons and links. Any color works: the text on a button is chosen to suit it. As link text, a light color is hard to read — you'll see a note below if so. Leave empty for the district's navy.",
    '#14532d',
  ),
  colorField(
    'secondaryColor',
    'Second color',
    'Used for decorative lines, like the one under the header. Any color works here. Leave empty for the district’s lavender.',
    '#ffcc00',
  ),
  /**
   * The contrast WARNING (Jason, 2026-11-18: accept any color, warn). Live, as the main color is
   * typed — a UI field: it stores nothing.
   */
  {
    name: 'brandContrastNote',
    type: 'ui',
    admin: { components: { Field: '/admin/Theme/BrandContrastNote#BrandContrastNote' } },
  },
]

/**
 * One spelling per color: `#ABC` is stored as `#aabbcc`. Runs before validation, so a value that
 * is not a color is left exactly as typed for the validator to refuse.
 */
export const normalizeSiteColors: CollectionBeforeValidateHook = ({ data }) => {
  if (!data) return data
  const next = { ...data }
  for (const field of Object.keys(THEME_FIELDS)) {
    const hex = toHexColor(next[field])
    if (hex !== null) next[field] = hex
  }
  return next
}
