import { validations, type Config } from 'payload'

import { isContributor } from '@/access/predicates'
import type { AuthUser } from '@/access/types'

/**
 * Lets a contributor save a page or post holding something THEY cannot see (Jason, 2026-12-18).
 *
 * WHY. On a save, Payload looks up every picked record AS THE PERSON SAVING, and calls one they cannot
 * read invalid. The district may have put a calendar's card on a Counseling page, or placed Counseling
 * under a page not published yet: the contributor would be refused for something they did not touch.
 *
 * WHAT. For a contributor, the same check with the same filters ("this site only"), looked up as the
 * platform. It gives them nothing to read. What they may CHANGE is decided where it always is: the
 * district's components by `schoolLayoutGate`, a page's place by `contributorPageGate`, a post's board
 * by `contributorPostGate`. Everyone else's check is untouched.
 *
 * Runs after the tenant plugin, which adds the filters, and before `deferSectionValidation`.
 */
type Validate = (value: unknown, options: Record<string, unknown>) => unknown
type AnyField = {
  type?: string
  validate?: Validate
  fields?: AnyField[] | undefined
  blocks?: { fields?: AnyField[] | undefined }[]
  tabs?: { fields?: AnyField[] | undefined }[]
}

const defaults = validations as unknown as Record<string, Validate | undefined>

const walk = (fields: AnyField[] | undefined): AnyField[] | undefined =>
  fields?.map((field) => {
    const next: AnyField = { ...field }
    if (next.fields) next.fields = walk(next.fields)
    if (next.tabs) next.tabs = next.tabs.map((t) => ({ ...t, fields: walk(t.fields) }))
    if (next.blocks) next.blocks = next.blocks.map((b) => ({ ...b, fields: walk(b.fields) }))
    if (next.type !== 'relationship' && next.type !== 'upload') return next

    const fallback = defaults[next.type]
    const check: Validate =
      field.validate ?? ((value, options) => fallback!(value, { ...field, ...options }))
    next.validate = (value, options) => {
      const user = (options.req as { user?: AuthUser | null } | undefined)?.user
      return check(value, isContributor(user) ? { ...options, overrideAccess: true } : options)
    }
    return next
  })

const THEIRS = new Set(['pages', 'posts'])

export const contributorPicks = (config: Config): Config =>
  config.collections
    ? {
        ...config,
        collections: config.collections.map((collection) =>
          THEIRS.has(collection.slug)
            ? {
                ...collection,
                fields: walk(collection.fields as AnyField[]) as typeof collection.fields,
              }
            : collection,
        ),
      }
    : config
