import { describe, expect, it } from 'vitest'

import { toMyFile } from '@/admin/SchoolPlane/school-data'

/** A library file as the file library lists it. */
describe('toMyFile — its preview', () => {
  const file = (over: Record<string, unknown>) =>
    toMyFile({ id: 9, kind: 'image', url: '/api/resources/file/gym.png', ...over }, new Map())

  it('an image’s smallest copy', () => {
    expect(
      file({ sizes: { thumbnail: { url: '/api/resources/file/gym-400.webp' } } })?.thumbnail,
    ).toBe('/api/resources/file/gym-400.webp')
  })

  it('an SVG, which has no smaller copies, shows itself (Jason, 2026-12-17)', () => {
    expect(
      file({
        mimeType: 'image/svg+xml',
        url: '/api/resources/file/logo.svg',
        sizes: { thumbnail: { url: null } },
      })?.thumbnail,
    ).toBe('/api/resources/file/logo.svg')
  })

  it('a document has none', () => {
    expect(file({ kind: 'document', url: '/api/resources/file/menu.pdf' })?.thumbnail).toBeNull()
  })
})
