import type { RichTextInline, RichTextLink, RichTextMark, RichTextText } from '@/content/types'

/**
 * A PARAGRAPH AS ONE STRING (Phase 7, `08` §4). The engine gets a paragraph's words whole, so it
 * can reorder and inflect them as the language needs; its bold, italic, large text and links travel
 * as numbered tags — "Bring your <t1>lunch</t1> and the <t2>form</t2>." — which come back around
 * the translated words and are rebuilt into the same structure (`decodeInline`).
 *
 * The tags are this pipeline's own. An engine client turns them into whatever its engine keeps
 * intact (Azure's HTML mode, a Claude prompt) and back.
 *
 * PURE.
 */

/** What tag `t<n>` stood for: formatting, or a link (everything but its words). */
export type InlineSlot =
  { kind: 'marks'; marks: RichTextMark[] } | { kind: 'link'; link: Omit<RichTextLink, 'children'> }

export type EncodedInline = { source: string; slots: InlineSlot[] }

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const unescape = (text: string) =>
  text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')

export const encodeInline = (inlines: readonly RichTextInline[]): EncodedInline => {
  const slots: InlineSlot[] = []
  const tag = (slot: InlineSlot, inner: string) => {
    slots.push(slot)
    const n = slots.length
    return `<t${n}>${inner}</t${n}>`
  }
  const encodeText = (node: RichTextText) =>
    node.marks.length === 0
      ? escape(node.text)
      : tag({ kind: 'marks', marks: [...node.marks] }, escape(node.text))

  const source = inlines
    .map((node) => {
      if (node.kind === 'text') return encodeText(node)
      const { children, ...rest } = node
      // The link's slot comes first, so its number is lower than its children's.
      slots.push({ kind: 'link', link: rest })
      const n = slots.length
      return `<t${n}>${children.map(encodeText).join('')}</t${n}>`
    })
    .join('')
  return { source, slots }
}

type Frame =
  | { n: number; kind: 'marks'; marks: RichTextMark[]; text: string }
  | { n: number; kind: 'link'; link: Omit<RichTextLink, 'children'>; children: RichTextText[] }

/**
 * A translated string back to inline nodes, or NULL when its tags do not match the source's —
 * one missing, invented, repeated, unclosed or crossed, or a link inside formatting. The caller
 * then keeps the English: a paragraph with a lost link is worse than one left untranslated.
 */
export const decodeInline = (
  translated: string,
  slots: readonly InlineSlot[],
): RichTextInline[] | null => {
  const out: RichTextInline[] = []
  const stack: Frame[] = []
  const used = new Set<number>()

  const addText = (raw: string) => {
    const text = unescape(raw)
    if (text === '') return
    const top = stack.at(-1)
    if (!top) out.push({ kind: 'text', text, marks: [] })
    else if (top.kind === 'marks') top.text += text
    else top.children.push({ kind: 'text', text, marks: [] })
  }

  const TAG = /<(\/?)t(\d+)>/g
  let last = 0
  for (const match of translated.matchAll(TAG)) {
    addText(translated.slice(last, match.index))
    last = match.index + match[0].length
    const closing = match[1] === '/'
    const n = Number(match[2])

    if (closing) {
      const top = stack.pop()
      if (!top || top.n !== n) return null
      if (top.kind === 'marks') {
        const node: RichTextText = { kind: 'text', text: top.text, marks: top.marks }
        const parent = stack.at(-1)
        if (top.text === '') continue
        if (parent?.kind === 'link') parent.children.push(node)
        else out.push(node)
      } else {
        out.push({ ...top.link, children: top.children })
      }
      continue
    }

    const slot = slots[n - 1]
    if (!slot || used.has(n)) return null
    used.add(n)
    const top = stack.at(-1)
    if (slot.kind === 'link') {
      if (top) return null
      stack.push({ n, kind: 'link', link: slot.link, children: [] })
    } else {
      // Formatting sits at the top level or directly inside a link — never inside formatting.
      if (top && top.kind !== 'link') return null
      stack.push({ n, kind: 'marks', marks: [...slot.marks], text: '' })
    }
  }
  addText(translated.slice(last))

  if (stack.length > 0 || used.size !== slots.length) return null
  return out
}
