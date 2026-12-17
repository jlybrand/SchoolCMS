import type { PageBlock, RichText, RichTextBlock, RichTextInline, RichTextList } from './types'

/**
 * Reused content's links, made district addresses (Jason, 2026-10-29).
 *
 * A reused page is a district page shown at a school's address. Its links were written for the
 * district site — `/enroll` there is the district's Enroll page, and a link to a page resolves to
 * a district path — so on the school's host every PATH would lead to the school's page of that
 * name, or to nothing. Each one is given the district origin; a full address, `mailto:` and
 * `tel:` are already right and are left alone.
 *
 * PURE, over DD2 domain types, and it builds new values — the page it was handed is unchanged.
 */

const rehomeHref = (href: string, origin: string): string =>
  href.startsWith('/') && !href.startsWith('//') ? `${origin}${href}` : href

type Rewrite = (href: string) => string

const inline = (node: RichTextInline, rewrite: Rewrite): RichTextInline =>
  node.kind === 'link' ? { ...node, href: rewrite(node.href) } : node

const list = (node: RichTextList, rewrite: Rewrite): RichTextList => ({
  ...node,
  items: node.items.map((item) => ({
    children: item.children.map((child) => inline(child, rewrite)),
    list: item.list ? list(item.list, rewrite) : null,
  })),
})

const block = (node: RichTextBlock, rewrite: Rewrite): RichTextBlock => {
  if (node.kind === 'list') return list(node, rewrite)
  // A line and an image hold no links.
  if (node.kind === 'rule' || node.kind === 'image') return node
  return { ...node, children: node.children.map((child) => inline(child, rewrite)) }
}

/** Every link in the words, through `rewrite`. */
export const mapRichTextLinks = (words: RichText, rewrite: Rewrite): RichText =>
  words.map((node) => block(node, rewrite))

/** The links in the blocks — buttons, cards, tiles, the words in text and accordion blocks — and in
 * the blocks inside Columns. */
export const mapBlockLinks = (blocks: readonly PageBlock[], rewrite: Rewrite): PageBlock[] =>
  blocks.map((b): PageBlock => {
    switch (b.kind) {
      case 'richText':
        return { ...b, content: mapRichTextLinks(b.content, rewrite) }
      case 'callToAction':
        return { ...b, href: rewrite(b.href) }
      case 'accordion':
        return {
          ...b,
          items: b.items.map((item) => ({
            ...item,
            content: mapRichTextLinks(item.content, rewrite),
          })),
        }
      case 'cardGrid':
        return {
          ...b,
          cards: b.cards.map((card) => ({
            ...card,
            href: card.href === null ? null : rewrite(card.href),
          })),
        }
      case 'boardCard':
        return { ...b, links: b.links.map((link) => ({ ...link, href: rewrite(link.href) })) }
      case 'hero':
        return { ...b, href: b.href === null ? null : rewrite(b.href) }
      case 'table':
        return {
          ...b,
          rows: b.rows.map((cells) =>
            cells.map((cell) => ({
              ...cell,
              href: cell.href === null ? null : rewrite(cell.href),
            })),
          ),
        }
      case 'quickTiles':
        return { ...b, tiles: b.tiles.map((tile) => ({ ...tile, href: rewrite(tile.href) })) }
      case 'columns':
        return {
          ...b,
          columns: b.columns.map((column) => ({
            ...column,
            blocks: mapBlockLinks(column.blocks, rewrite),
          })),
        }
      /**
       * The rest carry no path of the district's: a child-page menu lists the SCHOOL page's own
       * children, a video's address is the provider's, and a feed links each announcement home.
       * The Leader's message and a calendar's "Full calendar" do hold a link, left as it is: schools
       * do not reuse a page with either (Jason, 2026-12-15).
       */
      default:
        return b
    }
  })

export const rehomeRichText = (words: RichText, origin: string): RichText =>
  mapRichTextLinks(words, (href) => rehomeHref(href, origin))

export const rehomeBlocks = (blocks: readonly PageBlock[], origin: string): PageBlock[] =>
  mapBlockLinks(blocks, (href) => rehomeHref(href, origin))
