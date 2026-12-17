import { relationshipIdOf } from '@/access/predicates'
import { toEmbedTarget } from '@/lib/embed-url'
import { toSafeHref } from '@/lib/href'
import { NO_PAGE_PATHS, pathOfPage, type PagePaths } from './page-tree'
import { toRichText } from './rich-text'
import { TILE_ICONS } from './types'
import { boxOf } from '@/lib/box-look'
import { COLUMN_LAYOUTS } from '@/lib/column-layouts'
import { readGrid } from '@/lib/table'
import { heightOf, widthOf } from '@/lib/section-look'
import type {
  SchoolLeadersBlock,
  EmailDisplay,
  AccordionBlock,
  AccordionItem,
  Card,
  CardGridBlock,
  CallToActionBlock,
  ChildPageNavBlock,
  DividerBlock,
  EmbedBlock,
  CalendarBlock,
  StaffListBlock,
  DocumentListBlock,
  ImageBlock,
  HeroBlock,
  QuickTile,
  QuickTilesBlock,
  PrincipalMessageBlock,
  BoardCardBlock,
  SchoolCardBlock,
  NumbersBandBlock,
  MeetingDatesBlock,
  MeetingsBlock,
  MeetingTypeRef,
  TileIcon,
  StaffListColumns,
  FeedBlock,
  FeedShow,
  PageBlock,
  RichTextPageBlock,
  TableBlock,
  StateRequiredBlock,
} from './types'

/**
 * Payload `layout` rows -> DD2 blocks (`02` §11, ADR-5, `03` §3).
 *
 * ============================================================================
 * THE MAPPING HAPPENS HERE, ONCE. Nothing downstream sees a `blockType`.
 * ============================================================================
 *
 * A pure function over JSON — no Payload import, no I/O — so the Phase 9 migration mappers
 * (`10` §5) can reuse it to turn extracted Finalsite sections into blocks without standing
 * up a CMS.
 *
 * IT MUST NEVER THROW, for a reason `rich-text.ts` shares and this file makes sharper: the
 * `layout` array's shape changes every time a block joins or leaves the register (`03` §3.1).
 * A deploy will eventually render content authored against a newer schema than it knows —
 * during a rollback, or mid-rollout across 28 tenants. An unrecognised block becomes nothing;
 * a build that dies on one takes every site with it.
 *
 * WHAT IT DROPS, AND WHY DROPPING BEATS RESCUING. A block that cannot meet its accessibility
 * contract is removed rather than rendered degraded. A call to action with no destination is
 * a button that goes nowhere; one with no label is announced as "link" and nothing else
 * (WCAG 2.4.4). Rendering either would put a visible, broken affordance on a published page,
 * where it reads as working software. The same instinct as `rich-text.ts` unwrapping an
 * anchor that has no `href`.
 *
 * EVERY DESTINATION AN EDITOR TYPED GOES THROUGH `toSafeHref`, the allowlist the menus use. The
 * admin validates the same rule, but a migration or a direct database write only has to get
 * past one of the two — so this file does not trust that the validator ran.
 */

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** A trimmed string, or null. Whitespace-only is nothing — an editor cleared the field. */
const str = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/**
 * Payload writes `id` on every array row. A row without one is still content, so the index
 * stands in rather than dropping the block — but the two cannot collide, hence the prefix.
 */
const idOf = (row: Row, index: number): string => str(row.id) ?? `block-${index}`

/**
 * Where a button or a card goes (Jason, 2026-10-29): a PAGE takes the path it has today, so a
 * rename or a move never breaks it, and any address stored beside it is ignored; an address
 * goes through `toSafeHref`; `none` (cards only) is no link. A row with no `linkType` predates
 * link types and is an address.
 */
const hrefOf = (row: Row, paths: PagePaths): string | null => {
  if (row.linkType === 'page') return pathOfPage(row.page, paths)
  if (row.linkType === 'none') return null
  return toSafeHref(row.href)
}

const toRichTextBlock = (row: Row, index: number, paths: PagePaths): RichTextPageBlock | null => {
  const content = toRichText(row.content, paths)

  /**
   * `RichText` renders null for an empty document, so an empty block would occupy a slot in
   * the layout and show nothing — invisible to the editor who left it there, and a hole in
   * the vertical rhythm `Stack` owns.
   */
  if (content.length === 0) return null

  return { kind: 'richText', id: idOf(row, index), content, ...boxOf(row) }
}

const toCallToAction = (row: Row, index: number, paths: PagePaths): CallToActionBlock | null => {
  // A page with no current path leaves the button going nowhere, so the block goes too.
  const href = hrefOf(row, paths)
  const linkLabel = str(row.linkLabel)

  // The link is the block. See the file header.
  if (href === null || linkLabel === null) return null

  return {
    kind: 'callToAction',
    id: idOf(row, index),
    heading: str(row.heading),
    text: str(row.text),
    href,
    linkLabel,
    newTab: row.newTab === true,
  }
}

/** Rows of a nested array field, or an empty list. Same tolerance as the outer array. */
const rowsOf = (value: unknown): Row[] =>
  Array.isArray(value) ? value.filter((row): row is Row => isRow(row)) : []

const toAccordion = (row: Row, index: number, paths: PagePaths): AccordionBlock | null => {
  const items = rowsOf(row.items)
    .map((item): AccordionItem | null => {
      const heading = str(item.heading)
      const content = toRichText(item.content, paths)

      /**
       * A disclosure with no question is an unlabelled control; one with no answer opens onto
       * nothing. Neither is worth rendering, and both are things an editor leaves behind
       * mid-edit rather than intends.
       */
      if (heading === null || content.length === 0) return null

      return { heading, content }
    })
    .filter((item): item is AccordionItem => item !== null)

  if (items.length === 0) return null

  return { kind: 'accordion', id: idOf(row, index), heading: str(row.heading), items }
}

const toCardGrid = (row: Row, index: number, paths: PagePaths): CardGridBlock | null => {
  const cards = rowsOf(row.cards)
    .map((card): Card | null => {
      // The title is the card's name — without one there is nothing to announce or link.
      const title = str(card.title)
      if (title === null) return null

      /**
       * An unsafe destination, or a page with no current path, costs the card its link, not the
       * card — the link is optional.
       */
      return { title, text: str(card.text), href: hrefOf(card, paths) }
    })
    .filter((card): card is Card => card !== null)

  if (cards.length === 0) return null

  return { kind: 'cardGrid', id: idOf(row, index), heading: str(row.heading), cards }
}

/**
 * A menu of the pages beneath this one.
 *
 * THE ONE BLOCK WHOSE EMPTINESS THIS FILE CANNOT JUDGE. Every other block is dropped here
 * when it has nothing to show, because everything it shows is in its own row. This one's
 * content is `Page.children`, resolved in `pages.ts` and threaded to the renderer as a prop —
 * so whether it is empty is not knowable here, and `ChildPageNav` drops it instead.
 *
 * Which is the whole point of the shape: this stays a pure function over JSON, and therefore
 * stays reusable by the Phase 9 migration mappers with no CMS running (`10` §5).
 */
const toChildPageNav = (row: Row, index: number): ChildPageNavBlock => ({
  kind: 'childPageNav',
  id: idOf(row, index),
  heading: str(row.heading),
})

/**
 * A third-party embed.
 *
 * TWO WAYS TO BE DROPPED, and both are conformance rather than tidiness:
 *
 *   - **Not on the allowlist.** `toEmbedTarget` returns null for any host DD2 has not
 *     allowlisted, for a malformed id, and for a non-http scheme. `07` §6 makes an embed DD2's
 *     accessibility obligation and requires a current VPAT from the vendor before it can be
 *     one, so an unknown host is a policy failure, not a typo to display.
 *   - **No title.** It is the frame's accessible name (WCAG 4.1.2). An untitled frame is
 *     announced as "frame" and nothing else — the same reasoning that drops an unnamed link.
 *
 * The block is also where the raw URL stops. Nothing downstream sees what the editor typed.
 */
const toEmbed = (row: Row, index: number): EmbedBlock | null => {
  const target = toEmbedTarget(str(row.url))
  const title = str(row.title)

  if (target === null || title === null) return null

  return {
    kind: 'embed',
    id: idOf(row, index),
    provider: target.provider,
    src: target.src,
    href: target.href,
    title,
  }
}

/**
 * The one block with no content to validate, and therefore the only one that can never be
 * dropped for being empty.
 */
const toDivider = (row: Row, index: number): DividerBlock => ({
  kind: 'divider',
  id: idOf(row, index),
})

const ids = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.map((v) => relationshipIdOf(v as never)).filter((v): v is string => v !== null)
    : []

/** How many a feed shows: 1-10, 5 unless set. A homepage feed is a glance, not an archive. */
const feedLimit = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(10, Math.max(1, Math.floor(value)))
    : 5

/**
 * What a feed shows of each post (Jason, 2026-12-03). A choice not stored — a feed saved before
 * the choices existed — is the form's default: the title, linked, and nothing else. The page
 * and the form agree.
 */
const feedShow = (value: unknown): FeedShow => {
  const row = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const on = (key: keyof FeedShow, fallback: boolean) =>
    typeof row[key] === 'boolean' ? (row[key] as boolean) : fallback
  const show: FeedShow = {
    title: on('title', true),
    date: on('date', false),
    time: on('time', false),
    summary: on('summary', false),
    thumbnail: on('thumbnail', false),
    link: on('link', true),
  }
  // Nothing shown would be a list of empty items: show the title.
  if (!show.title && !show.date && !show.time && !show.summary && !show.thumbnail) {
    show.title = true
  }
  // No title, nothing to click.
  if (!show.title) show.link = false
  return show
}

/**
 * A news feed's SETTINGS (Jason, 2026-10-28). The announcements are not here: they are loaded by
 * `resolvePageBlocks`, which keeps this mapper pure.
 *
 * No boards: dropped. It would read as "every board", which nobody chose — the admin requires at
 * least one, so this is a migration or a direct write.
 */
const toFeed = (row: Row, index: number): FeedBlock | null => {
  const boards = ids(row.boards)
  if (boards.length === 0) return null
  const layout = row.layout === 'lead' ? 'lead' : 'list'
  const show = feedShow(row.show)
  return {
    kind: 'feed',
    id: idOf(row, index),
    heading: str(row.heading),
    boards,
    tags: ids(row.tags),
    limit: feedLimit(row.limit),
    // A lead story is built around its pictures, so it always shows them (Jason, 2026-12-14).
    show: layout === 'lead' ? { ...show, thumbnail: true } : show,
    order: row.order === 'title' || row.order === 'list' ? row.order : 'date',
    layout,
  }
}

/** How many a calendar list shows: 1-50, 5 unless set. */
const calendarLimit = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(50, Math.max(1, Math.floor(value)))
    : 5

/**
 * A calendar's SETTINGS (Jason, 2026-11-11). The events are not here: they are loaded by
 * `resolvePageBlocks`, as a feed's announcements are. No calendars: dropped, for the feed's
 * reason — it would read as "every calendar", which nobody chose.
 */
const toCalendar = (row: Row, index: number, paths: PagePaths): CalendarBlock | null => {
  const calendars = ids(row.calendars)
  if (calendars.length === 0) return null
  return {
    kind: 'calendar',
    id: idOf(row, index),
    heading: str(row.heading),
    calendars,
    display: row.display === 'grid' || row.display === 'row' ? row.display : 'list',
    limit: calendarLimit(row.limit),
    // An optional "Full calendar" link (Bold Plus, 2026-12-14): a page on this site, or an address.
    fullCalendarHref: hrefOf(row, paths),
    // The row's width (Jason, 2026-12-15); a list and a grid have their own.
    ...(row.display === 'row' ? widthOf(row.width, 'contained') : {}),
  }
}

/**
 * A staff list's SETTINGS (Jason, 2026-11-13): the one group or sub-group it shows. The staff
 * are loaded by `resolvePageBlocks`, as a calendar's events are. No group: dropped — nobody
 * chose whose staff.
 */
const toStaffList = (row: Row, index: number): StaffListBlock | null => {
  const [group] = ids(row.group === undefined || row.group === null ? [] : [row.group])
  if (!group) return null
  return {
    kind: 'staffList',
    id: idOf(row, index),
    heading: str(row.heading),
    group,
    maxColumns: staffColumns(row.maxColumns),
    emailDisplay: emailDisplayOf(row.emailDisplay),
  }
}

/**
 * A document list's SETTINGS (Jason, 2026-11-16): the one library folder it shows. The documents
 * are loaded by `resolvePageBlocks`. No folder: dropped.
 */
/**
 * A school's administrators (Jason, 2026-12-11): only a heading — the people are the site's own
 * approved list, read by `resolvePageBlocks`.
 */
/** How an email shows (Jason, 2026-12-14); anything unknown is the full address. */
const emailDisplayOf = (value: unknown): EmailDisplay =>
  value === 'name' || value === 'icon' ? value : 'address'

const toSchoolLeaders = (row: Row, index: number): SchoolLeadersBlock => ({
  kind: 'schoolLeaders',
  id: idOf(row, index),
  heading: str(row.heading),
  emailDisplay: emailDisplayOf(row.emailDisplay),
})

const toDocumentList = (row: Row, index: number): DocumentListBlock | null => {
  const [folder] = ids(row.folder === undefined || row.folder === null ? [] : [row.folder])
  if (!folder) return null
  return { kind: 'documentList', id: idOf(row, index), heading: str(row.heading), folder }
}

/** The most people side by side (Jason, 2026-11-13): 1–4; anything else is the default, 3. */
const staffColumns = (value: unknown): StaffListColumns => {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return n === 1 || n === 2 || n === 3 || n === 4 ? n : 3
}

/** The one library file a block shows, by id — or null. */
const fileOf = (value: unknown): string | null =>
  ids(value === undefined || value === null ? [] : [value])[0] ?? null

/**
 * An image's SETTINGS (Jason, 2026-11-13): the library file, by id, and a caption. The image is
 * loaded by `resolvePageBlocks`. No image: dropped.
 */
const toImage = (row: Row, index: number): ImageBlock | null => {
  const image = fileOf(row.image)
  if (image === null) return null
  return { kind: 'image', id: idOf(row, index), image, caption: str(row.caption) }
}

/**
 * A hero's SETTINGS (Jason, 2026-11-13): its image, by id — required — and, optionally, a
 * heading, a subheading and a button. A button needs both its address and its words, or there is
 * none. No image: dropped.
 */
/** A hero's photos at most (Jason, 2026-12-14): the first and four more. */
const MAX_HERO_PHOTOS = 5

const toHero = (row: Row, index: number, paths: PagePaths): HeroBlock | null => {
  const image = fileOf(row.image)
  if (image === null) return null
  const more = rowsOf(row.morePhotos)
    .map((photo) => fileOf(photo.image))
    .filter((id): id is string => id !== null)
  const href = hrefOf(row, paths)
  const linkLabel = str(row.linkLabel)
  const button = href !== null && linkLabel !== null
  return {
    kind: 'hero',
    id: idOf(row, index),
    images: [image, ...more].slice(0, MAX_HERO_PHOTOS),
    heading: str(row.heading),
    subheading: str(row.subheading),
    href: button ? href : null,
    linkLabel: button ? linkLabel : null,
    newTab: button && row.newTab === true,
    ...widthOf(row.width, 'standard'),
    ...heightOf(row.height),
  }
}

/**
 * Quick tiles (Jason, 2026-12-14). A tile IS a link: one with no words, or nowhere to go (an
 * unsafe address, a page with no current path), is left out; none left, no section. An icon this
 * list does not know is the plain link icon.
 */
const tileIconOf = (value: unknown): TileIcon =>
  typeof value === 'string' && (TILE_ICONS as readonly string[]).includes(value)
    ? (value as TileIcon)
    : 'link'

const toQuickTiles = (row: Row, index: number, paths: PagePaths): QuickTilesBlock | null => {
  const tiles = rowsOf(row.tiles)
    .map((tile): QuickTile | null => {
      const label = str(tile.label)
      const href = hrefOf(tile, paths)
      if (label === null || href === null) return null
      return { label, href, icon: tileIconOf(tile.icon), newTab: tile.newTab === true }
    })
    .filter((tile): tile is QuickTile => tile !== null)
  if (tiles.length === 0) return null
  return {
    kind: 'quickTiles',
    id: idOf(row, index),
    heading: str(row.heading),
    tiles,
    ...widthOf(row.width, 'contained'),
  }
}

/**
 * The Principal's message (Jason, 2026-12-14). The message in paragraphs — a blank line between —
 * and none at all, no section. The button needs its address and its words, as a hero's.
 */
const toPrincipalMessage = (
  row: Row,
  index: number,
  paths: PagePaths,
): PrincipalMessageBlock | null => {
  const message = (typeof row.message === 'string' ? row.message : '')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
  if (message.length === 0) return null
  const href = hrefOf(row, paths)
  const linkLabel = str(row.linkLabel)
  const button = href !== null && linkLabel !== null
  return {
    kind: 'principalMessage',
    id: idOf(row, index),
    heading: str(row.heading),
    message,
    background: fileOf(row.background),
    href: button ? href : null,
    linkLabel: button ? linkLabel : null,
    newTab: button && row.newTab === true,
    ...widthOf(row.width, 'standard'),
  }
}

/** The Board card's links, in the order it shows them; each is a group of that name on the row. */
const BOARD_CARD_LINKS = ['agendas', 'boardMembers', 'watchMeetings'] as const

/** The Board of Trustees card (Jason, 2026-12-15): no calendar and no links, no section. */
const toBoardCard = (row: Row, index: number, paths: PagePaths): BoardCardBlock | null => {
  const links = BOARD_CARD_LINKS.flatMap((kind) => {
    const link = row[kind]
    const href = isRow(link) ? hrefOf(link, paths) : null
    return href === null ? [] : [{ kind, href }]
  })
  const calendar = fileOf(row.calendar)
  if (calendar === null && links.length === 0) return null
  return {
    kind: 'boardCard',
    id: idOf(row, index),
    heading: str(row.heading),
    calendar,
    links,
  }
}

/** The School card (Jason, 2026-12-15): its heading; its details are the site's settings. */
const toSchoolCardBlock = (row: Row, index: number): SchoolCardBlock => ({
  kind: 'schoolCard',
  id: idOf(row, index),
  heading: str(row.heading),
})

/** The numbers band (Jason, 2026-12-15): its heading and photo; the figures are the site's. */
const toNumbersBand = (row: Row, index: number): NumbersBandBlock => ({
  kind: 'numbersBand',
  id: idOf(row, index),
  heading: str(row.heading),
  background: fileOf(row.background),
  ...widthOf(row.width, 'full'),
  ...heightOf(row.height),
})

/** Which meetings (Jason, 2026-12-15); null when nobody has chosen, and the section is dropped. */
const meetingTypeOf = (row: Row): MeetingTypeRef | null => {
  const type = row.meetingType
  if (type === 'sic' || type === 'pta') return { type, districtType: null }
  const districtType = fileOf(row.districtType)
  return type === 'other' && districtType !== null ? { type, districtType } : null
}

const toMeetingDates = (row: Row, index: number): MeetingDatesBlock | null => {
  const type = meetingTypeOf(row)
  return type && { kind: 'meetingDates', id: idOf(row, index), heading: str(row.heading), ...type }
}

const toMeetings = (row: Row, index: number): MeetingsBlock | null => {
  const type = meetingTypeOf(row)
  return type && { kind: 'meetings', id: idOf(row, index), heading: str(row.heading), ...type }
}

/** At most this many columns are rendered; the schema allows no more. */
/** The first Columns section's most; a layout has its own count. */
const MAX_COLUMNS = 3

/**
 * Columns (Jason, 2026-11-04). Each column's blocks map exactly as a page's do — an unknown block
 * inside one becomes nothing. An empty column is KEPT, so the others stay where they were put;
 * columns with nothing in any of them are dropped, like any other empty block.
 */
const toColumns = (row: Row, index: number, paths: PagePaths): PageBlock | null => {
  const layout = COLUMN_LAYOUTS.find(({ slug }) => slug === row.blockType)
  const rows = Array.isArray(row.columns)
    ? row.columns.filter(isRow).slice(0, layout?.count ?? MAX_COLUMNS)
    : []
  const columns = rows.map((column) => ({
    heading: str(column.heading),
    ...boxOf(column, { inColumn: true }),
    // Not `toPageBlocks` on columns-in-columns: the schema offers none, and this keeps it so.
    blocks: toPageBlocks(column.content, paths).filter((block) => block.kind !== 'columns'),
  }))
  if (columns.every((column) => column.blocks.length === 0)) return null
  return {
    kind: 'columns',
    id: idOf(row, index),
    heading: str(row.heading),
    ...(layout?.narrow ? { narrow: layout.narrow } : {}),
    ...(layout?.wide ? { wide: true as const } : {}),
    ...(row.equalHeight === true ? { equalHeight: true as const } : {}),
    columns,
  }
}

/** The district's state-required information (Jason, 2026-12-17): the list is loaded at render. */
const toStateRequiredBlock = (row: Row, index: number): StateRequiredBlock => ({
  kind: 'stateRequired',
  id: idOf(row, index),
  heading: str(row.heading),
  show: row.show === 'figure' || row.show === 'list' ? row.show : 'both',
})

/** A table (Jason, 2026-12-17). An unsafe link costs the cell its link, not the cell; an empty table is dropped. */
const toTable = (row: Row, index: number): TableBlock | null => {
  const rows = readGrid(row.table).map((cells) =>
    cells.map((cell) => ({ text: cell.text.trim(), href: toSafeHref(cell.href) })),
  )
  if (!rows.some((cells) => cells.some((cell) => cell.text !== ''))) return null
  return {
    kind: 'table',
    id: idOf(row, index),
    heading: str(row.heading),
    caption: str(row.caption),
    headerRow: row.headerRow === true,
    headerColumn: row.headerColumn === true,
    style: row.style === 'striped' || row.style === 'lined' ? row.style : 'plain',
    rows,
    ...widthOf(row.width, 'standard'),
  }
}

/**
 * One entry per block in the register (`03` §3.1). A `blockType` absent from this table is
 * dropped — which is the forward-compatibility property, not an oversight.
 */
const MAPPERS: Record<string, (row: Row, index: number, paths: PagePaths) => PageBlock | null> = {
  richText: toRichTextBlock,
  callToAction: toCallToAction,
  accordion: toAccordion,
  cardGrid: toCardGrid,
  childPageNav: toChildPageNav,
  embed: toEmbed,
  divider: toDivider,
  table: toTable,
  stateRequired: toStateRequiredBlock,
  feed: toFeed,
  calendar: toCalendar,
  staffList: toStaffList,
  schoolLeaders: toSchoolLeaders,
  documentList: toDocumentList,
  image: toImage,
  hero: toHero,
  quickTiles: toQuickTiles,
  principalMessage: toPrincipalMessage,
  boardCard: toBoardCard,
  schoolCard: toSchoolCardBlock,
  numbersBand: toNumbersBand,
  meetingDates: toMeetingDates,
  meetings: toMeetings,
  columns: toColumns,
  ...Object.fromEntries(COLUMN_LAYOUTS.map(({ slug }) => [slug, toColumns])),
}

/**
 * Maps a page's `layout` array to DD2 blocks, preserving author order.
 *
 * Accepts `unknown` for the same reason `toRichText` does: the caller has a value from the
 * database whose shape is a promise nobody can enforce, and a stricter signature would push
 * the defensive checks out to every call site.
 *
 * `paths` is the site's page id -> current path (`page-tree.ts`), for buttons, cards and words
 * that link to a page. Still pure: the caller looks the paths up.
 */
export const toPageBlocks = (value: unknown, paths: PagePaths = NO_PAGE_PATHS): PageBlock[] => {
  if (!Array.isArray(value)) return []

  return value
    .map((row, index) => {
      if (!isRow(row)) return null
      const map = typeof row.blockType === 'string' ? MAPPERS[row.blockType] : undefined
      return map ? map(row, index, paths) : null
    })
    .filter((block): block is PageBlock => block !== null)
}
