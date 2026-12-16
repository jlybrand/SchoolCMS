import { describe, expect, it } from 'vitest'

import { cardLinksToPages, toOfficeHours, toSchoolCardLinks } from '@/content/school-card'

/**
 * The School card's details (Jason, 2026-12-15): its Contact us, Report an absence and Enroll links,
 * kept in Site settings, and the hours from the site's contact information. Handed `unknown` and never throws, as
 * `toSiteSettings`.
 */
const paths = new Map([['7', '/enroll']])

describe('toSchoolCardLinks', () => {
  it('links in their own order — a page by the path it has today', () => {
    expect(
      toSchoolCardLinks(
        {
          schoolCard: {
            enroll: { linkType: 'page', page: 7, href: 'https://old.example.org' },
            reportAbsence: { linkType: 'address', href: 'https://forms.example.org/absence' },
            contactUs: { linkType: 'address', href: '/contact' },
          },
        },
        paths,
      ),
    ).toEqual([
      { kind: 'contactUs', href: '/contact' },
      { kind: 'reportAbsence', href: 'https://forms.example.org/absence' },
      { kind: 'enroll', href: '/enroll' },
    ])
  })

  it('drops a link set to nothing, to an unsafe address, or to a page that is not live here', () => {
    expect(
      toSchoolCardLinks(
        {
          schoolCard: {
            contactUs: { linkType: 'none', href: '/left-over' },
            reportAbsence: { linkType: 'address', href: 'javascript:alert(1)' },
            enroll: { linkType: 'page', page: 99 },
          },
        },
        paths,
      ),
    ).toEqual([])
  })

  it('is empty when there is nothing to show', () => {
    for (const doc of [
      null,
      undefined,
      'x',
      {},
      { schoolCard: null },
      { schoolCard: { enroll: 3 } },
    ]) {
      expect(toSchoolCardLinks(doc, paths)).toEqual([])
    }
  })
})

describe('toOfficeHours', () => {
  it('line by line as typed; nothing for nothing', () => {
    expect(toOfficeHours(' Monday–Friday \n\n7:30 AM – 4:00 PM\n')).toEqual([
      'Monday–Friday',
      '7:30 AM – 4:00 PM',
    ])
    for (const value of [null, undefined, 3, ' \n ']) expect(toOfficeHours(value)).toEqual([])
  })
})

describe('cardLinksToPages — whether the page tree is needed', () => {
  it('only when a link goes to a page', () => {
    expect(cardLinksToPages({ schoolCard: { enroll: { linkType: 'page', page: 7 } } })).toBe(true)
    expect(cardLinksToPages({ schoolCard: { enroll: { linkType: 'address' } } })).toBe(false)
    expect(cardLinksToPages(null)).toBe(false)
  })
})
