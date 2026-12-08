/**
 * WORDS KEPT IN ENGLISH (`08` §9, Phase 7 PR 2d; Jason, 2026-12-08): school and site names and
 * staff names automatically, and whatever the district adds ("Words to keep in English").
 *
 * Before a string goes to the engine each kept word becomes a numbered marker, `<k1/>`, which the
 * engine leaves where the sentence needs it; afterwards the words go back exactly as they were. An
 * engine client turns the markers into whatever its engine keeps intact. A translation that lost,
 * repeated or invented a marker is not trusted — the caller keeps the English.
 *
 * Matching is case-sensitive and whole-word ("AVID", not "avid" or "AVIDLY"), longest term first
 * ("Summerville High School" before "Summerville"). It runs on the text as the engine will see it,
 * so a term is matched in the escaped form a paragraph carries (`./inline.ts`: `&` is `&amp;`).
 *
 * PURE.
 */

export type GlossaryMatcher = { pattern: RegExp | null }

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** One pattern for the whole list, built once and used for every string. */
export const glossaryMatcher = (terms: readonly string[]): GlossaryMatcher => {
  const forms = new Set<string>()
  for (const term of terms) {
    const trimmed = term.trim()
    if (trimmed === '') continue
    forms.add(trimmed)
    forms.add(escapeHtml(trimmed))
  }
  if (forms.size === 0) return { pattern: null }
  const alternatives = [...forms].sort((a, b) => b.length - a.length).map(escapeRegex)
  return {
    pattern: new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, 'gu'),
  }
}

/** `text` with each kept word as `<kN/>`, and the words in marker order. */
export const protectTerms = (
  text: string,
  { pattern }: GlossaryMatcher,
): { text: string; kept: string[] } => {
  if (pattern === null) return { text, kept: [] }
  const kept: string[] = []
  const protectedText = text.replace(pattern, (term) => {
    kept.push(term)
    return `<k${kept.length}/>`
  })
  return { text: protectedText, kept }
}

/** The translation with the kept words back, or null if its markers do not match. */
export const restoreTerms = (translated: string, kept: readonly string[]): string | null => {
  const seen = new Set<number>()
  let ok = true
  const restored = translated.replace(/<k(\d+)\/>/g, (marker, n: string) => {
    const index = Number(n)
    if (index < 1 || index > kept.length || seen.has(index)) {
      ok = false
      return marker
    }
    seen.add(index)
    return kept[index - 1]!
  })
  return ok && seen.size === kept.length ? restored : null
}
