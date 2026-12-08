import { describe, expect, it } from 'vitest'

import { parseTagged, serializeTagged, tagsMatch } from '@/lib/translation/tagged'

/**
 * A sentence as the correction editor holds it (Phase 7 PR 3; Jason, 2026-12-09: corrected in the
 * usual text editor). The pipeline carries formatting and links as numbered tags (`./inline.ts`);
 * the editor shows each as a formatted part. Parsed to parts and back without loss, and a
 * correction is only accepted if every part of the English survives — once each, nested as it was.
 */

describe('parseTagged / serializeTagged', () => {
  it('plain words are one text part', () => {
    expect(parseTagged('Forms are due Friday.')).toEqual([
      { kind: 'text', text: 'Forms are due Friday.' },
    ])
  })

  it('tags become numbered parts holding their words; escaped characters read as typed', () => {
    expect(parseTagged('Bring the <t1>form</t1> &amp; <t2>pay <t3>now</t3></t2>')).toEqual([
      { kind: 'text', text: 'Bring the ' },
      { kind: 'part', n: 1, children: [{ kind: 'text', text: 'form' }] },
      { kind: 'text', text: ' & ' },
      {
        kind: 'part',
        n: 2,
        children: [
          { kind: 'text', text: 'pay ' },
          { kind: 'part', n: 3, children: [{ kind: 'text', text: 'now' }] },
        ],
      },
    ])
  })

  it('round-trips exactly', () => {
    for (const text of [
      'Plain.',
      'Bring the <t1>form</t1> &amp; <t2>pay <t3>now</t3></t2>',
      'a &lt;b&gt; c',
    ]) {
      expect(serializeTagged(parseTagged(text))).toBe(text)
    }
  })

  it('escapes what a person typed, so it can never become a tag', () => {
    expect(serializeTagged([{ kind: 'text', text: 'Grades <t1> & up' }])).toBe(
      'Grades &lt;t1&gt; &amp; up',
    )
  })
})

describe('tagsMatch — a correction keeps every part of the English', () => {
  const source = 'Bring the <t1>permission form</t1> and <t2>pay <t3>online</t3></t2>.'

  it('the same parts, reworded and moved, are fine — word order is the language’s', () => {
    expect(
      tagsMatch(source, 'Pague <t2>en <t3>línea</t3></t2> y traiga el <t1>formulario</t1>.'),
    ).toBe(true)
  })

  it.each([
    ['a part removed', 'Traiga el formulario y <t2>pague <t3>en línea</t3></t2>.'],
    ['a part repeated', '<t1>a</t1> <t1>b</t1> <t2>c <t3>d</t3></t2>'],
    ['a part invented', '<t1>a</t1> <t2>b <t3>c</t3></t2> <t4>d</t4>'],
    ['a part moved out of the one it was in', '<t1>a</t1> <t2>b</t2> <t3>c</t3>'],
    ['a tag left open', '<t1>a <t2>b <t3>c</t3></t2>'],
  ])('%s is refused', (_label, edited) => {
    expect(tagsMatch(source, edited)).toBe(false)
  })

  it('a plain sentence: any plain correction, and no tags at all', () => {
    expect(tagsMatch('Forms are due Friday.', 'Los formularios vencen el viernes.')).toBe(true)
    expect(tagsMatch('Forms are due Friday.', 'Los <t1>formularios</t1>.')).toBe(false)
  })
})
