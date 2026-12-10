import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Reads design tokens out of `src/styles/tokens/` (via `src/styles/tokens.css`).
 *
 * Test-only, deliberately. Production never parses CSS to learn token values — at render
 * the browser resolves them, and `src/lib/theme.ts` validates a tenant's overrides
 * from its own field values. What the token suite needs is the *shipped defaults*, and the
 * only honest source for those is the stylesheet itself. A TypeScript mirror of the token
 * values would pass its own test while the CSS drifted.
 */

/**
 * The token files (three tiers, 2026-12-10): the raw palette and scales, the purpose names that
 * components use, and the per-language typography. `src/styles/tokens.css` only imports them.
 */
const TOKEN_DIR = new URL('../../src/styles/tokens/', import.meta.url)
const TOKEN_FILES = ['primitives.css', 'semantic.css', 'locale.css'].map((name) =>
  fileURLToPath(new URL(name, TOKEN_DIR)),
)
const SRC_DIR = fileURLToPath(new URL('../../src/', import.meta.url))

export type TokenBlock = {
  /** The selector list as authored, e.g. `:root` or `:root:lang(zh-Hans), :root:lang(ko)`. */
  readonly selector: string
  readonly tokens: Readonly<Record<string, string>>
}

const CUSTOM_PROPERTY = /(--[\w-]+)\s*:\s*([^;]+);/g

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

/**
 * Top-level rule blocks, in source order. Nested at-rules are not expected in the token
 * file; if one is added, its declarations are attributed to the enclosing block, which is
 * close enough for the assertions here and will read oddly enough to prompt a fix.
 */
export const readTokenBlocks = (): TokenBlock[] => {
  const blocks: TokenBlock[] = []

  for (const file of TOKEN_FILES) {
    const css = stripComments(readFileSync(file, 'utf8'))
    for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = (match[1] ?? '').trim().replace(/\s+/g, ' ')
      const body = match[2] ?? ''
      const tokens: Record<string, string> = {}

      for (const declaration of body.matchAll(CUSTOM_PROPERTY)) {
        const name = declaration[1]
        const value = declaration[2]
        if (name && value) tokens[name] = value.trim().replace(/\s+/g, ' ')
      }

      blocks.push({ selector, tokens })
    }
  }

  return blocks
}

/** Every `:root` declaration across the files, as written — `var()` references unresolved. */
export const readRawRootTokens = (): Readonly<Record<string, string>> =>
  Object.assign(
    {},
    ...readTokenBlocks()
      .filter((block) => block.selector === ':root')
      .map((block) => block.tokens),
  )

const REFERENCE = /var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)/g

/**
 * The `:root` defaults — what every tenant gets before its theme overrides anything — with each
 * `var(--x)` replaced by what `--x` resolves to, so a purpose name reads as its hex.
 */
export const readRootTokens = (): Readonly<Record<string, string>> => {
  const raw = readRawRootTokens()
  const resolve = (value: string, seen: ReadonlySet<string>): string =>
    value.replace(REFERENCE, (whole, name: string) => {
      const target = raw[name]
      if (target === undefined || seen.has(name)) return whole
      return resolve(target, new Set([...seen, name]))
    })
  return Object.fromEntries(
    Object.entries(raw).map(([name, value]) => [name, resolve(value, new Set([name]))]),
  )
}

/** `name → missing` for every `var(--missing)` in the token files that no `:root` declares. */
export const unresolvedTokenReferences = (): string[] => {
  const raw = readRawRootTokens()
  return readTokenBlocks().flatMap((block) =>
    Object.entries(block.tokens).flatMap(([name, value]) =>
      [...value.matchAll(REFERENCE)]
        .map((match) => match[1] ?? '')
        .filter((target) => raw[target] === undefined)
        .map((target) => `${name} → ${target}`),
    ),
  )
}

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    return /\.(css|tsx?)$/.test(entry.name) ? [path] : []
  })

/** Files outside `src/styles/tokens/` that name a raw palette token. */
export const paletteUsesOutsideTokens = (): string[] => {
  const tokensDir = fileURLToPath(TOKEN_DIR)
  return sourceFiles(SRC_DIR)
    .filter((file) => !file.startsWith(tokensDir))
    .filter((file) => /var\(\s*--palette-/.test(readFileSync(file, 'utf8')))
    .map((file) => relative(SRC_DIR, file))
}

/** Blocks scoped to a language, keyed for the per-locale typography assertions (`08` §7). */
export const readLocaleTokenBlocks = (): TokenBlock[] =>
  readTokenBlocks().filter((block) => block.selector.includes(':lang('))

/** Every locale named in a `:lang()` selector, deduplicated. */
export const localesWithTypographyOverrides = (): string[] => [
  ...new Set(
    readLocaleTokenBlocks().flatMap((block) =>
      [...block.selector.matchAll(/:lang\(([^)]+)\)/g)].map((match) => (match[1] ?? '').trim()),
    ),
  ),
]

/**
 * Custom properties Payload's admin stylesheets declare or read. The admin loads our tokens too,
 * so a token with one of these names silently restyles the admin (2026-12-10: `--gutter` moved
 * every admin page's margins).
 */
const PAYLOAD_STYLESHEETS = [
  '@payloadcms/ui/dist/styles.css',
  '@payloadcms/next/dist/prod/styles.css',
].map((path) => fileURLToPath(new URL(`../../node_modules/${path}`, import.meta.url)))

export const tokensSharedWithPayload = (): string[] => {
  const payload = new Set(
    PAYLOAD_STYLESHEETS.flatMap((file) => [
      ...readFileSync(file, 'utf8').matchAll(/--[\w-]+/g),
    ]).map((match) => match[0]),
  )
  const ours = new Set(readTokenBlocks().flatMap((block) => Object.keys(block.tokens)))
  return [...ours].filter((name) => payload.has(name)).sort()
}
