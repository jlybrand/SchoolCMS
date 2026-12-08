import { ui } from '@/lib/request-ui'
import { Link } from '@/components/Link'
import type { Locale } from '@/content/types'
import { LOCALE_NAMES, localizedPath } from '@/lib/locales'

import styles from './LanguageSwitcher.module.css'

/**
 * The language switcher (`08` §6) — this page, in each language the site offers.
 *
 * SITE CHROME, NOT PAGE CONTENT. A visitor who cannot read the page has to find this without
 * reading the page, so it lives in the banner beside the other ways around the site, and is
 * reached on every page in the same place (3.2.3).
 *
 * Each language is listed in its OWN script and language, with `lang` on each link. Never
 * flag icons (a flag is a country, not a language) and never "translate this page" as the
 * only affordance. The labels are deliberately never translated; that is what a language
 * switcher is for.
 *
 * Built from the page's resolved path rather than the requested one, so every link points at
 * this page in another language. The language being read is marked current: it IS this page.
 *
 * A DROP-DOWN (Jason, 2026-12-08): a button showing the language being read — a globe and its
 * name in its own script — opens the list. `<details>`/`<summary>`: a button to assistive
 * technology, announced expanded or collapsed, opened by keyboard, and working with no JavaScript.
 * Not a `<select>` that loads the page when an option is chosen: that changes the page on input
 * (WCAG 3.2.2). The globe is non-directional, so it does not mirror; the list opens from the end
 * of the line, which is the left in Arabic.
 */

export type LanguageSwitcherProps = {
  /** The languages this site offers, from its settings. One language is not a choice. */
  readonly locales: readonly Locale[]
  /** The language being read. */
  readonly locale: Locale
  /** The unprefixed path of the page being rendered, as `Page.path` has it. */
  readonly currentPath: string
  /**
   * The landmark's name. Left in English for now, like the other landmark names; which
   * language a visitor who cannot read the page hears it in is a Phase 7 question (`08` §4).
   */
  readonly label?: string
}

export const LanguageSwitcher = ({
  locales,
  locale,
  currentPath,
  label = ui().language,
}: LanguageSwitcherProps) => {
  if (locales.length < 2) return null

  return (
    <nav aria-label={label} className={styles.switcher}>
      <details className={styles.details}>
        <summary className={styles.summary}>
          <GlobeIcon />
          <span lang={locale}>{LOCALE_NAMES[locale] ?? locale}</span>
          <ChevronIcon />
        </summary>
        <ul className={styles.list}>
          {locales.map((code) => (
            <li key={code}>
              <Link
                current={code === locale}
                href={localizedPath(currentPath, code)}
                hrefLang={code}
                lang={code}
              >
                {LOCALE_NAMES[code] ?? code}
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  )
}

const GlobeIcon = () => (
  <svg
    aria-hidden="true"
    className={styles.icon}
    fill="none"
    focusable="false"
    height="18"
    stroke="currentColor"
    strokeWidth="2"
    viewBox="0 0 24 24"
    width="18"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z" />
  </svg>
)

/** Points down: it opens below, in either direction. */
const ChevronIcon = () => (
  <svg
    aria-hidden="true"
    className={styles.chevron}
    fill="none"
    focusable="false"
    height="14"
    stroke="currentColor"
    strokeWidth="2"
    viewBox="0 0 24 24"
    width="14"
  >
    <path d="M6 9l6 6 6-6" />
  </svg>
)
