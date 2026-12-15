import { describe, expect, it } from 'vitest'

import { NEEDS_REPORT_CARD, toReportCardHref, validateReportCard } from '@/lib/report-card'

/**
 * A school's State Report Card (Jason, 2026-12-15): one secure web address. The state
 * publishes the card; the school gives the address of its page there.
 */
describe('toReportCardHref', () => {
  it('a full secure address, trimmed', () => {
    expect(toReportCardHref(' https://screportcards.com/overview/?q=1 ')).toBe(
      'https://screportcards.com/overview/?q=1',
    )
  })

  it('copied without its https://, or with http://: made secure rather than refused', () => {
    expect(toReportCardHref('screportcards.com/overview/?q=1')).toBe(
      'https://screportcards.com/overview/?q=1',
    )
    expect(toReportCardHref('www.screportcards.com')).toBe('https://www.screportcards.com')
    expect(toReportCardHref('http://screportcards.com/a')).toBe('https://screportcards.com/a')
  })

  it('anything that is not a web address is none', () => {
    for (const value of [
      '',
      null,
      undefined,
      7,
      'our report card',
      'Excellent',
      '/report-card',
      '//screportcards.com',
      'javascript:alert(1)',
      'mailto:office@example.org',
      'office@example.org',
    ])
      expect(toReportCardHref(value), String(value)).toBeNull()
  })
})

describe('validateReportCard', () => {
  it('asks for nothing while it is being typed', () => {
    expect(validateReportCard('', {})).toBe(true)
    expect(validateReportCard('https://scre', { reviewState: 'editing' })).toBe(true)
    expect(validateReportCard('not yet', { _status: 'draft' })).toBe(true)
  })

  it('needs a real address to send or to publish', () => {
    for (const data of [{ reviewState: 'submitted' }, { _status: 'published' }]) {
      expect(validateReportCard('https://screportcards.com/a', data)).toBe(true)
      expect(validateReportCard('screportcards.com/a', data)).toBe(true)
      expect(validateReportCard('', data)).toBe(NEEDS_REPORT_CARD)
      expect(validateReportCard('our report card', data)).toBe(NEEDS_REPORT_CARD)
    }
  })
})
