import { describe, expect, it } from 'vitest'

import { fillLinks } from '@/content/rich-text-links'
import type { RichText } from '@/content/types'

/**
 * Links to library FILES, filled in (Jason, 2026-11-19). The mapper leaves each one waiting —
 * `href: ''`, `file: { id }` — and this fills its address and its note ("PDF, 240 KB", WCAG
 * 2.4.4: nobody opens a 12 MB spreadsheet expecting a page) from one library read. A file that
 * is gone, or another site's, is not in the map: its link stays waiting and renders as words.
 *
 * `fillLinks` is the pure half; `fillRichTextLinks` adds the one read.
 */

const waiting = (id: string, words = 'Supply list') => ({
  kind: 'link' as const,
  href: '',
  file: { id, note: null },
  newTab: false,
  children: [{ kind: 'text' as const, text: words, marks: [] }],
})

const files = new Map([['7', { href: '/api/resources/file/supplies.pdf', note: 'PDF, 240 KB' }]])

describe('fillLinks', () => {
  it('fills a waiting file link with its address and note, anywhere in what it is given', () => {
    const words: RichText = [
      { kind: 'paragraph', children: [waiting('7')] },
      {
        kind: 'list',
        ordered: false,
        items: [{ children: [waiting('7', 'Again')], list: null }],
      },
    ]
    const filled = fillLinks({ sections: [{ words }] }, files)
    expect(filled.sections[0]!.words[0]).toEqual({
      kind: 'paragraph',
      children: [
        {
          ...waiting('7'),
          href: '/api/resources/file/supplies.pdf',
          file: { id: '7', note: 'PDF, 240 KB' },
        },
      ],
    })
    expect(JSON.stringify(filled)).not.toContain('"href":""')
  })

  it('leaves a link to a missing file waiting, so it renders as words', () => {
    expect(fillLinks([waiting('99')], files)).toEqual([waiting('99')])
  })

  it('does not change what it was given', () => {
    const words = [waiting('7')]
    fillLinks(words, files)
    expect(words[0]!.href).toBe('')
  })
})
