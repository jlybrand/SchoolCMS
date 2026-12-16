import { describe, expect, it } from 'vitest'

import { isRecordScreen, pickedCookie, pickedFrom } from '@/admin/SitePicker/picked-site'

/** The site the district picks, which stays picked (Jason, 2026-12-16) — PURE. */
const SITES = [{ id: '1' }, { id: '4' }]

describe('pickedFrom', () => {
  it('a site there is; anything else is every site', () => {
    expect(pickedFrom('4', SITES)).toBe('4')
    for (const cookie of [undefined, '', '9', '4; drop', 'all'])
      expect(pickedFrom(cookie, SITES)).toBeNull()
  })
})

describe('pickedCookie', () => {
  it('keeps the pick for a year, and clears it for every site or for nonsense', () => {
    expect(pickedCookie('4')).toBe('dd2-site=4; path=/admin; max-age=31536000; samesite=lax')
    for (const site of [null, '4; path=/', ''])
      expect(pickedCookie(site)).toBe('dd2-site=; path=/admin; max-age=0; samesite=lax')
  })
})

describe('isRecordScreen', () => {
  it.each([
    ['/admin/collections/pages/41', true],
    ['/admin/collections/posts/create', true],
    ['/admin/collections/pages/41/versions', true],
    ['/admin/new-post', true],
    ['/admin/collections/events', false],
    ['/admin/file-library', false],
    ['/admin/globals/languages', false],
    ['/admin', false],
  ])('%s: %s', (path, expected) => {
    expect(isRecordScreen(path)).toBe(expected)
  })
})
