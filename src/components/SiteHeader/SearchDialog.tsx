'use client'

import type { ReactNode } from 'react'

import styles from './SiteHeader.module.css'

/**
 * THE SEARCH OVERLAY (Jason, 2026-12-10): the header's search icon opens the search box over the
 * page. A native `<dialog>` opened with `showModal()`, which gives the rest for free and right:
 * the page behind is inert, Escape closes it, and focus returns to the button that opened it.
 *
 * Two openers point at one dialog: the header shows the phone's or the desktop's, never both
 * (CSS), so each sits where it reads in order. The words are props: this runs in the browser,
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
    <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2.2" />
      <path d="M20 20l-4-4" stroke="currentColor" strokeLinecap="round" strokeWidth="2.2" />
    </svg>
  </button>
)

export const SearchDialog = ({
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
  /** The search form. */
  children: ReactNode
}) => (
  <dialog
    aria-labelledby={`${id}-title`}
    className={styles.dialog}
    id={id}
    // A click on the dimmed page behind — the dialog element itself, outside its box — closes it.
    onClick={(event) => {
      if (event.target === event.currentTarget) event.currentTarget.close()
    }}
  >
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
          <svg aria-hidden="true" fill="none" height="20" viewBox="0 0 24 24" width="20">
            <path
              d="M6 6l12 12M18 6L6 18"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2.4"
            />
          </svg>
        </button>
      </div>
      {children}
    </div>
  </dialog>
)
