'use client'

import {
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from 'react'

import styles from './Meetings.module.css'

const never = () => () => {}

/**
 * A meeting's Agenda and Minutes, as tabs (Jason, 2026-12-10 and 2026-12-15) — the ARIA tabs pattern:
 * one stop for the Tab key, the arrows move between the two (toward the end of the line, whichever way
 * the language reads), and the panel can be reached and scrolled from the keyboard.
 *
 * WITHOUT A SCRIPT both are simply shown, one after the other, each under its name: the words are a
 * public record, and must not wait on JavaScript.
 */
export type MeetingTabsProps = {
  readonly tabs: readonly { readonly label: string; readonly panel: ReactNode }[]
  /** Which is open first. */
  readonly initial: number
}

export const MeetingTabs = ({ tabs, initial }: MeetingTabsProps) => {
  const scripted = useSyncExternalStore(
    never,
    () => true,
    () => false,
  )
  const id = useId()
  const [open, setOpen] = useState(initial)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  if (!scripted)
    return (
      <div>
        {tabs.map((tab, i) => (
          <div key={i}>
            <p className={styles.plainLabel}>{tab.label}</p>
            {tab.panel}
          </div>
        ))}
      </div>
    )

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key]
    const to =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : step === undefined
            ? null
            : (open + step + tabs.length) % tabs.length
    if (to === null) return
    event.preventDefault()
    setOpen(to)
    buttons.current[to]?.focus()
  }

  return (
    <div>
      <div className={styles.tabs} onKeyDown={onKeyDown} role="tablist">
        {tabs.map((tab, i) => (
          <button
            aria-controls={`${id}-panel-${i}`}
            aria-selected={open === i}
            className={styles.tab}
            id={`${id}-tab-${i}`}
            key={i}
            onClick={() => setOpen(i)}
            ref={(element) => {
              buttons.current[i] = element
            }}
            role="tab"
            tabIndex={open === i ? 0 : -1}
            type="button"
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div
          aria-labelledby={`${id}-tab-${i}`}
          className={styles.panel}
          hidden={open !== i}
          id={`${id}-panel-${i}`}
          key={i}
          role="tabpanel"
          tabIndex={0}
        >
          {tab.panel}
        </div>
      ))}
    </div>
  )
}
