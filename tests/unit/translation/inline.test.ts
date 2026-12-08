import { describe, expect, it } from 'vitest'

import type { RichTextInline } from '@/content/types'
import { decodeInline, encodeInline } from '@/lib/translation/inline'

/**
 * A paragraph's words go to the engine as ONE string, so it can reorder and inflect them as the
 * language needs — with its bold, italic and links as numbered tags (`<t1>…</t1>`), which come back
 * around the translated words and are rebuilt into the same structure. An answer whose tags do not
 * match is not trusted: the caller keeps that paragraph in English.
 */

const text = (t: string, marks: ('strong' | 'em' | 'large')[] = []): RichTextInline => ({
  kind: 'text',
  text: t,
  marks,
})
const link = (href: string, children: RichTextInline[], extra = {}): RichTextInline => ({
  kind: 'link',
  href,
  newTab: false,
  children: children as never,
  ...extra,
})

describe('encodeInline', () => {
  it('plain words are just the words', () => {
    expect(encodeInline([text('Forms are due Friday.')]).source).toBe('Forms are due Friday.')
  })

  it('bold, italic and links become numbered tags, in order', () => {
    const { source } = encodeInline([
      text('Bring your '),
      text('lunch', ['strong']),
      text(' and the '),
      link('/forms', [text('permission form')]),
      text('.'),
    ])
    expect(source).toBe('Bring your <t1>lunch</t1> and the <t2>permission form</t2>.')
  })

  it('formatting inside a link nests', () => {
    const { source } = encodeInline([link('/a', [text('Read '), text('this', ['em'])])])
    expect(source).toBe('<t1>Read <t2>this</t2></t1>')
  })

  it('escapes the characters the tags use, so typed text can never look like a tag', () => {
    expect(encodeInline([text('Grades <t1> & up > 3')]).source).toBe(
      'Grades &lt;t1&gt; &amp; up &gt; 3',
    )
  })
})

describe('decodeInline', () => {
  const original = [
    text('Bring your '),
    text('lunch', ['strong']),
    text(' and the '),
    link('/forms', [text('permission form')], { newTab: true }),
    text('.'),
  ]
  const { source, slots } = encodeInline(original)

  it('the source decodes back to exactly what it came from', () => {
    expect(decodeInline(source, slots)).toEqual(original)
  })

  it('a translation keeps each tag’s formatting and link, around the translated words — reordered', () => {
    expect(
      decodeInline('Trae el <t2>formulario de permiso</t2> y tu <t1>almuerzo</t1>.', slots),
    ).toEqual([
      text('Trae el '),
      link('/forms', [text('formulario de permiso')], { newTab: true }),
      text(' y tu '),
      text('almuerzo', ['strong']),
      text('.'),
    ])
  })

  it('nested formatting inside a link comes back nested', () => {
    const nested = encodeInline([link('/a', [text('Read '), text('this', ['em'])])])
    expect(decodeInline('<t1>Lee <t2>esto</t2></t1>', nested.slots)).toEqual([
      link('/a', [text('Lee '), text('esto', ['em'])]),
    ])
  })

  it('unescapes the characters it escaped', () => {
    const { slots: none } = encodeInline([text('x')])
    expect(decodeInline('Notas &lt;3 &amp; más &gt; 2', none)).toEqual([text('Notas <3 & más > 2')])
  })

  it('keeps a link’s screen-reader words and file details', () => {
    const fileLink = link('/files/7', [text('the menu')], {
      ariaLabel: 'the menu (PDF)',
      file: { id: '7', note: 'PDF, 40 KB' },
    })
    const encoded = encodeInline([fileLink])
    const [back] = decodeInline('<t1>el menú</t1>', encoded.slots)!
    expect(back).toMatchObject({ kind: 'link', href: '/files/7', file: { id: '7' } })
  })

  describe('an answer that does not match is not trusted (null)', () => {
    it.each([
      ['a tag dropped', 'Trae tu <t1>almuerzo</t1>.'],
      ['a tag invented', 'Trae <t1>a</t1> <t2>b</t2> <t3>c</t3>'],
      ['a tag used twice', '<t1>a</t1> <t1>b</t1> <t2>c</t2>'],
      ['a tag left open', 'Trae <t1>almuerzo y <t2>el formulario</t2>.'],
      ['tags crossed', '<t1>a <t2>b</t1> c</t2>'],
      ['a link inside bold', '<t1>a <t2>b</t2></t1>'],
      ['a stray closing tag', 'a </t1> <t1>b</t1> <t2>c</t2>'],
    ])('%s', (_label, answer) => {
      expect(decodeInline(answer, slots)).toBeNull()
    })
  })
})
