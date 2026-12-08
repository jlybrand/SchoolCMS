import { describe, expect, it } from 'vitest'

import { readableParts } from '@/lib/translation/readable'

/**
 * A sentence as staff read it on the "Translations" screen (Phase 7 PR 3): never the pipeline's
 * tags — its formatted or linked words marked as such, its escaped characters as typed.
 */
describe('readableParts', () => {
  it('plain words are one plain part', () => {
    expect(readableParts('Forms are due Friday.')).toEqual([
      { text: 'Forms are due Friday.', marked: false },
    ])
  })

  it('formatted or linked words are marked parts, with no tags left', () => {
    expect(readableParts('Bring your <t1>lunch</t1> and the <t2>form</t2>.')).toEqual([
      { text: 'Bring your ', marked: false },
      { text: 'lunch', marked: true },
      { text: ' and the ', marked: false },
      { text: 'form', marked: true },
      { text: '.', marked: false },
    ])
  })

  it('nested formatting inside a link is one marked part', () => {
    expect(readableParts('<t1>Read <t2>this</t2></t1> now')).toEqual([
      { text: 'Read this', marked: true },
      { text: ' now', marked: false },
    ])
  })

  it('escaped characters read as typed', () => {
    expect(readableParts('Grades &lt;3 &amp; up')).toEqual([
      { text: 'Grades <3 & up', marked: false },
    ])
  })
})
