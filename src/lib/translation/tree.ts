import type {
  ImageAsset,
  MenuLink,
  Navigation,
  Page,
  PageLink,
  RichText,
  RichTextBlock,
  RichTextInline,
  RichTextList,
  ResolvedPageBlock,
} from '@/content/types'

import { decodeInline, encodeInline } from './inline'

/**
 * WALKING CONTENT FOR TRANSLATION (Phase 7 PR 2, `08` §4: "extract translatable strings at render").
 *
 * Each `map…` function applies `fn` to every word a visitor reads and rebuilds the content with
 * what it returns — never to an address, id, file name or setting. ONE walk serves both passes:
 * `translateTree` first walks with a function that records each string and returns it unchanged,
 * translates them all at once, then walks again with the translations. So what is collected and
 * what is replaced can never disagree.
 *
 * Rich text goes paragraph by paragraph, whole, with its formatting and links as tags
 * (`./inline.ts`); a translation whose tags do not match leaves that paragraph in English.
 *
 * PURE.
 */
export type TextFn = (source: string) => string

const opt = (value: string | null, fn: TextFn) => (value === null ? null : fn(value))

const mapImage = (image: ImageAsset, fn: TextFn): ImageAsset => ({ ...image, alt: fn(image.alt) })

/** A run of inline nodes: whole, with tags. Unchanged when the answer is the source. */
const mapInlines = (children: RichTextInline[], fn: TextFn): RichTextInline[] => {
  const { source, slots } = encodeInline(children)
  const answer = source === '' ? source : fn(source)
  const decoded = answer === source ? children : (decodeInline(answer, slots) ?? children)
  // A link's own screen-reader words are a string of their own.
  return decoded.map((node) =>
    node.kind === 'link' && node.ariaLabel !== undefined
      ? { ...node, ariaLabel: fn(node.ariaLabel) }
      : node,
  )
}

const mapList = (list: RichTextList, fn: TextFn): RichTextList => ({
  ...list,
  items: list.items.map((item) => ({
    children: mapInlines(item.children, fn),
    list: item.list === null ? null : mapList(item.list, fn),
  })),
})

const mapRichTextBlock = (block: RichTextBlock, fn: TextFn): RichTextBlock => {
  switch (block.kind) {
    case 'paragraph':
    case 'heading':
    case 'quote':
      return { ...block, children: mapInlines(block.children, fn) }
    case 'list':
      return mapList(block, fn)
    case 'image':
      return block.image === null ? block : { ...block, image: mapImage(block.image, fn) }
    case 'rule':
      return block
  }
}

export const mapRichText = (doc: RichText, fn: TextFn): RichText =>
  doc.map((block) => mapRichTextBlock(block, fn))

/**
 * A page's sections. The data blocks' headings are here; their items — announcements, events,
 * documents — come with the posts and events (PR 2b). Staff names are never translated.
 */
export const mapPageBlocks = (blocks: ResolvedPageBlock[], fn: TextFn): ResolvedPageBlock[] =>
  blocks.map((block): ResolvedPageBlock => {
    switch (block.kind) {
      case 'richText':
        return { ...block, content: mapRichText(block.content, fn) }
      case 'callToAction':
        return {
          ...block,
          heading: opt(block.heading, fn),
          text: opt(block.text, fn),
          linkLabel: fn(block.linkLabel),
        }
      case 'accordion':
        return {
          ...block,
          heading: opt(block.heading, fn),
          items: block.items.map((item) => ({
            heading: fn(item.heading),
            content: mapRichText(item.content, fn),
          })),
        }
      case 'cardGrid':
        return {
          ...block,
          heading: opt(block.heading, fn),
          cards: block.cards.map((card) => ({
            ...card,
            title: fn(card.title),
            text: opt(card.text, fn),
          })),
        }
      case 'embed':
        // The frame's accessible name (WCAG 4.1.2); the frame's own content is the provider's.
        return { ...block, title: fn(block.title) }
      case 'divider':
        return block
      case 'childPageNav':
      case 'feed':
      case 'calendar':
      case 'staffList':
      case 'documentList':
        return { ...block, heading: opt(block.heading, fn) }
      case 'image':
        return { ...block, image: mapImage(block.image, fn), caption: opt(block.caption, fn) }
      case 'hero':
        return {
          ...block,
          image: mapImage(block.image, fn),
          heading: opt(block.heading, fn),
          subheading: opt(block.subheading, fn),
          linkLabel: opt(block.linkLabel, fn),
        }
      case 'columns':
        return {
          ...block,
          heading: opt(block.heading, fn),
          columns: block.columns.map((column) => ({
            heading: opt(column.heading, fn),
            blocks: mapPageBlocks(column.blocks, fn),
          })),
        }
    }
  })

/** A site's menus: each link's label (Phase 7 PR 2b). Addresses and the new-tab flag stay. */
export const mapNavigation = (nav: Navigation, fn: TextFn): Navigation => {
  const menu = (links: MenuLink[]) => links.map((link) => ({ ...link, label: fn(link.label) }))
  return { primary: menu(nav.primary), utility: menu(nav.utility), footer: menu(nav.footer) }
}

/** Pages as a section menu lists them: each title (Phase 7 PR 2b). */
export const mapPageLinks = (links: readonly PageLink[], fn: TextFn): PageLink[] =>
  links.map((link) => ({ ...link, title: fn(link.title) }))

/**
 * What a page's `<head>` describes (`src/lib/seo.ts`): its title, its SEO title and description,
 * and its Text sections — which the description falls back to. The same strings as the page body,
 * so they are stored once.
 */
export const mapPageHead = (page: Page, fn: TextFn): Page => ({
  ...page,
  title: fn(page.title),
  seo: { title: opt(page.seo.title, fn), description: opt(page.seo.description, fn) },
  layout: page.layout.map((block) =>
    block.kind === 'richText' ? { ...block, content: mapRichText(block.content, fn) } : block,
  ),
})

/**
 * Collects `tree`'s strings with `map`, translates them in ONE call, and rebuilds it. `translate`
 * answers each string it was given (`translateAll`'s `translations`); one it does not answer stays.
 */
export const translateTree = async <T>(
  tree: T,
  map: (tree: T, fn: TextFn) => T,
  translate: (texts: string[]) => Promise<ReadonlyMap<string, string>>,
): Promise<T> => {
  const texts: string[] = []
  map(tree, (source) => {
    texts.push(source)
    return source
  })
  if (texts.length === 0) return tree
  const translations = await translate(texts)
  return map(tree, (source) => translations.get(source) ?? source)
}
