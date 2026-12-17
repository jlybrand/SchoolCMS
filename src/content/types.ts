/**
 * DD2 DOMAIN TYPES — hand-written, never generated from Payload (`02` §11, ADR-5).
 *
 * This is the vocabulary the entire rendering layer speaks. Components, templates, and the
 * translation pipeline consume these and nothing else. The mapping from Payload's generated
 * types happens exactly once, inside `src/content/*`.
 *
 * Swapping the CMS means rewriting ~8 files in this directory, not ~200 components. That
 * property only survives if these types stay hand-written — the moment they are generated
 * from Payload, the boundary is decorative.
 *
 * PHASE 0 SCOPE: only the types the tenancy spine needs. Each content module adds its own
 * types in its own phase (`05`). Do not add speculative shapes here.
 */

/** Locale tiers per `08` §2. `en` is the only authored language. */
import type { BoxLook } from '@/lib/box-look'
import type { EmbedProvider } from '@/lib/embed-url'
import type { NewsItem } from '@/lib/post-url'
import type { EventTiming } from '@/lib/recurrence'

export type Locale = string

export type TenantType = 'district' | 'school'

export type Tenant = {
  id: string
  slug: string
  name: string
  /** Drives routing. Resolved from the request Host at the edge (`02` §4.1). */
  hostname: string
  type: TenantType
}

/** Public vs. staff-gated content (`01` §4.3). Staff requires a valid Entra session. */
export type Visibility = 'public' | 'staff'

/**
 * Every content-access function takes this. Tenant is resolved from the hostname before
 * anything downstream runs; it is never a user-supplied parameter.
 */
export type ContentContext = {
  tenant: Tenant
  locale: Locale
}

/**
 * PAGES (`03` §2).
 *
 * Every page is composed (Jason, 2026-11-04): its words are Text sections among its other
 * components, and schools compose with the simple ones (`src/access/school-layout.ts`). There is
 * no page type and no body.
 */

/**
 * A page as another page refers to it: enough to render a link, and nothing else.
 *
 * The only structured internal link in the rendering layer — everything else an editor links
 * to is a string they typed. That makes this the single place locale-prefixed internal linking
 * lands in Phase 7 (`08` §5); today `path` is the unprefixed path, as `Page.path` is.
 */
export type PageLink = {
  id: string
  title: string
  /** Full path from the site root. Always one a resolver will actually serve — see below. */
  path: string
}

/**
 * One entry in a site menu (`03` §5).
 *
 * `href` is a string the district typed, not a page reference, for the reason
 * `CallToAction`'s is: a school menu points at the enrollment portal and the lunch-payment
 * site as often as at its own pages. It has ALREADY been through `toSafeHref` — a renderer
 * never sees a destination outside the four accepted shapes (`src/lib/href.ts`).
 *
 * NO `children`. The primary menu is flat and a section's own pages are reached from that
 * section, through `ChildPageNav`. A dropdown is a disclosure widget that needs client script
 * and a keyboard contract on every page of every site; adding one later is an additive field,
 * and taking one away is not.
 */
export type MenuLink = {
  id: string
  label: string
  href: string
  newTab: boolean
}

/**
 * The "Our schools" quick link (Jason, 2026-12-10; Bold Plus 3b-2): a BUTTON among the quick links
 * that opens a full-screen list of every school, grouped by level (`SchoolGroup`). It has no
 * address — what it opens is the platform's own list, not a page.
 */
export type SchoolsLink = {
  kind: 'schools'
  id: string
  label: string
}

/** A quick link: an ordinary link, or the button that opens the list of schools. */
export type QuickLink = MenuLink | SchoolsLink

export const isSchoolsLink = (link: QuickLink): link is SchoolsLink =>
  'kind' in link && link.kind === 'schools'

/** The levels a school serves (`tenants.gradesServed`); `other` is a school with none ticked. */
export type SchoolLevel = 'elementary' | 'middle' | 'high'

export type SchoolGroup = {
  level: SchoolLevel | 'other'
  /** A to Z. A school serving two levels is in both groups. */
  schools: { id: string; name: string; href: string }[]
}

/**
 * A tenant's menus. Every tenant has one — a tenant with no `navigation` row has three empty
 * menus rather than a null, so the header and footer have no missing-data branch.
 */
export type Navigation = {
  /** The main menu, in the header. */
  primary: MenuLink[]
  /** Short task links above it — staff email, the parent portal, "Our schools". */
  utility: QuickLink[]
  /** The footer's Resources — the DISTRICT's list on every site (Jason, 2026-12-11). */
  footer: MenuLink[]
  /** The footer's "Join us" — registration, careers; the district's list on every site. */
  join: MenuLink[]
}

/**
 * A tenant's theme, as the custom properties it overrides (`02` §4.4).
 *
 * ALREADY VALIDATED. Every value is a `#rrggbb` that passed the contrast pairs against the
 * platform palette (`src/lib/theme.ts`); a palette that fails is absent entirely, so the
 * layout can put this on `<html>` without looking inside it. Empty means the default palette.
 * The keys come from a closed map in that file — never from the stored row.
 */
export type Theme = {
  tokens: Readonly<Record<string, string>>
}

/** The platforms a social link may point at — a closed list, so each has a known name. */
export type SocialPlatform =
  'facebook' | 'instagram' | 'x' | 'youtube' | 'linkedin' | 'parentsquare'

export type SocialLink = {
  id: string
  platform: SocialPlatform
  /** The platform's name, which is the link's text until an icon set exists. */
  label: string
  href: string
}

/** Words as typed, beside the link built from them (`src/lib/contact.ts`). */
export type ContactLink = {
  text: string
  href: string
}

export type ContactBlock = {
  /** One entry per line ("1 Elm St", "Summerville, SC 29483"); empty when there is no address. */
  address: string[]
  phone: ContactLink | null
  /** As typed — text, not a link: nothing dials a fax from a web page (Jason, 2026-11-18). */
  fax: string | null
  email: ContactLink | null
}

/**
 * A tenant's settings (`03` §5). Every tenant has one — a tenant with no `settings` row gets
 * the defaults rather than a null, as `Navigation` does.
 */
export type SiteSettings = {
  /** Replaces the tenant's name wherever the site names itself. Null means use the name. */
  siteTitle: string | null
  contact: ContactBlock
  social: SocialLink[]
  /** The description of last resort, for a page with none of its own (`src/lib/seo.ts`). */
  defaultDescription: string | null
  /**
   * The languages the site is served in: `['en']` until languages are handled another way
   * (Jason, 2026-11-18 — no longer a per-site setting). Kept as a list, so every reader of it is
   * ready for more.
   */
  enabledLocales: Locale[]
  /** The site's logos and thumbnails (Jason, 2026-11-18), library images; null when none. */
  logo: ImageAsset | null
  secondaryLogo: ImageAsset | null
  /** The site's share image — the picture beside a link to it (`openGraph.images`). */
  primaryThumbnail: ImageAsset | null
  secondaryThumbnail: ImageAsset | null
  /** The header's content (Jason, 2026-12-10). */
  header: HeaderContent
}

/**
 * What a site's header says beyond its name (Jason, 2026-12-10). The name stands on one line; a
 * site may add a smaller SECOND LINE under it — the district its full name, a school "A DDTwo
 * School" — which may link to the district's site.
 */
export type HeaderContent = {
  secondLine: string | null
  /** True only with a second line: an empty one links nowhere. */
  secondLineToDistrict: boolean
}

/** Where a linked page sends visitors: a path on a site, by that site's hostname. */
export type PageRedirect = { path: string; hostname: string }

export type PageSeo = {
  /** Replaces the page part of the document title. The site name is always appended. */
  title: string | null
  description: string | null
}

/**
 * A page as the rendering layer sees it.
 *
 * SCOPE: identity, hierarchy, visibility, and its sections (`03` §3).
 */
export type Page = {
  id: string
  /** Owning tenant. A page is never readable outside it unless syndicated (`03` §6.4). */
  tenantId: string
  title: string
  slug: string
  /** Full path from the site root, e.g. `/about/staff`. Assembled from the parent chain. */
  path: string
  visibility: Visibility
  /** Parent page id, or null at the top level. Drives hierarchy and navigation. */
  parentId: string | null
  /** Gates locale publication for high-stakes content (`08` §7.1). */
  requiresTranslationReview: boolean
  /**
   * What an editor wrote for search engines and link previews, or null where they wrote
   * nothing — which is the usual case, and not an error. The fallbacks (the page title, the
   * first paragraph) are applied by `src/lib/seo.ts` at render, not stored, so a page whose
   * title changes does not keep describing itself by the old one.
   */
  seo: PageSeo
  /** The reading column, or across the screen inside its margins (Jason, 2026-12-17). */
  width: 'contained' | 'full'
  /** `noindex` and out of the sitemap (Jason, 2026-10-29). Its links are still followed. */
  hideFromSearchEngines: boolean
  /**
   * Out of the site's own search (Jason, 2026-11-11) — Phase 6 builds that search and honours
   * this. Separate from `hideFromSearchEngines`: neither implies the other.
   */
  hideFromSiteSearch: boolean
  /**
   * A linked page's target (Jason, 2026-10-29): visiting this page sends the visitor there.
   * Null on an ordinary page. A page on this site or the district site — never anywhere else.
   * The route turns it into an address in the visitor's language (`redirectHref`).
   */
  redirect: PageRedirect | null
  /**
   * A reuse page's source (Jason, 2026-10-29): the district page whose title and content this
   * page shows at its own address. Null otherwise. The page's canonical address is the source's.
   */
  reusedFrom: PageRedirect | null
  /**
   * The page's sections, top to bottom (`03` §3) — its words among them, as Text sections.
   * Empty is legitimate: a new page has none yet.
   */
  layout: PageBlock[]
  /**
   * The pages directly beneath this one, in title order (`03` §3.3, decided 2026-08-28).
   *
   * ON THE PAGE, NOT ON THE BLOCK THAT RENDERS IT. `ChildPageNav` needs this, and
   * `src/blocks/` may not import the Payload SDK (CLAUDE.md rule 1) — so rather than teach a
   * block to fetch, the page carries its own position in the tree, the way it already carries
   * its `path` and `parentId`. Breadcrumbs and a section menu want the same data.
   *
   * ONLY CHILDREN WITH A REACHABLE URL. Drafts, staff-only pages, and the front page's
   * children (whose paths would start `/home/`, which the resolver refuses) are all absent. A
   * menu entry that 404s is worse than a missing one, and it would be cached (`02` §5).
   *
   * Note what this is NOT: a general mechanism for blocks that need data. `FeedBlock`,
   * `StaffList`, `DocumentList` and `Gallery` render an editor-CONFIGURED query — a different
   * problem, decided in Phase 5 when the first of them is real (`03` §3.3).
   */
  children: readonly PageLink[]
}

/**
 * BLOCKS (`03` §3).
 *
 * The register in `03` §3.1 is the source of truth for what exists and in which dependency
 * batch. This union grows one member per block, and ONLY as that block is built — a member
 * declared ahead of its renderer is a shape nothing produces and nothing consumes.
 *
 * WHAT IS NOT HERE, AND MUST NOT BE:
 *
 *   - **No heading level on any block.** Levels are derived from position and threaded as a
 *     prop (`src/components/Heading/levels.ts`). The conformance claim — an editor cannot
 *     produce a heading-order violation by reordering — is true only because there is no
 *     field to set (`03` §3.2, `07` §3).
 *   - **No nesting.** No block holds other blocks. Column layouts and tabs are open
 *     questions, not omissions (`03` §3.3); resolving them yes would mean threading
 *     `baseLevel` to arbitrary depth and owning RTL column order and mobile stack order.
 *   - **No styling fields.** No alignment, no color, no width. Per-tenant themes override
 *     tokens at render (`02` §4.4); an editor who can set a color can fail contrast, which
 *     token-level validation exists to make impossible (`07` §3).
 */

/** Every block carries the id of its Payload array row — the render key. */
type BlockBase = {
  id: string
}

/** Prose within a composed page. The same nodes a fixed-type page's `body` carries. */
export type RichTextPageBlock = BlockBase & {
  kind: 'richText'
  content: RichText
  /** A background or border around the words (Jason, 2026-12-17). */
  box?: BoxLook
}

/**
 * A heading, a line of text, and one link styled as a button.
 *
 * `heading` and `text` are nullable but `href` and `linkLabel` are not: the link is the
 * block, and one without a destination or an accessible name is dropped at the mapper rather
 * than rendered (WCAG 2.4.4 — see `src/content/blocks.ts`). Like a menu link's, `href` has
 * ALREADY been through `toSafeHref`.
 *
 * `text` is a plain string rather than rich text, deliberately. A second link inside a call
 * to action competes with the button for the same decision, and the block's whole job is to
 * present one.
 */
export type CallToActionBlock = BlockBase & {
  kind: 'callToAction'
  heading: string | null
  text: string | null
  href: string
  linkLabel: string
  /** The renderer announces this; an unannounced new tab is a WCAG 3.2.5 problem. */
  newTab: boolean
}

/**
 * A question and its answer. `content` is rich text because answers run to lists and links;
 * `heading` is plain text because it renders inside a `<summary>`, where a link would be a
 * second interactive target competing with the disclosure itself.
 */
export type AccordionItem = {
  heading: string
  content: RichText
}

/**
 * Stacked disclosures — the FAQ shape. Items own their heading level like every other block
 * (`03` §3.2); an author writes questions, never levels.
 */
export type AccordionBlock = BlockBase & {
  kind: 'accordion'
  heading: string | null
  items: AccordionItem[]
}

/**
 * One card. `href` is optional: a card can be a labelled fact rather than a link. When present
 * it has ALREADY been through `toSafeHref`; an unsafe one arrives as null.
 *
 * `text` is plain rather than rich for the reason `CallToAction` gives — a card that links
 * should have one destination, and a second link inside the blurb competes with the title.
 */
export type Card = {
  title: string
  text: string | null
  href: string | null
}

/**
 * A grid of short, parallel items — programs, departments, quick links.
 *
 * TEXT-ONLY IN BATCH 1. The image field arrives with `media` in Phase 6 (`03` §3.1); an
 * interim external-URL image would bypass alt-required-at-upload (rule 7).
 */
export type CardGridBlock = BlockBase & {
  kind: 'cardGrid'
  heading: string | null
  cards: Card[]
}

/**
 * A third-party embed — a video, form, document, deck or map (`03` §3.1, `07` §6).
 *
 * IT CARRIES NO URL AN EDITOR TYPED. `src` and `href` are both built by
 * `src/lib/embed-url.ts` from constants — the allowlist applies to what is rendered, not to
 * what was pasted (`02` §7). A row whose URL is not on the allowlist never becomes one of
 * these; the mapper drops it.
 *
 * `title` is required rather than nullable, unlike every other block's heading. It is the
 * frame's accessible name (WCAG 4.1.2): without it the embed is announced as "frame" and
 * nothing else, so an untitled one is dropped rather than rendered.
 */
export type EmbedBlock = BlockBase & {
  kind: 'embed'
  /** Whose it is — decides the frame's shape and the fallback link's wording. */
  provider: EmbedProvider
  /** The frame source, rebuilt from constants (on YouTube, the no-cookie host). */
  src: string
  /** The visible fallback link's destination — the vendor's own page for it (`07` §6). */
  href: string
  title: string
}

/**
 * A thematic break. Carries no content and therefore no field — which is why the mapper
 * cannot drop one for being empty, and why it is the only block that always survives.
 */
export type DividerBlock = BlockBase & {
  kind: 'divider'
}

/** The district's state-required information (Jason, 2026-12-17) — its SETTINGS: a heading only. */
export type StateRequiredBlock = BlockBase & {
  kind: 'stateRequired'
  heading: string | null
  /** Both, or one of them: the figure alone suits the board's page (Jason, 2026-12-17). */
  show: 'both' | 'figure' | 'list'
}

/** Ready to render: the list from the district's form. */
export type ResolvedStateRequiredBlock = StateRequiredBlock & {
  items: { label: string; href: string; kind: 'page' | 'file' | 'address' }[]
  orientationPercent: number | null
}

/** A table cell: its words, and where it links, if anywhere (a safe path or address). */
export type TableCellValue = { text: string; href: string | null }

/** A table (Jason, 2026-12-17): its first row and first column as headings when chosen; one of three looks. */
export type TableBlock = BlockBase & {
  kind: 'table'
  heading: string | null
  caption: string | null
  headerRow: boolean
  headerColumn: boolean
  style: 'plain' | 'striped' | 'lined'
  rows: TableCellValue[][]
  /** Wider than the text, contained or to the margins (Jason, 2026-12-17); absent, the text column's. */
  width?: SectionWidth
}

/**
 * A menu of the pages beneath this one (`03` §3.1).
 *
 * IT HAS NO LIST FIELD, AND MUST NOT GAIN ONE. The pages come from `Page.children` and are
 * threaded through `BlockList` as a prop; putting them here would mean the mapper in
 * `src/content/blocks.ts` needed page context and could no longer be a pure function over
 * JSON — which is what lets the Phase 9 migration mappers reuse it offline (`10` §5).
 *
 * It also has no ordering or depth field. The order is the resolver's (by title) and the depth
 * is one level, so there is no choice for an editor to get wrong and no way to author a menu
 * that disagrees with the site's actual structure.
 */
export type ChildPageNavBlock = BlockBase & {
  kind: 'childPageNav'
  heading: string | null
}

/**
 * A news feed AS STORED (Jason, 2026-10-28): which boards, narrowed by which tags, how many.
 * Settings only. The announcements are loaded by the resolve pass into `ResolvedFeedBlock` —
 * a block never fetches (CLAUDE.md rule 1, `03` §3.2).
 */
export type FeedBlock = BlockBase & {
  kind: 'feed'
  heading: string | null
  /** Board ids — at least one; a feed with none is dropped by the mapper. */
  boards: string[]
  /** Tag ids; any of them matches. Empty: no tag filter. */
  tags: string[]
  /** 1-10. */
  limit: number
  /** What each post shows (Jason, 2026-12-03). */
  show: FeedShow
  /** Newest first (featured posts on top), A–Z by title, or the boards' list order. */
  order: FeedOrder
  /** A plain list, or a lead story with two beside it (Bold Plus, Jason 2026-12-14). */
  layout: FeedLayout
}

/** How a news feed lays out its posts (Bold Plus, Jason 2026-12-14). */
export type FeedLayout = 'list' | 'lead'

/**
 * Which parts of each post a feed shows (Jason, 2026-12-03). Never all off — the mapper shows the
 * title then — and `link` is never on without the title: there would be nothing to click.
 */
export type FeedShow = {
  title: boolean
  date: boolean
  time: boolean
  summary: boolean
  thumbnail: boolean
  /** The title links to the post. */
  link: boolean
}

/**
 * How a feed orders its posts (Jason, 2026-12-03). `date`: featured posts first, then newest
 * first. `title`: A–Z. `list`: as the district arranged each board (`src/lib/list-order.ts`).
 * Featured posts lead only under `date` — a chosen order is the order.
 */
export type FeedOrder = 'date' | 'title' | 'list'

/** A news feed READY TO RENDER: what `resolvePageBlocks` turns a `FeedBlock` into. */
export type ResolvedFeedBlock = BlockBase & {
  kind: 'feed'
  heading: string | null
  items: NewsItem[]
  /** The site's full announcement list, for "More news". */
  moreHref: string
  layout: FeedLayout
}

/**
 * A calendar on a page (Jason, 2026-11-11) — Finalsite's calendar element. Settings only; the
 * events are loaded by the resolve pass into `ResolvedCalendarBlock`, as a feed's announcements
 * are. Its calendars may be any site's: the district chooses them, as a feed's boards.
 */
/** A list of the next events, a month grid, or a paged row of the next events (Bold Plus). */
export type CalendarDisplay = 'list' | 'grid' | 'row'

export type CalendarBlock = BlockBase & {
  kind: 'calendar'
  heading: string | null
  /** Calendar ids — at least one; a block with none is dropped by the mapper. */
  calendars: string[]
  display: CalendarDisplay
  /** A list's number of events, 1-50. The grid shows every event in its months. */
  limit: number
  /** Where "Full calendar" goes (Bold Plus, Jason 2026-12-14); null, no link. */
  fullCalendarHref: string | null
  /** An events row's only. */
  width?: SectionWidth
}

/** One day of a month grid: its date, and the keys of the events on it. */
export type CalendarDay = {
  date: string
  day: number
  isToday: boolean
  eventKeys: string[]
}

export type CalendarMonth = {
  /** `YYYY-MM`. */
  key: string
  /** E.g. "December 2026", in the reader's language. */
  label: string
  /** Weeks of seven days, Sunday first; a day outside the month is null. */
  weeks: (CalendarDay | null)[][]
  /** Every event touching the month, in order — what a narrow screen lists instead of the grid. */
  eventKeys: string[]
}

/** A calendar READY TO RENDER: what `resolvePageBlocks` turns a `CalendarBlock` into. */
export type ResolvedCalendarBlock = BlockBase & {
  kind: 'calendar'
  heading: string | null
  /**
   * One per calendar shown, in the block's order: its name and its `webcal:` feed on its own site
   * (Jason, 2026-11-11). Empty when none can be named.
   */
  /**
   * The calendars a visitor can filter by, in the block's order (Jason, 2026-11-18), each with its
   * own `webcal:` feed on its own site. The filter is offered only when there are two or more.
   */
  calendars: { id: string; name: string; href: string }[]
  /**
   * ONE Subscribe link per block (Jason, 2026-11-19), following the filter: one calendar on is its
   * own `href`; several are their one feed on THIS site — `webcal://host[:port]`, to which the
   * block adds `/calendars/<ids>.ics` (`subscribeTarget`).
   */
  feedOrigin: string
  /** Where "Full calendar" goes (Bold Plus, Jason 2026-12-14); null, no link. */
  fullCalendarHref: string | null
  width?: SectionWidth
} & (
    | {
        display: 'list'
        /**
         * Each calendar's next events, earliest first, at most the block's number EACH
         * (`firstPerCalendar`): the page shows the first `limit` of whichever calendars are on.
         */
        events: EventOccurrence[]
        limit: number
      }
    | {
        /**
         * A paged row of the next events (Bold Plus, Jason 2026-12-14): no filter, so simply the
         * next `limit` across every calendar, earliest first.
         */
        display: 'row'
        events: EventOccurrence[]
      }
    | {
        display: 'grid'
        weekdays: { short: string; long: string }[]
        /** From the current month on; the first is shown first. */
        months: CalendarMonth[]
        /** Every event in those months, once each — what the days' keys refer to. */
        events: EventOccurrence[]
      }
  )

/**
 * Two or three columns, each holding other blocks (Jason, 2026-11-04 — nesting allowed). Side by
 * side on a wide screen, stacked with their contents on a narrow one. One level deep: a column
 * holds any block but another set of columns.
 */
/**
 * A staff list (Jason, 2026-11-13): its SETTINGS — the one group or sub-group it shows. The staff
 * are loaded by the resolve pass into `ResolvedStaffListBlock`.
 */
export type StaffListBlock = BlockBase & {
  kind: 'staffList'
  heading: string | null
  group: string
  /** The most people side by side in a row (Jason, 2026-11-13): 1–4, fewer on narrow screens. */
  maxColumns: StaffListColumns
  emailDisplay: EmailDisplay
}

export type StaffListColumns = 1 | 2 | 3 | 4

/** A staff member as a page shows them: what CSI gives, and nothing the page does not need. */
export type StaffMember = {
  id: string
  name: string
  title: string | null
  email: string | null
}

/** A staff list READY TO RENDER: A–Z by last name. */
export type ResolvedStaffListBlock = BlockBase & {
  kind: 'staffList'
  heading: string | null
  maxColumns: StaffListColumns
  emailDisplay: EmailDisplay
  staff: StaffMember[]
}

/**
 * A school's administrators on a page (Jason, 2026-12-11) — its SETTINGS: only a heading. The
 * people are the site's own APPROVED list (`school-leaders`), loaded by the resolve pass.
 */
export type SchoolLeadersBlock = BlockBase & {
  kind: 'schoolLeaders'
  heading: string | null
  emailDisplay: EmailDisplay
}

/**
 * How a person's email shows in a staff list or school leaders (Jason, 2026-12-14): the person's
 * NAME links to it, an email ICON, or the full ADDRESS (the default).
 */
export type EmailDisplay = 'name' | 'icon' | 'address'

/** One administrator as a page shows them. Names and titles are not translated (`08` §9). */
export type SchoolLeader = {
  id: string
  name: string
  title: string | null
  /** Described by the person's name (Jason, 2026-12-11). */
  photo: ImageAsset | null
  email: ContactLink | null
  /** The principal's card is slightly larger (Jason, 2026-12-11). */
  featured: boolean
}

/** The administrators READY TO RENDER, in the list's order. */
export type ResolvedSchoolLeadersBlock = BlockBase & {
  kind: 'schoolLeaders'
  heading: string | null
  emailDisplay: EmailDisplay
  leaders: SchoolLeader[]
}

/**
 * A document list (Jason, 2026-11-16): its SETTINGS — one folder of this site's library. The
 * documents are loaded by the resolve pass into `ResolvedDocumentListBlock`.
 */
export type DocumentListBlock = BlockBase & {
  kind: 'documentList'
  heading: string | null
  folder: string
}

/** A library document as a list shows it (`toDocumentItem`). */
export type DocumentItem = {
  id: string
  title: string
  /** The file itself. */
  href: string
  /** "PDF", "Word", "Excel", "PowerPoint" — or "File". */
  fileType: string
  /** "240 KB", or null when not known. */
  fileSize: string | null
  description: string | null
  /** Not checked for accessibility (`not-attested`): listed, with a note (`07` §5). */
  unchecked: boolean
}

/** A document list READY TO RENDER: the folder's documents, A–Z by title. */
export type ResolvedDocumentListBlock = BlockBase & {
  kind: 'documentList'
  heading: string | null
  documents: DocumentItem[]
  /** Who to ask for an accessible copy — the site's name, in the note. */
  contactName: string
}

/**
 * A library image, ready for a page (Jason, 2026-11-13): the hero size as `src`, every size Payload
 * made in `srcSet`, and the library's alt text — empty for a decorative image. Never re-entered on
 * a page.
 */
export type ImageAsset = {
  src: string
  width: number | null
  height: number | null
  alt: string
  srcSet: string
}

/** An image block's SETTINGS: the library file it shows, by id; the resolve pass loads it. */
export type ImageBlock = BlockBase & {
  kind: 'image'
  image: string
  caption: string | null
}

export type ResolvedImageBlock = BlockBase & {
  kind: 'image'
  image: ImageAsset
  caption: string | null
}

/**
 * How wide a section is, when not as designed (Jason, 2026-12-15): `contained`, the page's wide
 * measure; `full`, to the screen's edges — a section of cards keeping the page's gutter, so no card
 * touches the edge. Absent: as designed. Meaning, never a class name or a size.
 */
export type SectionWidth = 'contained' | 'full'

/** How tall, when not medium (Jason, 2026-12-15) — always a minimum for words, so none are cut off. */
export type SectionHeight = 'small' | 'large'

/**
 * A hero (Jason, 2026-11-13): an image, and — optionally — a heading, a subheading and a button.
 * "Images will not always have a heading."
 */
export type HeroBlock = BlockBase & {
  kind: 'hero'
  /** The photos, clicked through in this order (Jason, 2026-12-14): the first, then up to 4 more. */
  images: string[]
  heading: string | null
  subheading: string | null
  href: string | null
  linkLabel: string | null
  newTab: boolean
  width?: SectionWidth
  height?: SectionHeight
}

export type ResolvedHeroBlock = Omit<HeroBlock, 'images'> & { images: ImageAsset[] }

/**
 * The icons a quick tile may wear (Jason, 2026-12-14) — a fixed list, so every tile is drawn from
 * the same set; `link` when none fits.
 */
export const TILE_ICONS = [
  'link',
  'lunch',
  'clock',
  'calendar',
  'enroll',
  'bus',
  'book',
  'forms',
  'health',
  'athletics',
  'arts',
  'phone',
  'email',
  'map',
  'people',
  'laptop',
  'payments',
  'info',
] as const

export type TileIcon = (typeof TILE_ICONS)[number]

export type QuickTile = {
  label: string
  href: string
  icon: TileIcon
  newTab: boolean
}

/**
 * Quick tiles (Jason, 2026-12-14; Bold Plus): icon tiles that link somewhere — Lunch menu, Bell
 * schedule, Enroll. On a home page they overlap the hero above them.
 */
/**
 * The Leader's message (Jason, 2026-12-14; Bold Plus) — its SETTINGS: a heading (null: the page's
 * language's "A message from our principal", or superintendent), the message in paragraphs, a
 * library photo behind it, and an optional button. The leader is the site's own, from its
 * administrators list, loaded by the resolve pass. Built as the Principal's message, renamed when it
 * took the superintendent (Jason, 2026-12-15); `principalMessage` stays as the stored name.
 */
export type PrincipalMessageBlock = BlockBase & {
  kind: 'principalMessage'
  heading: string | null
  message: string[]
  background: string | null
  href: string | null
  linkLabel: string | null
  newTab: boolean
  width?: SectionWidth
}

/** READY TO RENDER: the photo from the library, who leads the site from its administrators (or none). */
export type ResolvedPrincipalMessageBlock = Omit<PrincipalMessageBlock, 'background'> & {
  background: ImageAsset | null
  leader: SchoolLeader | null
  /** Whose message it is: the principal's on a school's site, the superintendent's on the district's. */
  leads: Tenant['type']
}

/**
 * The icons a figure may wear (Jason, 2026-12-15): a fixed list, some shared with the tiles', and
 * drawn by the same `SiteIcon`.
 */
export const FIGURE_ICONS = [
  'people',
  'student',
  'students',
  'backpack',
  'enroll',
  'preschool',
  'school',
  'teacher',
  'apple',
  'bus',
  'meals',
  'health',
  'book',
  'science',
  'laptop',
  'languages',
  'music',
  'arts',
  'athletics',
  'partners',
  'business',
  'store',
  'career',
  'trades',
  'medical',
  'network',
  'volunteers',
  'helping',
  'caring',
  'heart',
  'community',
  'scholarship',
  'money',
  'savings',
  'diploma',
  'college',
  'award',
  'medal',
  'star',
  'growth',
] as const

export type FigureIcon = (typeof FIGURE_ICONS)[number]

/** One of a site's figures, from its Site settings: "26,000" over "students". */
export type Figure = {
  id: string
  /** As typed: "26,000", "$41 million", "98%". */
  value: string
  label: string
  icon: FigureIcon | null
}

/**
 * The numbers band (Jason, 2026-12-15; Bold Plus) — its SETTINGS: a heading (null: the page's
 * language's "By the numbers") and a library photo behind it. The figures are the site's.
 */
export type NumbersBandBlock = BlockBase & {
  kind: 'numbersBand'
  heading: string | null
  background: string | null
  width?: SectionWidth
  height?: SectionHeight
}

/** READY TO RENDER: with the site's figures, and the photo from the library (or none). */
export type ResolvedNumbersBandBlock = Omit<NumbersBandBlock, 'background'> & {
  background: ImageAsset | null
  figures: Figure[]
}

/** Which of a site's meetings a section shows: a school's SIC or PTA, or one of the district's own. */
export type MeetingTypeRef = {
  type: 'sic' | 'pta' | 'other'
  /** The district's own type, when `other`. */
  districtType: string | null
}

/** The dates to come of one type of meeting (Jason, 2026-12-15) — its SETTINGS. */
export type MeetingDatesBlock = BlockBase &
  MeetingTypeRef & { kind: 'meetingDates'; heading: string | null }

/** One type of meeting, each with its agenda and minutes (Jason, 2026-12-15) — its SETTINGS. */
export type MeetingsBlock = BlockBase &
  MeetingTypeRef & { kind: 'meetings'; heading: string | null }

/** "SIC", "PTA", or the district's own name for it — which, unlike the first two, is translated. */
type NamedMeetingType = { typeName: string; ofDistrict: boolean }

export type MeetingDate = {
  id: string
  /** `YYYY-MM-DD`, for `<time datetime>`. */
  iso: string
  /** "Wednesday, January 6, 2027", in the reader's language. */
  label: string
}

/** A meeting with what the district has APPROVED of it; an empty text is not posted yet. */
export type MeetingRecord = MeetingDate & { agenda: RichText; minutes: RichText }

export type ResolvedMeetingDatesBlock = BlockBase &
  NamedMeetingType & { kind: 'meetingDates'; heading: string | null; dates: MeetingDate[] }

export type ResolvedMeetingsBlock = BlockBase &
  NamedMeetingType & {
    kind: 'meetings'
    heading: string | null
    /** This school year's, in calendar order. */
    current: MeetingRecord[]
    /** The older ones, behind a button. */
    earlier: MeetingRecord[]
  }

/** The Board card's links (Jason, 2026-12-15) — each one's words are the platform's. */
export type BoardCardLinkKind = 'agendas' | 'boardMembers' | 'watchMeetings'

/**
 * The Board of Trustees card (Jason, 2026-12-15; Bold Plus) — its SETTINGS: a heading (null: the
 * page's language's "Board of Trustees"), the calendar its next meeting comes from (Jason: the Board calendar), and its links.
 */
export type BoardCardBlock = BlockBase & {
  kind: 'boardCard'
  heading: string | null
  calendar: string | null
  links: { kind: BoardCardLinkKind; href: string }[]
}

/** READY TO RENDER: the calendar's next event, or null when there is none to come. */
export type ResolvedBoardCardBlock = Omit<BoardCardBlock, 'calendar'> & {
  /** `start` is for `<time datetime>`; `time` is null for several whole days. */
  nextMeeting: { start: string; date: string; time: string | null } | null
}

/** The School card's links (Jason, 2026-12-15) — each one's words are the platform's. */
export type SchoolCardLinkKind = 'contactUs' | 'reportAbsence' | 'enroll' | 'stateReportCard'

/** What a site's School card says, from its Site settings (`src/content/school-card.ts`). */
export type SchoolCard = {
  /** Line by line, as typed. */
  officeHours: string[]
  links: { kind: SchoolCardLinkKind; href: string }[]
}

/**
 * The School card (Jason, 2026-12-15; Bold Plus) — its SETTINGS: a heading only (null: the page's
 * language's "Main office"). What it shows is loaded by the resolve pass.
 */
export type SchoolCardBlock = BlockBase & {
  kind: 'schoolCard'
  heading: string | null
}

/** READY TO RENDER: with the site's own details. */
export type ResolvedSchoolCardBlock = SchoolCardBlock & SchoolCard

export type QuickTilesBlock = BlockBase & {
  kind: 'quickTiles'
  heading: string | null
  tiles: QuickTile[]
  width?: SectionWidth
}

export type ColumnsBlock = BlockBase & {
  kind: 'columns'
  heading: string | null
  /** Every column as tall as the tallest, side by side (Jason, 2026-12-17). */
  equalHeight?: true
  /** The narrow one of two: the first, or the last. */
  narrow?: 'start' | 'end'
  /** Wider than the text above and below it. */
  wide?: true
  columns: { heading: string | null; blocks: PageBlock[]; box?: BoxLook }[]
}

/** Columns READY TO RENDER: each column's data blocks resolved, as a page's are. */
export type ResolvedColumnsBlock = BlockBase & {
  kind: 'columns'
  heading: string | null
  /** Every column as tall as the tallest, side by side (Jason, 2026-12-17). */
  equalHeight?: true
  /** The narrow one of two: the first, or the last. */
  narrow?: 'start' | 'end'
  /** Wider than the text above and below it. */
  wide?: true
  columns: { heading: string | null; blocks: ResolvedPageBlock[]; box?: BoxLook }[]
}

export type PageBlock =
  | RichTextPageBlock
  | CallToActionBlock
  | AccordionBlock
  | CardGridBlock
  | ChildPageNavBlock
  | EmbedBlock
  | DividerBlock
  | TableBlock
  | FeedBlock
  | CalendarBlock
  | StaffListBlock
  | SchoolLeadersBlock
  | DocumentListBlock
  | ImageBlock
  | HeroBlock
  | QuickTilesBlock
  | PrincipalMessageBlock
  | BoardCardBlock
  | SchoolCardBlock
  | NumbersBandBlock
  | MeetingDatesBlock
  | MeetingsBlock
  | StateRequiredBlock
  | ColumnsBlock

/**
 * What `BlockList` renders: every block, with each DATA block resolved (Jason, 2026-10-28).
 *
 * A SEPARATE UNION ON PURPOSE. A stored `FeedBlock` is not a member, so a route that hands
 * `BlockList` a page's layout without `resolvePageBlocks` does not compile — the same guarantee
 * the exhaustive switch gives a block with no renderer. StaffList, DocumentList and Gallery join
 * the same way.
 */
export type ResolvedPageBlock =
  | Exclude<
      PageBlock,
      | FeedBlock
      | CalendarBlock
      | StaffListBlock
      | SchoolLeadersBlock
      | DocumentListBlock
      | ImageBlock
      | HeroBlock
      | PrincipalMessageBlock
      | BoardCardBlock
      | SchoolCardBlock
      | NumbersBandBlock
      | MeetingDatesBlock
      | MeetingsBlock
      | StateRequiredBlock
      | ColumnsBlock
    >
  | ResolvedFeedBlock
  | ResolvedCalendarBlock
  | ResolvedStaffListBlock
  | ResolvedSchoolLeadersBlock
  | ResolvedDocumentListBlock
  | ResolvedImageBlock
  | ResolvedHeroBlock
  | ResolvedPrincipalMessageBlock
  | ResolvedBoardCardBlock
  | ResolvedSchoolCardBlock
  | ResolvedNumbersBandBlock
  | ResolvedMeetingDatesBlock
  | ResolvedMeetingsBlock
  | ResolvedStateRequiredBlock
  | ResolvedColumnsBlock

/**
 * RICH TEXT (`07` §4.4).
 *
 * Hand-written domain nodes, deliberately NOT Lexical's editor state. The renderer consumes
 * these; `src/content/rich-text.ts` maps Lexical into them exactly once. That mapping is the
 * whole reason a CMS swap costs one file rather than every template (`02` §11, ADR-5).
 *
 * The vocabulary is the `07` §4.2 allowlist and nothing else. There is no node here for color,
 * underline or a table, because there is no way to author one — see `src/lib/editor.ts`. Adding a
 * node type to this file is a conformance decision: alignment, quotes, a line and library images
 * were added by Jason's 2026-11-19 decision (the editor's triage table records why).
 */
/**
 * `large` is the one text style (Jason, 2026-11-19): "Large text", for an introduction — a preset
 * from the design, not a free size, so no word can be made too small or too big to read.
 */
export type RichTextMark = 'strong' | 'em' | 'large'

export type RichTextText = {
  kind: 'text'
  text: string
  marks: RichTextMark[]
}

export type RichTextLink = {
  kind: 'link'
  href: string
  /** The renderer announces this; a new tab that opens unannounced is a WCAG 3.2.5 problem. */
  newTab: boolean
  /**
   * The link's own screen-reader words (Jason, 2026-11-19), present only when they add to the
   * visible words and contain them (WCAG 2.5.3, `linkLabelVerdict`).
   */
  ariaLabel?: string
  /**
   * A link to a FILE in the site's library (Jason, 2026-11-19). The words hold only its id, so
   * `href` is '' until the content layer fills it in (`fillRichTextLinks`), with `note` — the
   * file's type and size, "PDF, 240 KB" (WCAG 2.4.4). One left waiting renders as words.
   */
  file?: { id: string; note: string | null }
  children: RichTextText[]
}

export type RichTextInline = RichTextText | RichTextLink

export type RichTextListItem = {
  children: RichTextInline[]
  /** A nested list, or null. Preserved rather than flattened — agendas nest. */
  list: RichTextList | null
}

export type RichTextList = {
  kind: 'list'
  ordered: boolean
  items: RichTextListItem[]
}

/**
 * Alignment (Jason, 2026-11-19): center, or END — never left/right, so a translated page mirrors
 * (`08` §6), and never justify (WCAG 1.4.8). Absent is the default, the start.
 */
export type RichTextAlign = 'center' | 'end'

export type RichTextParagraph = {
  kind: 'paragraph'
  align?: RichTextAlign
  children: RichTextInline[]
}

/**
 * Levels 2 to 4 — Heading, Subheading and Minor heading (Jason, 2026-11-19). Level 1 is the page
 * title, owned by the template — a body `h1` would give the page two (`03` §3, `07` §3).
 */
export type RichTextHeading = {
  kind: 'heading'
  level: 2 | 3 | 4
  align?: RichTextAlign
  children: RichTextInline[]
}

/** A quotation (Jason, 2026-11-19) — `<blockquote>`. */
export type RichTextQuote = {
  kind: 'quote'
  children: RichTextInline[]
}

/** A horizontal line (Jason, 2026-11-19) — `<hr>`, a thematic break. */
export type RichTextRule = { kind: 'rule' }

/**
 * An image from the site's library (Jason, 2026-11-19), its alt text the library's (rule 7).
 * `image` is null until the content layer fills it in by `id` (`fillRichTextImages`) — read at
 * depth 0, a page's words name the file, not its address — and a renderer skips one still null.
 */
export type RichTextImage = {
  kind: 'image'
  id: string
  image: ImageAsset | null
  /** Small (a third of the text's width), medium (half) or full width (Jason, 2026-11-19). */
  size: 'small' | 'medium' | 'full'
  /** On its own line, or beside the text at its start or end — logical, so it mirrors. */
  position: 'block' | 'start' | 'end'
}

export type RichTextBlock =
  RichTextParagraph | RichTextHeading | RichTextList | RichTextQuote | RichTextRule | RichTextImage

/** A whole rich-text document. Empty is a legitimate value, not an error. */
export type RichText = RichTextBlock[]

/**
 * A news post or announcement as the rendering layer sees it (`03` §2 `posts`).
 *
 * Only published, public posts become one — the content layer filters, so a renderer cannot
 * show a draft by forgetting to check (`03` §6.4).
 */
export type Post = {
  id: string
  /**
   * The tenant that OWNS the post. Differs from the site rendering it when the post is
   * syndicated there (`02` §6) — the one cross-tenant read (`03` §6.4 invariant 3).
   */
  tenantId: string
  title: string
  slug: string
  /** The editor's summary, or null. A list falls back to the body's first paragraph. */
  excerpt: string | null
  body: RichText
  /** ISO timestamp of first publication, or null for a row that predates the stamp. */
  publishedDate: string | null
  /** The board it is filed on, or null for a row that predates boards. */
  boardId: string | null
  /** The district tags ticked on it. */
  tagIds: string[]
  /**
   * Its image (Jason, 2026-11-13) — a file from its home site's library, shown at the top of the
   * announcement and as the thumbnail in news lists. Null when none is chosen.
   */
  image: ImageAsset | null
  /**
   * The hostname of its home site — where its page is (`/news/{slug}`). A site it is shared with
   * links there. Null where it is not known.
   */
  homeHostname: string | null
  /**
   * Present only on a post that SENDS READERS TO A PAGE on its own site instead of showing words
   * of its own (Jason, 2026-12-08): the page's address there, or null when it is not live — then
   * the post's own address is "not found", as a linked page's is. Its address stays the one feeds
   * link to; the post's route sends the visitor on.
   */
  sendsReadersTo?: { path: string | null }
  /**
   * Present (true) only on a post flagged "Requires Translation Review" (`08` §8.1, Phase 7 PR 4):
   * held in English in each Tier 1 language until a person checks it.
   */
  requiresTranslationReview?: true
}

/**
 * EVENTS (`03` §2; Jason, 2026-11-11 — the fields of a Finalsite calendar event).
 *
 * A calendar event as the rendering layer sees it. Only published events become one — the
 * content layer filters, so a renderer cannot show a draft by forgetting to check (`03` §6.4).
 * When it happens is `timing`, which `src/lib/recurrence.ts` turns into occurrences.
 */
export type CalendarEvent = {
  id: string
  /** The site that owns it. A calendar block may show another site's calendar. */
  tenantId: string
  /** The one calendar it is on (Jason, 2026-10-28). */
  calendarId: string
  title: string
  location: string | null
  /** Shown when the event is clicked (Jason, 2026-11-11). Empty when there are none. */
  notes: RichText
  timing: EventTiming
}

/**
 * One time an event happens, ready to render: an event that repeats weekly is many of these.
 * Everything decided — dates and times already written out in the reader's language.
 */
export type EventOccurrence = {
  /** Unique within a calendar block: the event id and the local date it starts on. */
  key: string
  eventId: string
  /** The calendar it is on — what a visitor filters a block by (Jason, 2026-11-18). */
  calendarId: string
  title: string
  location: string | null
  notes: RichText
  allDay: boolean
  /** ISO instant (timed) or `YYYY-MM-DD` (all day) — for `<time dateTime>`. */
  start: string
  end: string | null
  /** Local dates, for placing it on a month grid. */
  startDate: string
  endDate: string
  /** E.g. "Friday, December 4, 2026"; for several whole days, the run of them. */
  dateLabel: string
  /** E.g. "6:00 – 8:00 PM", "All day", "Dec 1, 9:00 AM – Dec 3, 3:00 PM". Null for several whole days. */
  timeLabel: string | null
  /** The events row's date badge (Bold Plus, 2026-12-14): "Dec" and "4", sentence case. */
  badge: { month: string; day: string }
}

/**
 * An alert banner as the public site shows it (Jason, 2026-11-12) — `getAlerts` has already
 * decided it belongs on this page now. `version` changes when the alert is edited, so a banner a
 * visitor closed comes back if its words change.
 */
export type SiteAlert = {
  id: string
  severity: 'info' | 'warning' | 'emergency'
  text: string
  /**
   * `label` null when the district gave none: the alert bar says "More information" in the page's
   * language (Phase 7 PR 2b) — a default chosen here would be English everywhere.
   */
  link: { href: string; label: string | null } | null
  dismissible: boolean
  version: string
}

/** The page an alert is being placed on, or null for a screen that is not a page. */
export type AlertPageRef = { id: string; isHome: boolean } | null

/**
 * SITE SEARCH (Jason, 2026-11-16; Phase 6 D) — a result as the search page shows it. Only public,
 * published content becomes one; the content layer decides, so a page cannot show a draft.
 */
export type SearchScope = 'site' | 'all'

export type SearchResult = {
  /** Unique in the results: the kind and the document's id. */
  id: string
  kind: 'page' | 'post' | 'event' | 'document'
  title: string
  /** Where it is. Null for an event whose calendar no page shows. */
  href: string | null
  /** The site it belongs to, when that is not the site searched from. */
  siteName: string | null
  /** A few words around the match, the matched words marked. */
  snippet: { text: string; match: boolean }[]
  /** An event's next time (or its last, if it is past) and place. */
  event: { when: string; location: string | null } | null
  /** A document's type and size, e.g. "PDF, 240 KB". */
  file: string | null
}

export type SearchResults = {
  query: string | null
  scope: SearchScope
  total: number
  page: number
  pageCount: number
  results: SearchResult[]
}
