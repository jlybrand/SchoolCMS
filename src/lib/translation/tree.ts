import type {
  MeetingRecord,
  EventOccurrence,
  ImageAsset,
  MenuLink,
  Navigation,
  Page,
  PageLink,
  Post,
  SearchResult,
  SiteAlert,
  RichText,
  RichTextBlock,
  RichTextInline,
  RichTextList,
  ResolvedPageBlock,
} from '@/content/types'
import type { NewsItem } from '@/lib/post-url'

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
 * Announcements as a list shows them (Phase 7 PR 2c): headline, summary, and a thumbnail's alt
 * text when it has one (it is empty beside a headline).
 */
export const mapNewsItems = (items: readonly NewsItem[], fn: TextFn): NewsItem[] =>
  items.map((item) => ({
    ...item,
    title: opt(item.title, fn),
    summary: opt(item.summary, fn),
    thumbnail: item.thumbnail === null ? null : mapImage(item.thumbnail, fn),
  }))

/** Events (Phase 7 PR 2c): title, place and notes. */
const mapEvents = (events: readonly EventOccurrence[], fn: TextFn): EventOccurrence[] =>
  events.map((event) => ({
    ...event,
    title: fn(event.title),
    location: opt(event.location, fn),
    notes: mapRichText(event.notes, fn),
  }))

/** An announcement (Phase 7 PR 2c): headline, summary, words, image alt — never its address. */
export const mapPost = (post: Post, fn: TextFn): Post => ({
  ...post,
  title: fn(post.title),
  excerpt: opt(post.excerpt, fn),
  body: mapRichText(post.body, fn),
  image: post.image === null ? null : mapImage(post.image, fn),
})

/**
 * What a search found (Phase 7 PR 2c): each title and an event's place. The snippet stays the
 * English that matched — search looks in the English (Jason, 2026-12-08), so the marked words are
 * English words; the results list marks it `lang="en"`.
 */
export const mapSearchResults = (results: readonly SearchResult[], fn: TextFn): SearchResult[] =>
  results.map((result) => ({
    ...result,
    title: fn(result.title),
    event:
      result.event === null ? null : { ...result.event, location: opt(result.event.location, fn) },
  }))

/** A page's sections: every visitor-facing word, the data blocks' items included (PR 2c). */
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
      case 'stateRequired':
        return {
          ...block,
          heading: opt(block.heading, fn),
          items: block.items.map((item) => ({ ...item, label: fn(item.label) })),
        }
      case 'table':
        // Every cell's words; where a cell links stays as it is.
        return {
          ...block,
          heading: opt(block.heading, fn),
          caption: opt(block.caption, fn),
          rows: block.rows.map((cells) =>
            cells.map((cell) => ({ ...cell, text: cell.text === '' ? '' : fn(cell.text) })),
          ),
        }
      case 'childPageNav':
      case 'staffList':
      case 'schoolLeaders':
        // Staff names and job titles are never translated (`08` §9).
        return { ...block, heading: opt(block.heading, fn) }
      case 'feed':
        return { ...block, heading: opt(block.heading, fn), items: mapNewsItems(block.items, fn) }
      case 'calendar':
        // Calendar names are names; dates and times are already the reader's (`Intl`).
        return { ...block, heading: opt(block.heading, fn), events: mapEvents(block.events, fn) }
      case 'documentList':
        return {
          ...block,
          heading: opt(block.heading, fn),
          // The files themselves are not translated (`08` §10); their type and size are labels.
          documents: block.documents.map((doc) => ({
            ...doc,
            title: fn(doc.title),
            description: opt(doc.description, fn),
          })),
        }
      case 'image':
        return { ...block, image: mapImage(block.image, fn), caption: opt(block.caption, fn) }
      case 'hero':
        return {
          ...block,
          images: block.images.map((image) => mapImage(image, fn)),
          heading: opt(block.heading, fn),
          subheading: opt(block.subheading, fn),
          linkLabel: opt(block.linkLabel, fn),
        }
      case 'principalMessage':
        // The leader's name and title are names (`08` §9); the photo is decoration.
        return {
          ...block,
          heading: opt(block.heading, fn),
          message: block.message.map((paragraph) => fn(paragraph)),
          linkLabel: opt(block.linkLabel, fn),
        }
      case 'boardCard':
        // The links' words are the platform's (`ui-strings.ts`); the date is already written in
        // the reader's language.
        return { ...block, heading: opt(block.heading, fn) }
      case 'schoolCard':
        // Its labels are the platform's words (`ui-strings.ts`); the hours are the site's.
        return {
          ...block,
          heading: opt(block.heading, fn),
          officeHours: block.officeHours.map((line) => fn(line)),
        }
      case 'numbersBand':
        // "$41 million" has words in it; "26,000" is the same in every language we serve.
        return {
          ...block,
          heading: opt(block.heading, fn),
          figures: block.figures.map((figure) => ({
            ...figure,
            value: /\p{L}/u.test(figure.value) ? fn(figure.value) : figure.value,
            label: fn(figure.label),
          })),
        }
      case 'meetingDates':
        // The dates are already in the reader's language; SIC and PTA are names.
        return {
          ...block,
          heading: opt(block.heading, fn),
          typeName: block.ofDistrict ? fn(block.typeName) : block.typeName,
        }
      case 'meetings': {
        const said = (meeting: MeetingRecord): MeetingRecord => ({
          ...meeting,
          agenda: mapRichText(meeting.agenda, fn),
          minutes: mapRichText(meeting.minutes, fn),
        })
        return {
          ...block,
          heading: opt(block.heading, fn),
          typeName: block.ofDistrict ? fn(block.typeName) : block.typeName,
          current: block.current.map(said),
          earlier: block.earlier.map(said),
        }
      }
      case 'quickTiles':
        // The words on each tile; addresses and icons are not words.
        return {
          ...block,
          heading: opt(block.heading, fn),
          tiles: block.tiles.map((tile) => ({ ...tile, label: fn(tile.label) })),
        }
      case 'columns':
        return {
          ...block,
          heading: opt(block.heading, fn),
          columns: block.columns.map((column) => ({
            ...column,
            heading: opt(column.heading, fn),
            blocks: mapPageBlocks(column.blocks, fn),
          })),
        }
    }
  })

/** A site's menus: each link's label (Phase 7 PR 2b). Addresses and the new-tab flag stay. */
export const mapNavigation = (nav: Navigation, fn: TextFn): Navigation => {
  const menu = <L extends { label: string }>(links: L[]) =>
    links.map((link) => ({ ...link, label: fn(link.label) }))
  return {
    primary: menu(nav.primary),
    utility: menu(nav.utility),
    footer: menu(nav.footer),
    join: menu(nav.join),
  }
}

/**
 * The alert banners (Phase 7 PR 5; Jason, 2026-12-09): each message and link label, translated as
 * any other words are — corrections included — rather than from a separate template library. A
 * missing label stays missing: the bar says "More information" in the page's language.
 */
export const mapAlerts = (alerts: readonly SiteAlert[], fn: TextFn): SiteAlert[] =>
  alerts.map((alert) => ({
    ...alert,
    text: fn(alert.text),
    link: alert.link ? { ...alert.link, label: opt(alert.link.label, fn) } : null,
  }))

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
