import { toSafeHref } from './href'

/**
 * A school's State Report Card (Jason, 2026-12-15) — the address of its page on the state's site, and
 * nothing else: the card is the state's, never a page or file of ours.
 *
 * FORGIVING: people copy an address without its `https://`. One that is plainly a web address is
 * given it, rather than refused over eight characters.
 *
 * PURE, shared by the form's field, its send button, the queue and the content layer.
 */
const BARE_ADDRESS = /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}([/?#]\S*)?$/i

export const toReportCardHref = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const typed = value.trim()
  const address = BARE_ADDRESS.test(typed)
    ? `https://${typed}`
    : typed.replace(/^http:\/\//i, 'https://')
  const href = toSafeHref(address)
  return href !== null && /^https:\/\//i.test(href) ? href : null
}

export const NEEDS_REPORT_CARD =
  'Paste the web address of your school’s report card first. It looks like https://screportcards.com/…'

/**
 * The field's check. Only when it is sent or published: the form saves itself as it is typed, and
 * half an address is not yet a mistake. The content layer checks again, so one never shows.
 */
export const validateReportCard = (
  value: unknown,
  data: { reviewState?: unknown; _status?: unknown } | undefined,
): true | string => {
  const going = data?.reviewState === 'submitted' || data?._status === 'published'
  return !going || toReportCardHref(value) !== null ? true : NEEDS_REPORT_CARD
}
