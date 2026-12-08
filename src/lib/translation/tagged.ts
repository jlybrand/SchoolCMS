/**
 * A SENTENCE AS THE CORRECTION EDITOR HOLDS IT (Phase 7 PR 3; Jason, 2026-12-09: corrected in the
 * usual text editor). The pipeline carries a paragraph's formatting and links as numbered tags,
 * `<t1>…</t1>` (`./inline.ts`); the editor shows each as a formatted PART a person types around and
 * inside. `parseTagged` and `serializeTagged` convert without loss; `tagsMatch` decides whether a
 * correction kept every part of the English — the check the editor makes before saving and the
 * corrections collection makes again on the server.
 *
 * PURE.
 */

export type TaggedNode =
  { kind: 'text'; text: string } | { kind: 'part'; n: number; children: TaggedNode[] }

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const unescape = (text: string) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

/** Parts and text, nested as the tags were. An unbalanced string parses as far as it can. */
export const parseTagged = (tagged: string): TaggedNode[] => {
  const root: TaggedNode[] = []
  const stack: { n: number; children: TaggedNode[] }[] = []
  const into = () => stack.at(-1)?.children ?? root
  const addText = (raw: string) => {
    const text = unescape(raw)
    if (text === '') return
    const list = into()
    const prev = list.at(-1)
    if (prev?.kind === 'text') prev.text += text
    else list.push({ kind: 'text', text })
  }
  let last = 0
  for (const match of tagged.matchAll(/<(\/?)t(\d+)>/g)) {
    addText(tagged.slice(last, match.index))
    last = match.index + match[0].length
    const n = Number(match[2])
    if (match[1] === '/') {
      const open = stack.pop()
      if (open) {
        const list = into()
        list.push({ kind: 'part', n: open.n, children: open.children })
      }
    } else {
      stack.push({ n, children: [] })
    }
  }
  addText(tagged.slice(last))
  // Anything left open closes at the end — `tagsMatch` is what judges the result.
  while (stack.length > 0) {
    const open = stack.pop()!
    into().push({ kind: 'part', n: open.n, children: open.children })
  }
  return root
}

export const serializeTagged = (nodes: readonly TaggedNode[]): string =>
  nodes
    .map((node) =>
      node.kind === 'text'
        ? escape(node.text)
        : `<t${node.n}>${serializeTagged(node.children)}</t${node.n}>`,
    )
    .join('')

/** Each tag number -> the tag it sits inside (0 at the top), or null if the tags do not balance. */
const parents = (tagged: string): Map<number, number> | null => {
  const out = new Map<number, number>()
  const stack: number[] = []
  for (const match of tagged.matchAll(/<(\/?)t(\d+)>/g)) {
    const n = Number(match[2])
    if (match[1] === '/') {
      if (stack.pop() !== n) return null
    } else {
      if (out.has(n)) return null
      out.set(n, stack.at(-1) ?? 0)
      stack.push(n)
    }
  }
  return stack.length === 0 ? out : null
}

/** Whether `edited` keeps every part of `source` — the same parts, once each, nested as they were. */
export const tagsMatch = (source: string, edited: string): boolean => {
  const want = parents(source)
  const got = parents(edited)
  if (want === null || got === null || want.size !== got.size) return false
  for (const [n, parent] of want) if (got.get(n) !== parent) return false
  return true
}
