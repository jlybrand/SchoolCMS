import { describe, expect, it } from 'vitest'

import { LINK_TARGET_COMPONENT, LINK_TARGET_KEEP_RENDERED, dd2LinkFields } from '@/lib/link-fields'

/**
 * THE LINK DIALOG'S FIELDS (Jason, 2026-11-19: the link dialog "should be much smaller and should
 * offer linking to any page on the website via permalink, a media file…").
 *
 * Payload's own fields, reworded and reordered, never rebuilt: the link node, the floating
 * editor's Edit and Remove, and validation stay Payload's. What changes is what an author reads —
 * two plain choices, a page or file of THIS site first — and the page picker, which is ours: a
 * native `<select>` (Payload's react-select fails axe, payload-select-fails-axe).
 */

/** The shape `LinkFeature` hands `fields` — Payload's base fields, labels as functions. */
const base = [
  { name: 'text', type: 'text', label: () => 'Text to display', required: true },
  {
    name: 'linkType',
    type: 'radio',
    admin: { description: () => 'Choose between…' },
    defaultValue: 'custom',
    label: () => 'Link Type',
    options: [
      { label: () => 'Custom URL', value: 'custom' },
      { label: () => 'Internal Link', value: 'internal' },
    ],
    required: true,
  },
  {
    name: 'url',
    type: 'text',
    label: () => 'Enter a URL',
    required: true,
    admin: { condition: () => true },
  },
  {
    name: 'doc',
    type: 'relationship',
    relationTo: ['pages', 'resources'],
    label: () => 'Choose a document to link to',
    required: true,
    admin: { condition: () => true },
  },
  { name: 'newTab', type: 'checkbox', label: () => 'Open in new tab' },
] as never

const byName = (name: string) =>
  (dd2LinkFields(base) as { name: string }[]).find((f) => f.name === name) as Record<string, any>

describe('dd2LinkFields', () => {
  it('keeps Payload’s fields, in Payload’s order, and adds the screen-reader words last', () => {
    expect((dd2LinkFields(base) as { name: string }[]).map((f) => f.name)).toEqual([
      'text',
      'linkType',
      'url',
      'doc',
      'newTab',
      'ariaLabel',
    ])
  })

  it('offers two plain choices, this site first, and starts on it', () => {
    const linkType = byName('linkType')
    expect(linkType.options).toEqual([
      { label: 'A page or file on this site', value: 'internal' },
      { label: 'A web address, email or phone', value: 'custom' },
    ])
    expect(linkType.defaultValue).toBe('internal')
    expect(linkType.label).toBe('Link to')
    expect(linkType.admin?.description).toBeUndefined()
  })

  it('names the fields in plain words', () => {
    expect(byName('text').label).toBe('Words of the link')
    expect(byName('url').label).toBe('Web address, email or phone')
    expect(byName('doc').label).toBe('Page or file')
    expect(byName('newTab').label).toBe('Open in a new tab')
  })

  it('picks a page or file with DD2’s own native select, keeping Payload’s condition and rule', () => {
    const doc = byName('doc')
    expect(doc.admin.components.Field).toBe(LINK_TARGET_COMPONENT)
    /**
     * And it is rendered on EVERY form-state request. A failed save REPLACES the drawer's form
     * state with the server's, which re-renders only fields that ask to be — so without this the
     * picker vanished after "This field is required." and Payload's react-select came back
     * (found 2026-11-19). A field with `afterInput` always asks.
     */
    expect(doc.admin.components.afterInput).toEqual([LINK_TARGET_KEEP_RENDERED])
    expect(typeof doc.admin.condition).toBe('function')
    expect(doc.required).toBe(true)
    expect(doc.relationTo).toEqual(['pages', 'resources'])
    // The url field keeps Payload's condition and validation too.
    expect(typeof byName('url').admin.condition).toBe('function')
  })

  it('does not change what it was given', () => {
    dd2LinkFields(base)
    expect((base as unknown as { label: () => string }[])[0]!.label()).toBe('Text to display')
  })
})

/**
 * A link is in the words from the moment its dialog opens, with no page chosen yet. An autosave then was
 * refused, and the form never saved again: the link, and everything typed after it, was lost
 * (found 2026-12-16).
 */
describe('a link not finished yet', () => {
  const check = (name: string, value: unknown, query: object) =>
    byName(name).validate(value, {
      required: true,
      relationTo: ['pages', 'resources'],
      siblingData: {},
      req: { query, t: (key: string) => key, payload: {} },
    })

  it('does not stop an autosave', async () => {
    for (const [name, empty] of [
      ['doc', null],
      ['doc', undefined],
      ['url', ''],
      ['text', ''],
    ] as const)
      expect(await check(name, empty, { autosave: 'true' }), name).toBe(true)
  })

  it('stops any other save: Publish, Send for approval, the API, and the dialog’s own', async () => {
    for (const query of [{}, { draft: 'true' }, { autosave: 'false' }])
      for (const name of ['doc', 'url', 'text'])
        expect(await check(name, null, query), name).not.toBe(true)
  })
})
