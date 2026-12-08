import { createHash } from 'node:crypto'

import { describe, expect, it } from 'vitest'

import { isTranslatable, normalizeSource, sourceHash } from '@/lib/translation/source'

/**
 * The source side of the translation pipeline (`08` §4): one piece of English text is
 * normalized, and its fingerprint is what a translation is stored and found under. Change the
 * English and the fingerprint changes, so the old translation is simply never looked up again —
 * nothing to purge, nothing to go stale.
 */

describe('normalizeSource', () => {
  it('trims and collapses whitespace, including non-breaking spaces and line breaks', () => {
    expect(normalizeSource('  Upcoming  events\n\tthis   week ')).toBe('Upcoming events this week')
  })

  it('composes Unicode, so the same words typed two ways are one string', () => {
    // "é" as one code point, and as "e" + a combining accent.
    expect(normalizeSource('Café')).toBe(normalizeSource('Café'))
  })

  it('keeps case and punctuation — they change the meaning', () => {
    expect(normalizeSource('Closed Monday!')).toBe('Closed Monday!')
    expect(normalizeSource('closed monday')).not.toBe(normalizeSource('Closed Monday!'))
  })
})

describe('isTranslatable', () => {
  it.each([
    ['words', 'Upcoming events', true],
    ['a single word', 'Menu', true],
    ['an accented word', 'Café', true],
    ['empty', '', false],
    ['only spaces', '   ', false],
    ['a number', '2026', false],
    ['a phone number', '(843) 555-0100', false],
    ['a score', '3–1', false],
    ['punctuation', '—', false],
  ])('%s', (_label, text, expected) => {
    expect(isTranslatable(text)).toBe(expected)
  })
})

describe('sourceHash', () => {
  it('is a stable SHA-256 hex fingerprint', () => {
    const hash = sourceHash('Upcoming events')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(sourceHash('Upcoming events')).toBe(hash)
  })

  it('is the same for text that normalizes the same', () => {
    expect(sourceHash('  Upcoming   events ')).toBe(sourceHash('Upcoming events'))
  })

  it('changes when the words change, however slightly', () => {
    expect(sourceHash('Upcoming events')).not.toBe(sourceHash('Upcoming events.'))
  })

  it('is versioned: not a bare hash of the text, so a change to normalizing can re-key', () => {
    const bare = createHash('sha256').update('Upcoming events').digest('hex')
    expect(sourceHash('Upcoming events')).not.toBe(bare)
  })
})
