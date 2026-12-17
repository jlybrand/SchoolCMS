import { describe, expect, it } from 'vitest'

import { STATE_REQUIRED_ITEMS, sortItems, toStateRequired } from '@/content/state-required-list'

/**
 * State-required information (Jason, 2026-12-17): the district's form, as the site shows it — each item linking to
 * a page, a library file or an outside address; the board's orientation completion; the page the footer links
 * to. PURE.
 */
const paths = new Map([
  ['5', '/about/budget'],
  ['9', '/state-required'],
])
const doc = {
  items: [
    { label: 'Annual budget', linkType: 'page', page: 5 },
    {
      label: 'Annual audit',
      linkType: 'file',
      file: { id: 3, url: '/api/resources/file/audit.pdf' },
    },
    { label: 'Sex offender registry', linkType: 'address', href: 'https://sor.sled.sc.gov' },
    // Nothing chosen yet: not shown.
    { label: 'Transaction register', linkType: 'page' },
    // A link that cannot be used: not shown either.
    { label: 'Bad', linkType: 'address', href: 'javascript:alert(1)' },
    { label: '', linkType: 'address', href: 'https://example.org' },
  ],
  orientationPercent: 86,
  page: 9,
}

describe('toStateRequired', () => {
  it('lists what has somewhere to go, A to Z (Jason, 2026-12-17)', () => {
    expect(toStateRequired(doc, { paths }).items).toEqual([
      { label: 'Annual audit', href: '/api/resources/file/audit.pdf', kind: 'file' },
      { label: 'Annual budget', href: '/about/budget', kind: 'page' },
      { label: 'Sex offender registry', href: 'https://sor.sled.sc.gov', kind: 'address' },
    ])
  })

  it('the orientation figure is a whole percent, or nothing', () => {
    expect(toStateRequired(doc, { paths }).orientationPercent).toBe(86)
    for (const bad of [null, undefined, -1, 101, 'x'])
      expect(
        toStateRequired({ ...doc, orientationPercent: bad }, { paths }).orientationPercent,
      ).toBeNull()
    expect(
      toStateRequired({ ...doc, orientationPercent: 86.4 }, { paths }).orientationPercent,
    ).toBe(86)
  })

  it('the footer links to the page that shows it, when chosen', () => {
    expect(toStateRequired(doc, { paths }).pageHref).toBe('/state-required')
    expect(toStateRequired({ ...doc, page: null }, { paths }).pageHref).toBeNull()
    expect(toStateRequired(null, { paths })).toEqual({
      items: [],
      orientationPercent: null,
      pageHref: null,
    })
  })

  it('on a school’s site, the district’s pages and files are the district’s addresses', () => {
    const shown = toStateRequired(doc, {
      paths,
      district: { origin: 'https://ddtwo.org', locale: 'es' },
    })
    expect(shown.items.map(({ href }) => href)).toEqual([
      'https://ddtwo.org/api/resources/file/audit.pdf',
      'https://ddtwo.org/es/about/budget',
      'https://sor.sled.sc.gov',
    ])
    expect(shown.pageHref).toBe('https://ddtwo.org/es/state-required')
  })
})

describe('STATE_REQUIRED_ITEMS', () => {
  it('starts with the sixteen the state asks for (Jason, 2026-11-18), A to Z (2026-12-17)', () => {
    expect(STATE_REQUIRED_ITEMS).toHaveLength(16)
    expect(STATE_REQUIRED_ITEMS).toEqual(
      sortItems(STATE_REQUIRED_ITEMS.map((label) => ({ label }))).map(({ label }) => label),
    )
    expect(STATE_REQUIRED_ITEMS[0]).toBe('Administrative cost reports')
    expect(STATE_REQUIRED_ITEMS).toContain('McKinney-Vento information')
  })
})

describe('sortItems — the form kept A to Z on every save (Jason, 2026-12-17)', () => {
  it('by name, whatever the case; one with no name last', () => {
    expect(
      sortItems([
        { label: 'transaction register' },
        { label: '' },
        { label: 'Annual audit' },
        {},
      ]).map(({ label }) => label),
    ).toEqual(['Annual audit', 'transaction register', '', undefined])
  })
})

describe('the section’s "Show" (Jason, 2026-12-17)', async () => {
  const { toPageBlocks } = await import('@/content/blocks')
  it('the figure and the list unless chosen; the figure alone for the board’s page', () => {
    expect(toPageBlocks([{ id: 's', blockType: 'stateRequired' }])[0]).toMatchObject({
      show: 'both',
    })
    expect(
      toPageBlocks([{ id: 's', blockType: 'stateRequired', show: 'figure' }])[0],
    ).toMatchObject({
      show: 'figure',
    })
    expect(toPageBlocks([{ id: 's', blockType: 'stateRequired', show: 'neon' }])[0]).toMatchObject({
      show: 'both',
    })
  })
})
