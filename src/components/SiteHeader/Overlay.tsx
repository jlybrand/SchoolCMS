'use client'

import { Search, X } from 'lucide-react'
import type { ReactNode } from 'react'

import styles from './SiteHeader.module.css'

/**
 * THE HEADER'S OVERLAYS (Jason, 2026-12-10): the search icon opens the search box over the WHOLE
 * SCREEN, and the "Our schools" quick link opens the list of schools the same way. A native
 * `<dialog>` opened with `showModal()`, which gives the rest for free and right: the page behind
 * is inert, Escape closes it, and focus returns to the button that opened it. The ✕ closes it
 * too; there is no "outside" to click.
 *
 * Two search openers point at one dialog: the header shows the phone's or the desktop's, never
 * both (CSS), so each sits where it reads in order. The words are props: this runs in the browser,
 * where the site's translated words (`ui()`) are not.
 */
export const SearchOpener = ({
  dialogId,
  label,
  placement,
}: {
  dialogId: string
  /** The button's name — "Search this site", in the visitor's language. */
  label: string
  /** Which header layout shows it. */
  placement: 'phone' | 'desktop'
}) => (
  <button
    aria-haspopup="dialog"
    aria-label={label}
    className={styles.searchButton}
    data-placement={placement}
    onClick={() => (document.getElementById(dialogId) as HTMLDialogElement | null)?.showModal()}
    type="button"
  >
    <Search aria-hidden="true" size={20} strokeWidth={2.4} />
  </button>
)

export const Overlay = ({
  id,
  title,
  closeLabel,
  children,
}: {
  id: string
  /** The dialog's name. */
  title: string
  /** "Close", in the visitor's language. */
  closeLabel: string
  /** What it shows: the search form, or the list of schools. */
  children: ReactNode
}) => (
  <dialog aria-labelledby={`${id}-title`} className={styles.dialog} id={id}>
    <div className={styles.dialogBox}>
      <div className={styles.dialogHead}>
        <h2 className={styles.dialogTitle} id={`${id}-title`}>
          {title}
        </h2>
        <button
          aria-label={closeLabel}
          className={styles.closeButton}
          onClick={(event) => event.currentTarget.closest('dialog')?.close()}
          type="button"
        >
          <X aria-hidden="true" size={22} strokeWidth={2.4} />
        </button>
      </div>
      {children}
    </div>
  </dialog>
)
