/**
 * A BOX AROUND WORDS (Jason, 2026-12-17: "borders around a column or block of text, bg color"): a background and a
 * border from fixed choices, in the site's own two colors, never a typed class (the 2026-11-04 Appearance
 * decision). On a Text section and on each column; schools choose too. What sits on a full color reads by
 * construction: its text is derived per site (`brandFillTokens`, `accentFillTokens`). PURE.
 */
export const BOX_BACKGROUNDS = [
  { value: 'none', label: 'None' },
  { value: 'gray', label: 'Light gray' },
  { value: 'primaryLight', label: 'Light primary color' },
  { value: 'primary', label: 'Primary color' },
  { value: 'secondaryLight', label: 'Light secondary color' },
  { value: 'secondary', label: 'Secondary color' },
] as const

export const BOX_BORDERS = [
  { value: 'none', label: 'None' },
  { value: 'gray', label: 'Gray line' },
  { value: 'primary', label: 'Primary color line' },
  { value: 'secondary', label: 'Secondary color line' },
  { value: 'primaryBar', label: 'Primary color bar at the start' },
  { value: 'secondaryBar', label: 'Secondary color bar at the start' },
] as const

export type BoxBackground = Exclude<(typeof BOX_BACKGROUNDS)[number]['value'], 'none'>
export type BoxBorder = Exclude<(typeof BOX_BORDERS)[number]['value'], 'none'>
export type BoxLook = { background?: BoxBackground; border?: BoxBorder }

/**
 * The full colors turn the words in them white or black, which suits words alone. A column holds sections with
 * light surfaces of their own (cards, tables), whose words would turn too: a column takes the light ones.
 */
export const FULL_BACKGROUNDS: ReadonlySet<string> = new Set(['primary', 'secondary'])

export const BOX_KEYS = ['background', 'border'] as const

const known = <T extends string>(choices: readonly { value: string }[], value: unknown) =>
  typeof value === 'string' && value !== 'none' && choices.some((c) => c.value === value)
    ? (value as T)
    : undefined

/** The box a stored row asks for; nothing when it asks for none. `inColumn`: light backgrounds only. */
export const boxOf = (
  row: Record<string, unknown>,
  { inColumn = false }: { inColumn?: boolean } = {},
): { box?: BoxLook } => {
  const background = known<BoxBackground>(BOX_BACKGROUNDS, row.background)
  const border = known<BoxBorder>(BOX_BORDERS, row.border)
  const box: BoxLook = {
    ...(background && !(inColumn && FULL_BACKGROUNDS.has(background)) ? { background } : {}),
    ...(border ? { border } : {}),
  }
  return Object.keys(box).length === 0 ? {} : { box }
}

export const BOX_LABELS = {
  background: Object.fromEntries(BOX_BACKGROUNDS.map(({ value, label }) => [value, label])),
  border: Object.fromEntries(BOX_BORDERS.map(({ value, label }) => [value, label])),
} as const
