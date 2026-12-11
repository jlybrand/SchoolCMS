import { ArrowUpRight, School } from 'lucide-react'

import { Link } from '@/components/Link'
import { isSchoolsLink, type Locale, type QuickLink } from '@/content/types'
import { isSitePath } from '@/lib/href'
import { localizedPath } from '@/lib/locales'

import { DialogButton } from './DialogButton'
import styles from './MenuList.module.css'

/**
 * One site menu: a named `<nav>` around a list of links (`03` §5).
 *
 * Shared by the header and the footer so the three rules below are written once.
 *
 *   - **The landmark always has a name.** A page carries up to five `<nav>`s — main, quick
 *     links, footer, language, and a `ChildPageNav` — and unnamed they are five identical
 *     entries in the landmark list. `label` is required for that reason.
 *   - **An empty menu renders NOTHING**, not an empty landmark. A `<nav>` with no links is a
 *     stop in the landmark list that leads nowhere, and a tenant created this morning has
 *     three of them.
 *   - **Site paths take the locale prefix; nothing else does.** `/about` on a Spanish page is
 *     `/es/about`; the enrollment portal, a `tel:` and a `mailto:` pass through (`08` §5).
 *
 * A FLAT LIST. No disclosure, no dropdown — see `MenuLink`. The one entry that is not a link is
 * "Our schools" among the quick links (Jason, 2026-12-10): a button that opens the list of schools
 * (`schoolsDialogId`), in its place in the list.
 */

export type MenuListProps = {
  /** The landmark's accessible name. Visitor-facing, so Phase 7 translates it (`08` §4). */
  readonly label: string
  readonly links: readonly QuickLink[]
  /**
   * The unprefixed path of the page being rendered, as `Page.path` has it. Compared against
   * each link's own unprefixed `href`, so the current-page marker works identically in every
   * locale.
   */
  readonly currentPath: string
  readonly locale: Locale
  /**
   * How the menu looks — a closed set, never a class name (Bold Plus, 2026-12-10):
   *   - `plain`  a wrapping row of links (the footer)
   *   - `pills`  the header's main menu: each link a rounded target, the current page filled
   *   - `quick`  the header's quick links: smaller and quieter, beside the language switcher
   *   - `resources` the footer's district list: two columns on a wide screen, an arrow on a link
   *              that opens a new tab (Jason, 2026-12-11)
   */
  readonly variant?: 'plain' | 'pills' | 'quick' | 'resources'
  /**
   * A visible h2 that names the landmark (`aria-labelledby`), in place of `label` as its name — the
   * footer's "Resources". `label` stays the name when there is none.
   */
  readonly heading?: { readonly id: string; readonly className?: string | undefined } | null
  /**
   * The id of the dialog an "Our schools" entry opens. Without one there is nothing to open, and
   * the entry is left out: a button to nowhere is a dead end.
   */
  readonly schoolsDialogId?: string | null
}

export const MenuList = ({
  label,
  links,
  currentPath,
  locale,
  variant = 'plain',
  schoolsDialogId = null,
  heading = null,
}: MenuListProps) => {
  const shown = links.filter((link) => !isSchoolsLink(link) || schoolsDialogId !== null)
  if (shown.length === 0) return null

  return (
    <nav {...(heading ? { 'aria-labelledby': heading.id } : { 'aria-label': label })}>
      {heading ? (
        <h2 className={heading.className} id={heading.id}>
          {label}
        </h2>
      ) : null}
      <ul className={styles.list} data-variant={variant}>
        {shown.map((link) =>
          isSchoolsLink(link) ? (
            <li key={link.id}>
              <DialogButton className={styles.button} dialogId={schoolsDialogId ?? ''}>
                <School aria-hidden="true" size={18} strokeWidth={2.2} />
                {link.label}
              </DialogButton>
            </li>
          ) : (
            <li key={link.id}>
              <Link
                /**
                 * EXACT match only. Marking `/about` current on `/about/staff` would announce
                 * "current page" for a page the visitor is not on.
                 */
                current={link.href === currentPath}
                href={isSitePath(link.href) ? localizedPath(link.href, locale) : link.href}
                newWindow={link.newTab}
              >
                {link.label}
                {variant === 'resources' && link.newTab ? (
                  <ArrowUpRight aria-hidden="true" className={styles.arrow} size={16} />
                ) : null}
              </Link>
            </li>
          ),
        )}
      </ul>
    </nav>
  )
}
