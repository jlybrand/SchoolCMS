import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { readTokenBlocks } from '../../helpers/tokens'

/**
 * GUARDRAIL — the admin keeps its own design values (Jason, 2026-12-10).
 *
 * The admin and the public sites are different designs. While the admin loaded the public
 * tokens, public design work reached into it: #158's `--gutter` moved every admin screen's
 * margins and failed the admin axe gate. Now the admin has `--admin-*` values of its own
 * (`src/app/(payload)/admin-tokens.css`) and never loads or names a public token.
 */

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const ADMIN_LAYOUT = join(ROOT, 'src/app/(payload)/layout.tsx')
const ADMIN_TOKENS = join(ROOT, 'src/app/(payload)/admin-tokens.css')
const ADMIN_DIRS = [join(ROOT, 'src/admin'), join(ROOT, 'src/app/(payload)')]

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return files(path)
    return /\.(css|tsx?)$/.test(entry.name) ? [path] : []
  })

const adminFiles = ADMIN_DIRS.flatMap(files)
const stripComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '')
const usedProperties = (text: string): string[] =>
  [...stripComments(text).matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1]!)
const declaredIn = (file: string): string[] =>
  [...stripComments(readFileSync(file, 'utf8')).matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]!)

describe('admin design values', () => {
  it('the admin layout does not load the public site’s tokens', () => {
    const layout = readFileSync(ADMIN_LAYOUT, 'utf8')
    expect(layout).not.toMatch(/styles\/(tokens|globals)\.css/)
    expect(layout).toMatch(/import '\.\/admin-tokens\.css'/)
  })

  it('every admin value is named --admin-*, so none can share a name with Payload’s', () => {
    const declared = declaredIn(ADMIN_TOKENS)
    expect(declared.length).toBeGreaterThan(10)
    expect(declared.filter((name) => !name.startsWith('--admin-'))).toEqual([])
  })

  it('no admin file uses a public token', () => {
    const publicNames = new Set(readTokenBlocks().flatMap((block) => Object.keys(block.tokens)))
    const offenders = adminFiles.flatMap((file) =>
      usedProperties(readFileSync(file, 'utf8'))
        .filter((name) => publicNames.has(name))
        .map((name) => `${relative(ROOT, file)}: ${name}`),
    )
    expect(offenders).toEqual([])
  })

  it('every --admin-* value the admin uses is declared', () => {
    const declared = new Set(declaredIn(ADMIN_TOKENS))
    const missing = adminFiles.flatMap((file) =>
      usedProperties(readFileSync(file, 'utf8'))
        .filter((name) => name.startsWith('--admin-') && !declared.has(name))
        .map((name) => `${relative(ROOT, file)}: ${name}`),
    )
    expect(missing).toEqual([])
  })
})
