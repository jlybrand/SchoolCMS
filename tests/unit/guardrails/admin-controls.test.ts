import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

/**
 * GUARDRAIL — one look for the admin's buttons and titles (Jason, 2026-12-16). Each screen had drawn its
 * own: "New post" small and navy, "Upload a file" large and black. A module takes the shared look with
 * `composes` (`src/admin/Controls/controls.module.css`) and says only where the thing sits.
 */
const ADMIN = fileURLToPath(new URL('../../../src/admin', import.meta.url))
const SHARED = join(ADMIN, 'Controls/controls.module.css')

const modules = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? modules(path) : entry.name.endsWith('.module.css') ? [path] : []
  })

const rules = modules(ADMIN)
  .filter((file) => file !== SHARED)
  .flatMap((file) =>
    [
      ...readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .matchAll(/([^{}]+)\{([^{}]*)\}/g),
    ].map(([, selector, body]) => ({
      where: `${relative(ADMIN, file)} ${selector!.trim()}`,
      selector: selector!.trim(),
      body: body!,
    })),
  )

/** Words in a row, not headings: a page's name, a person's job title, a status. */
const NOT_HEADINGS = [
  'Nav/PagesPanel.module.css .title',
  'StaffGroups/MembersField.module.css .title',
  'SendForApproval/ReviewStatusField.module.css .heading',
]

const named = (pattern: RegExp) => rules.filter(({ selector }) => pattern.test(selector))

describe('the admin’s shared look', () => {
  it('every button takes it, and none sets a color, size or weight of its own', () => {
    const buttons = named(/^\.(button|primary|secondary|dangerButton)$/)
    expect(buttons.length).toBeGreaterThan(10)
    expect(
      buttons
        .filter(
          ({ body }) =>
            !/composes:/.test(body) ||
            /(^|[;\s])(background|color|border|font|font-size|font-weight|min-block-size)\s*:/.test(
              body,
            ),
        )
        // The "?" beside a label: round, and not an action.
        .filter(({ where }) => !where.startsWith('HelpTip/'))
        .map(({ where }) => where),
    ).toEqual([])
  })

  it('every title takes it', () => {
    const titles = named(/^\.(title|dialogTitle|heading|subtitle)$/)
    expect(titles.length).toBeGreaterThan(10)
    expect(
      titles
        .filter(({ where }) => !NOT_HEADINGS.includes(where))
        .filter(({ body }) => !/composes:/.test(body) || /font-size\s*:/.test(body))
        .map(({ where }) => where),
    ).toEqual([])
  })

  it('by a relative path: Storybook cannot follow "@/" in a stylesheet, and draws nothing', () => {
    expect(
      rules.filter(({ body }) => /composes:[^;]*from '@\//.test(body)).map(({ where }) => where),
    ).toEqual([])
  })
})
