import { cache } from 'react'

import { UI_STRINGS, type UiStrings } from './ui-strings'

/**
 * THE SITE'S OWN WORDS FOR THIS REQUEST (Phase 7 PR 2b) — set once from the visitor's language at
 * the top of the route (`resolveSite`) and the layout, read by any server component with `ui()`.
 *
 * React's `cache` makes it one value per request — the pattern next-intl uses for the same job —
 * so the words need not be threaded as props through every component. With nothing set, English:
 * stories, unit tests and the admin's preview see the English list. Client components cannot read
 * it; their server parent hands them their words as props.
 */
const holder = cache((): { strings: UiStrings } => ({ strings: UI_STRINGS }))

export const setUi = (strings: UiStrings): void => {
  holder().strings = strings
}

/** The site's own words, in the language being served. */
export const ui = (): UiStrings => holder().strings
