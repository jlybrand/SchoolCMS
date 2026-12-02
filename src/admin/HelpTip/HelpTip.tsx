'use client'

import { useEffect, useId, useRef, useState } from 'react'

import styles from './HelpTip.module.css'

/**
 * A "?" beside a field's label that explains it (Jason, 2026-12-02: "tool tip vs. typing out the
 * explanations"), in place of a paragraph under the field.
 *
 * NOT HOVER ALONE: a hover-only tooltip cannot be reached by keyboard or on a phone, and vanishes
 * as the pointer moves onto it (WCAG 1.4.13, 2.1.1). So hover and keyboard focus show it; a click
 * or Enter keeps it open (`aria-expanded`); Escape, or a click elsewhere, closes it. The text stays
 * open while the pointer is over it. It is the button's description while shown, so a screen
 * reader hears it with the button.
 */
export const HelpTip = ({ about, text }: { about: string; text: readonly string[] }) => {
  const id = useId()
  const [pinned, setPinned] = useState(false)
  const [peek, setPeek] = useState(false)
  const wrap = useRef<HTMLSpanElement>(null)
  const open = pinned || peek

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setPinned(false)
        setPeek(false)
      }
    }
    const onClick = (event: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) {
        setPinned(false)
        setPeek(false)
      }
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onClick)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onClick)
    }
  }, [open])

  return (
    <span
      className={styles.wrap}
      onMouseEnter={() => setPeek(true)}
      onMouseLeave={() => setPeek(false)}
      ref={wrap}
    >
      <button
        aria-describedby={open ? id : undefined}
        aria-expanded={pinned}
        aria-label={`About ${about}`}
        className={styles.button}
        onBlur={() => setPeek(false)}
        onClick={() => setPinned((was) => !was)}
        onFocus={() => setPeek(true)}
        type="button"
      >
        <span aria-hidden="true">?</span>
      </button>
      {open ? (
        <span className={styles.tip} id={id} role="tooltip">
          {text.map((line) => (
            <span className={styles.line} key={line}>
              {line}
            </span>
          ))}
        </span>
      ) : null}
    </span>
  )
}
