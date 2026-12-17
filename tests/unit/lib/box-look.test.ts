import { describe, expect, it } from 'vitest'

import { checkSchoolLayout } from '@/access/school-layout'
import { diffLayout } from '@/admin/Approvals/page-diff'
import { toPageBlocks } from '@/content/blocks'
import { BOX_BACKGROUNDS, BOX_BORDERS, boxOf } from '@/lib/box-look'

/**
 * A box around a Text section or a column (Jason, 2026-12-17): a background and a border from fixed choices, in
 * the site's own colors. Schools choose too.
 */
const words = (text: string) => ({
  root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] },
})
const text = (over: Record<string, unknown> = {}) => ({
  id: 't',
  blockType: 'richText',
  content: words('Our open house is on Thursday.'),
  ...over,
})

describe('the choices', () => {
  it('both sites’ colors, light and full, and lines or a bar at the start', () => {
    expect(BOX_BACKGROUNDS.map(({ value }) => value)).toEqual([
      'none',
      'gray',
      'primaryLight',
      'primary',
      'secondaryLight',
      'secondary',
    ])
    expect(BOX_BORDERS.map(({ value }) => value)).toEqual([
      'none',
      'gray',
      'primary',
      'secondary',
      'primaryBar',
      'secondaryBar',
    ])
  })

  it('reads only a known choice; None, or an unknown one, is no box', () => {
    expect(boxOf({ background: 'primary', border: 'secondaryBar' })).toEqual({
      box: { background: 'primary', border: 'secondaryBar' },
    })
    expect(boxOf({ background: 'none', border: 'gray' })).toEqual({ box: { border: 'gray' } })
    expect(boxOf({ background: 'neon' })).toEqual({})
    expect(boxOf({})).toEqual({})
  })
})

describe('on the page', () => {
  it('a Text section carries its box', () => {
    expect(toPageBlocks([text({ background: 'secondaryLight' })])[0]).toMatchObject({
      kind: 'richText',
      box: { background: 'secondaryLight' },
    })
    expect(toPageBlocks([text()])[0]).not.toHaveProperty('box')
  })

  it('each column carries its own', () => {
    const [block] = toPageBlocks([
      {
        id: 'c',
        blockType: 'twoColumns',
        columns: [{ content: [text()], border: 'primaryBar' }, { content: [text()] }],
      },
    ]) as { columns: { box?: unknown }[] }[]
    expect(block!.columns[0]!.box).toEqual({ border: 'primaryBar' })
    expect(block!.columns[1]).not.toHaveProperty('box')
  })
})

describe('equal height (Jason, 2026-12-17)', () => {
  const set = (over: Record<string, unknown> = {}) =>
    toPageBlocks([
      {
        id: 'c',
        blockType: 'twoColumns',
        columns: [{ content: [text()], background: 'gray' }, { content: [text()] }],
        ...over,
      },
    ])[0]
  it('only when chosen', () => {
    expect(set({ equalHeight: true })).toMatchObject({ equalHeight: true })
    expect(set()).not.toHaveProperty('equalHeight')
  })
})

describe('schools (Jason, 2026-12-17)', () => {
  const columns = (box: Record<string, unknown>) => [
    {
      id: 'c',
      blockType: 'twoColumns',
      heading: 'Get involved',
      columns: [
        { id: 'c0', heading: 'PTA', content: [text()], ...box },
        { id: 'c1', heading: 'SIC', content: [text()] },
      ],
    },
  ]
  it('may box a column of the district’s columns, and still not change its heading', () => {
    expect(checkSchoolLayout(columns({}), columns({ background: 'gray' })).ok).toBe(true)
    const renamed = columns({})
    renamed[0]!.columns[0]!.heading = 'Parents'
    expect(checkSchoolLayout(columns({}), renamed).ok).toBe(false)
  })
})

describe('the approval view', () => {
  it('says the box changed, in words', () => {
    const diff = JSON.stringify(
      diffLayout([text()], [text({ background: 'primary', border: 'gray' })]),
    )
    expect(diff).toContain('background: Primary color')
    expect(diff).toContain('border: Gray line')
  })
})
