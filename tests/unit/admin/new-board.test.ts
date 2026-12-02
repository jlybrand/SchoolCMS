import { describe, expect, it } from 'vitest'

import { newBoardHref, siteFromQuery } from '@/admin/Boards/new-board'

/** New board (Jason, 2026-12-02): its address, with or without the site. */
describe('newBoardHref', () => {
  it('names the site when there is one', () => {
    expect(newBoardHref('2')).toBe('/admin/new-board?site=2')
    expect(newBoardHref()).toBe('/admin/new-board')
    expect(newBoardHref(null)).toBe('/admin/new-board')
  })
})

describe('siteFromQuery', () => {
  it('reads one numeric id and refuses anything else', () => {
    expect(siteFromQuery({ site: '2' })).toBe('2')
    for (const query of [{}, null, undefined, { site: '' }, { site: 'x' }, { site: ['1'] }]) {
      expect(siteFromQuery(query), JSON.stringify(query)).toBeNull()
    }
  })
})
