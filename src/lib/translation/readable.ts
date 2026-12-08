/**
 * A sentence as staff read it (Phase 7 PR 3, the "Translations" screen): never the pipeline's
 * `<tN>` tags (`./inline.ts`) — words inside formatting or a link come back as MARKED parts, and
 * escaped characters as they were typed. Display only: nothing is rebuilt from it.
 *
 * PURE.
 */
export type ReadablePart = { text: string; marked: boolean }

const unescape = (text: string) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

export const readableParts = (source: string): ReadablePart[] => {
  const parts: ReadablePart[] = []
  let depth = 0
  let last = 0
  const push = (raw: string, marked: boolean) => {
    const text = unescape(raw)
    if (text === '') return
    const prev = parts.at(-1)
    if (prev && prev.marked === marked) prev.text += text
    else parts.push({ text, marked })
  }
  for (const match of source.matchAll(/<(\/?)t\d+>/g)) {
    push(source.slice(last, match.index), depth > 0)
    depth += match[1] === '/' ? -1 : 1
    last = match.index + match[0].length
  }
  push(source.slice(last), depth > 0)
  return parts
}
