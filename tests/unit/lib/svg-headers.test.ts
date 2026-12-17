import { describe, expect, it } from 'vitest'

import { withSvgSandbox } from '@/lib/svg-headers'

/**
 * An SVG opened on its own address runs as the site, with the viewer's session — so it is served
 * sandboxed (Jason, 2026-12-11), on top of Payload's own policy, which blocks scripts.
 */
const PAYLOADS = "script-src 'none'; frame-src 'none'; object-src 'none'"

describe('withSvgSandbox', () => {
  it('sandboxes an SVG, keeping Payload’s policy', () => {
    const headers = withSvgSandbox(
      new Headers({ 'Content-Type': 'image/svg+xml', 'Content-Security-Policy': PAYLOADS }),
    )
    expect(headers.get('Content-Security-Policy')).toBe(`${PAYLOADS}; sandbox`)
  })

  it('whatever the type’s spelling, and with no policy of its own', () => {
    const headers = withSvgSandbox(new Headers({ 'Content-Type': 'Image/SVG+XML; charset=utf-8' }))
    expect(headers.get('Content-Security-Policy')).toBe('sandbox')
  })

  it('leaves every other file as it was', () => {
    const headers = withSvgSandbox(new Headers({ 'Content-Type': 'image/png' }))
    expect(headers.get('Content-Security-Policy')).toBeNull()
  })
})
