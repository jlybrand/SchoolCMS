import { describe, expect, it } from 'vitest'

import { FIGURE_ICONS } from '@/content/types'
import { FIGURE_ICON_GROUPS, FIGURE_ICON_OPTIONS } from '@/lib/figure-icons'

describe('the figure icons (Jason, 2026-12-15)', () => {
  it('every icon is offered exactly once, under a name of its own', () => {
    const icons = FIGURE_ICON_GROUPS.flatMap((group) => group.icons)
    expect(icons.map((icon) => icon.value).sort()).toEqual([...FIGURE_ICONS].sort())
    expect(new Set(icons.map((icon) => icon.label)).size).toBe(icons.length)
  })

  it('no icon is the first choice', () => {
    expect(FIGURE_ICON_OPTIONS[0]).toEqual({ value: 'none', label: 'No icon' })
  })
})
