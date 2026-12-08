'use client'

import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isElementNode,
  $isTextNode,
  COMMAND_PRIORITY_HIGH,
  ElementNode,
  KEY_ENTER_COMMAND,
  type EditorConfig,
  type LexicalNode,
  type NodeKey,
  type SerializedElementNode,
  type Spread,
} from '@payloadcms/richtext-lexical/lexical'
import { LexicalComposer } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposer'
import { useLexicalComposerContext } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposerContext'
import { ContentEditable } from '@payloadcms/richtext-lexical/lexical/react/LexicalContentEditable'
import { LexicalErrorBoundary } from '@payloadcms/richtext-lexical/lexical/react/LexicalErrorBoundary'
import { HistoryPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalHistoryPlugin'
import { OnChangePlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalOnChangePlugin'
import { RichTextPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalRichTextPlugin'
import { useEffect } from 'react'

import { parseTagged, serializeTagged, type TaggedNode } from '@/lib/translation/tagged'

import styles from './Translations.module.css'

/**
 * THE CORRECTION EDITOR (Phase 7 PR 3; Jason, 2026-12-09: "the usual text editor") — Lexical, the
 * engine under Payload's own editor, for ONE sentence. Its formatted and linked parts are inline
 * `PartNode`s, shown as a link would be, which a person types around and inside; what it reports is
 * the sentence in the pipeline's tagged form (`../../lib/translation/tagged.ts`). Whether every
 * part survived is decided by the caller (`tagsMatch`), here and again on the server.
 *
 * Not Payload's rich-text field: that needs a document form and server-built field state, and a
 * correction is one sentence, not a document.
 */

type SerializedPartNode = Spread<{ n: number }, SerializedElementNode>

/** A formatted or linked part of the sentence: tag `n`. */
export class PartNode extends ElementNode {
  __n: number

  static override getType(): string {
    return 'dd2-part'
  }

  static override clone(node: PartNode): PartNode {
    return new PartNode(node.__n, node.__key)
  }

  constructor(n: number, key?: NodeKey) {
    super(key)
    this.__n = n
  }

  override createDOM(_config: EditorConfig): HTMLElement {
    const span = document.createElement('span')
    span.className = styles.part ?? ''
    span.dataset.part = String(this.__n)
    return span
  }

  override updateDOM(): boolean {
    return false
  }

  static override importJSON(json: SerializedPartNode): PartNode {
    return new PartNode(json.n)
  }

  override exportJSON(): SerializedPartNode {
    return { ...super.exportJSON(), type: 'dd2-part', n: this.__n, version: 1 }
  }

  override isInline(): true {
    return true
  }

  override canBeEmpty(): false {
    return false
  }

  override canInsertTextBefore(): true {
    return true
  }

  override canInsertTextAfter(): true {
    return true
  }
}

const $toNodes = (nodes: readonly TaggedNode[]): LexicalNode[] =>
  nodes.map((node) => {
    if (node.kind === 'text') return $createTextNode(node.text)
    const part = new PartNode(node.n)
    part.append(...$toNodes(node.children))
    return part
  })

const $fromNodes = (nodes: readonly LexicalNode[]): TaggedNode[] => {
  const out: TaggedNode[] = []
  for (const node of nodes) {
    if (node instanceof PartNode) {
      out.push({ kind: 'part', n: node.__n, children: $fromNodes(node.getChildren()) })
    } else if ($isTextNode(node)) {
      out.push({ kind: 'text', text: node.getTextContent() })
    } else if ($isElementNode(node)) {
      out.push(...$fromNodes(node.getChildren()))
    }
  }
  return out
}

/** One sentence: Enter does not start a new paragraph. */
const OneSentence = () => {
  const [editor] = useLexicalComposerContext()
  useEffect(
    () =>
      editor.registerCommand(
        KEY_ENTER_COMMAND,
        (event) => {
          event?.preventDefault()
          return true
        },
        COMMAND_PRIORITY_HIGH,
      ),
    [editor],
  )
  return null
}

export const CorrectionEditor = ({
  initial,
  label,
  lang,
  onChange,
}: {
  /** The sentence to start from, tagged. */
  readonly initial: string
  /** The field's accessible name, e.g. "Correction in Español". */
  readonly label: string
  readonly lang: string
  readonly onChange: (tagged: string) => void
}) => (
  <LexicalComposer
    initialConfig={{
      namespace: 'dd2-correction',
      nodes: [PartNode],
      onError: (error) => {
        throw error
      },
      editorState: () => {
        const paragraph = $createParagraphNode()
        paragraph.append(...$toNodes(parseTagged(initial)))
        $getRoot().append(paragraph)
      },
    }}
  >
    <RichTextPlugin
      contentEditable={<ContentEditable aria-label={label} className={styles.editor} lang={lang} />}
      ErrorBoundary={LexicalErrorBoundary}
    />
    <HistoryPlugin />
    <OneSentence />
    <OnChangePlugin
      onChange={(state) =>
        state.read(() => onChange(serializeTagged($fromNodes($getRoot().getChildren()))))
      }
    />
  </LexicalComposer>
)
