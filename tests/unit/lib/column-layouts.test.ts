import { describe, expect, it } from 'vitest'

import { checkSchoolLayout, schoolPalette } from '@/access/school-layout'
import { pasteRefusal } from '@/admin/CopySection/copied-section'
import { diffLayout } from '@/admin/Approvals/page-diff'
import { blockLibrary } from '@/collections/blocks'
import { toPageBlocks } from '@/content/blocks'
import { COLUMN_LAYOUTS, isColumns, offeredSections } from '@/lib/column-layouts'

/** One section per column layout (Jason, 2026-12-16), and every rule that knows Columns knows each of them. */
const words = (text: string) => ({
  root: { type: 'root', children: [{ type: 'paragraph', children: [{ type: 'text', text }] }] },
})
const text = (id: string, value: string) => ({ id, blockType: 'richText', content: words(value) })
const section = (slug: string, count: number, first = 'First') => ({
  id: 's',
  blockType: slug,
  columns: Array.from({ length: count }, (_, i) => ({
    id: `c${i}`,
    content: [text(`t${i}`, i === 0 ? first : `Column ${i + 1}`)],
  })),
})

describe.each(COLUMN_LAYOUTS)('$label', ({ slug, count, narrow, wide }) => {
  it('is a section, with exactly its columns, there from the start', () => {
    const block = blockLibrary.find((b) => b.slug === slug)
    const columns = block?.fields.find((f) => 'name' in f && f.name === 'columns')
    expect(columns).toMatchObject({ type: 'array', minRows: count, maxRows: count })
    expect((columns as { defaultValue?: unknown[] }).defaultValue).toHaveLength(count)
    expect(isColumns(slug)).toBe(true)
  })

  it('reaches the page as columns, all of them, saying how they sit', () => {
    const [block] = toPageBlocks([section(slug, count)])
    expect(block).toMatchObject({ kind: 'columns' })
    const columns = block as { columns: unknown[]; narrow?: string; wide?: boolean }
    expect(columns.columns).toHaveLength(count)
    expect(columns.narrow).toBe(narrow)
    expect(columns.wide ?? false).toBe(wide)
  })

  it('a school writes in a column, and cannot add, remove or change the section', () => {
    const before = [section(slug, count)]
    expect(checkSchoolLayout(before, [section(slug, count, 'Changed')]).ok).toBe(true)
    expect(checkSchoolLayout(before, []).ok).toBe(false)
    expect(checkSchoolLayout([], before).ok).toBe(false)
    expect(checkSchoolLayout(before, [section(slug, count - 1)]).ok).toBe(false)
    expect(schoolPalette([])).not.toContain(slug)
  })

  it('the approval view shows what changed inside it', () => {
    const diff = JSON.stringify(
      diffLayout([section(slug, count)], [section(slug, count, 'Changed')]),
    )
    expect(diff).toContain('In column 1')
  })
})

describe('the first Columns', () => {
  const library = blockLibrary.map(({ slug }) => slug)
  it('is offered only on a page that has one', () => {
    expect(offeredSections(library, [])).not.toContain('columns')
    expect(offeredSections(library, undefined)).toContain('twoColumns')
    expect(offeredSections(library, [{ blockType: 'columns' }])).toContain('columns')
  })

  it('pasted elsewhere, says what to use', () => {
    const copied = { blockType: 'columns', name: 'Columns', site: '4', fields: {} }
    expect(
      pasteRefusal(copied, {
        site: '4',
        allowed: library,
        mayAdd: ['twoColumns'],
        inColumn: false,
      }),
    ).toMatch(/Two columns/)
  })
})
