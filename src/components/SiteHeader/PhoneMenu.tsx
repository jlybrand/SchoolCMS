'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

import styles from './SiteHeader.module.css'

/**
 * THE PHONE MENU (Bold Plus, Jason 2026-12-10: "the mobile version is not easy to open"). On a
 * phone, the main menu, the quick links and the languages wait behind one button — a hamburger,
 * an ✕ when open, with no fill (Jason: "hamburger only … no pill"), named "Menu" / "Close" for
 * assistive technology — in a header that stays at the top of the screen. `beside` sits under it
 * (the phone's small search icon). On a wide screen the
 * button is not shown and the same panel sits in the header, open: ONE copy of every link, never
 * a second menu for phones.
 *
 * A disclosure (`aria-expanded` on the button; the panel right after the button and the search
 * icon under it, so Tab after opening reaches the menu next). Escape closes it and puts focus back on the button; choosing a
 * link closes it, since the header persists across a page change.
 */
export const PhoneMenu = ({
  openLabel,
  closeLabel,
  children,
  beside = null,
}: {
  /** "Menu", in the visitor's language — this runs in the browser, where `ui()` is not. */
  openLabel: string
  /** "Close". */
  closeLabel: string
  /** The panel's contents: the main menu, the quick links, the languages. */
  children: ReactNode
  /** Shown under the button on a phone: the small search icon. */
  beside?: ReactNode
}) => {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <div className={styles.phoneControls}>
        <button
          aria-controls={panelId}
          aria-expanded={open}
          aria-label={open ? closeLabel : openLabel}
          className={styles.menuButton}
          onClick={() => setOpen((was) => !was)}
          ref={button}
          type="button"
        >
          <svg aria-hidden="true" fill="none" height="26" viewBox="0 0 24 24" width="26">
            <path
              d={open ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'}
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth="2.4"
            />
          </svg>
        </button>
        {beside}
      </div>
      <div
        className={styles.panel}
        data-open={open}
        id={panelId}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('a')) setOpen(false)
        }}
      >
        {children}
      </div>
    </>
  )
}
