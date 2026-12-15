import { describe, expect, it } from 'vitest'

import { cardLinksToPages, toSchoolCard } from '@/content/school-card'

/**
 * The School card's details (Jason, 2026-12-15): a site's office hours and its Contact us, Report
 * an absence and Enroll links, kept in Site settings. Handed `unknown` and never throws, as
 * `toSiteSettings`.
 */
const paths = new Map([['7', '/enroll']])

describe('toSchoolCard', () => {
  it('hours line by line; links in their own order — a page by the path it has today', () => {
    expect(
      toSchoolCard(
        {
          schoolCard: {
            officeHours: ' Monday–Friday \n\n7:30 AM – 4:00 PM\n',
            enroll: { linkType: 'page', page: 7, href: 'https://old.example.org' },
            reportAbsence: { linkType: 'address', href: 'https://forms.example.org/absence' },
            contactUs: { linkType: 'address', href: '/contact' },
          },
        },
        paths,
      ),
    ).toEqual({
      officeHours: ['Monday–Friday', '7:30 AM – 4:00 PM'],
      links: [
        { kind: 'contactUs', href: '/contact' },
        { kind: 'reportAbsence', href: 'https://forms.example.org/absence' },
        { kind: 'enroll', href: '/enroll' },
      ],
    })
  })

  it('drops a link set to nothing, to an unsafe address, or to a page that is not live here', () => {
    expect(
      toSchoolCard(
        {
          schoolCard: {
            officeHours: '8 to 4',
            contactUs: { linkType: 'none', href: '/left-over' },
            reportAbsence: { linkType: 'address', href: 'javascript:alert(1)' },
            enroll: { linkType: 'page', page: 99 },
          },
        },
        paths,
      ),
    ).toEqual({ officeHours: ['8 to 4'], links: [] })
  })

  it('is null when there is nothing to show', () => {
    for (const doc of [
      null,
      undefined,
      'x',
      {},
      { schoolCard: null },
      { schoolCard: { officeHours: '  ', enroll: 3 } },
    ]) {
      expect(toSchoolCard(doc, paths)).toBeNull()
    }
  })
})

describe('cardLinksToPages — whether the page tree is needed', () => {
  it('only when a link goes to a page', () => {
    expect(cardLinksToPages({ schoolCard: { enroll: { linkType: 'page', page: 7 } } })).toBe(true)
    expect(cardLinksToPages({ schoolCard: { enroll: { linkType: 'address' } } })).toBe(false)
    expect(cardLinksToPages(null)).toBe(false)
  })
})
