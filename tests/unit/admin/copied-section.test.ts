import { describe, expect, it } from 'vitest'

import {
  copiedSection,
  pastedFields,
  pasteRefusal,
  withSite,
} from '@/admin/CopySection/copied-section'

/** Copy a section, paste it elsewhere (Jason, 2026-12-16) — PURE. The shape is Payload 3.93's clipboard. */
const raw = (over: object = {}) =>
  JSON.stringify({
    type: 'blocks',
    path: 'layout',
    rowIndex: 1,
    blocks: [{ slug: 'cardGrid', labels: { singular: 'Cards' } }, { slug: 'hero' }],
    data: {
      'layout.1.id': { value: 'old', initialValue: 'old' },
      'layout.1.blockType': { value: 'cardGrid' },
      'layout.1.heading': {
        value: 'Clubs',
        initialValue: 'Was',
        valid: false,
        errorMessage: 'No',
        lastRenderedPath: 'layout.1.heading',
      },
      'layout.1.cards': {
        value: 1,
        disableFormData: true,
        rows: [{ id: 'card', isLoading: false, lastRenderedPath: 'layout.1.cards.0' }],
      },
      'layout.1.cards.0.id': { value: 'card' },
      'layout.1.cards.0.title': { value: 'Chess' },
      'layout.10.heading': { value: 'Another section' },
    },
    ...over,
  })
const copied = () => copiedSection(withSite(raw(), '4'))!

describe('copiedSection', () => {
  it('is the one section, by the paths inside it', () => {
    expect(copied()).toMatchObject({ blockType: 'cardGrid', name: 'Cards', site: '4' })
    expect(Object.keys(copied().fields)).toEqual([
      'id',
      'blockType',
      'heading',
      'cards',
      'cards.0.id',
      'cards.0.title',
    ])
  })

  it('nothing for a whole list, a row that is not a section, no known site, or no copy', () => {
    for (const value of [
      withSite(raw({ rowIndex: undefined }), '4'),
      withSite(raw({ type: 'array' }), '4'),
      withSite('not json', '4'),
      raw(),
      null,
      'null',
    ])
      expect(copiedSection(value)).toBeNull()
  })
})

describe('pasteRefusal', () => {
  const here = {
    site: '4',
    allowed: ['richText', 'cardGrid'],
    mayAdd: null,
    inColumn: true,
  }
  it('is judged by the section copied alone, not all its list allows', () => {
    expect(pasteRefusal(copied(), here)).toBeNull()
  })
  it('says why in words', () => {
    expect(pasteRefusal(copied(), { ...here, allowed: ['richText'] })).toMatch(
      /“Cards” can’t go inside a column/,
    )
    expect(pasteRefusal(copied(), { ...here, mayAdd: ['richText'] })).toMatch(/Only the district/)
    expect(pasteRefusal(copied(), { ...here, site: '5' })).toMatch(/another site/)
    expect(pasteRefusal(copied(), { ...here, site: null })).toMatch(/another site/)
  })
})

describe('pastedFields', () => {
  let n = 0
  const fields = () => {
    n = 0
    return pastedFields(copied(), () => `new${++n}`)
  }

  it('carries what was filled in, and none of how it stood', () => {
    expect(fields().heading).toEqual({
      value: 'Clubs',
      initialValue: 'Clubs',
      valid: true,
      passesCondition: true,
    })
    expect(fields()['cards.0.title']).toMatchObject({ value: 'Chess' })
  })

  it('gives it, and every row in it, a new id — the list and the row agreeing', () => {
    const all = fields()
    expect(all.id?.value).toBe('new1')
    const row = all['cards.0.id']?.value
    expect(row).toMatch(/^new/)
    expect(all.cards).toEqual({
      value: 1,
      initialValue: 1,
      valid: true,
      passesCondition: true,
      disableFormData: true,
      rows: [{ id: row }],
    })
    expect(JSON.stringify(all)).not.toContain('old')
  })
})
