import type { Block, Field } from 'payload'

import type { TileIcon } from '@/content/types'

import { schoolPalette } from '@/access/school-layout'
import type { AuthUser } from '@/access/types'
import { sendsForApproval } from '@/admin/SendForApproval/review-status'

import { embedProblem } from '@/lib/embed-url'
import { linkFields } from '@/collections/fields/link'
import { COLUMN_LAYOUTS, type ColumnLayout } from '@/lib/column-layouts'
import { sectionPicture } from '@/lib/section-pictures'
import { emptyGrid, gridProblems, TABLE_STYLES } from '@/lib/table'
import { meetingTypeFields } from '@/collections/fields/meeting-type'
import { boxFields } from '@/collections/fields/box-look'
import { heightField, widthField } from '@/collections/fields/section-look'
import { libraryImageField } from '@/collections/fields/library-image'

/**
 * THE PAYLOAD SIDE of the block library (`03` §3).
 *
 * These are schema declarations. Their renderers live in `src/blocks/`, which may not import
 * the Payload SDK (CLAUDE.md rule 1) — so the two halves of a block are deliberately in
 * different directories, joined only by the mapper in `src/content/blocks.ts`. A block's
 * `slug` here is the `blockType` that mapper switches on; changing one without the other
 * silently stops rendering the block, which is what `tests/unit/blocks.test.ts` pins.
 *
 * Per CLAUDE.md's TDD exception table these declarations are not test-first — asserting
 * "this field exists" restates the schema. The behaviour is in the mapper and the renderers,
 * and both are.
 *
 * WHAT NO BLOCK HERE HAS: a heading level or a styling field. See `src/content/types.ts` for why
 * each absence is load-bearing rather than pending. Nesting arrived with `columnsBlock` (Jason,
 * 2026-11-04), one level deep, with levels still worked out rather than chosen.
 */

/**
 * Prose. Uses the global constrained editor (`07` §4.4) — no per-field override, so the
 * allowlist cannot be widened here without widening it everywhere, visibly.
 */
export const richTextBlock: Block = {
  slug: 'richText',
  interfaceName: 'RichTextBlock',
  labels: { singular: 'Text', plural: 'Text' },
  fields: [
    {
      name: 'content',
      type: 'richText',
      required: true,
      label: 'Words',
      admin: {
        description:
          'Paragraphs, headings, lists and quotations — and images and lines, from the buttons above.',
      },
    },
    boxFields({ inColumn: false }),
  ],
}

/**
 * One decision, presented once.
 *
 * A PAGE OR AN ADDRESS (Jason, 2026-10-29). A call to action points at enrollment portals and
 * district forms as often as at pages here, so a page picker alone would push editors into a
 * workaround — and a typed path alone is stranded by a page rename. A link to a page stores the
 * page and follows it (`src/collections/fields/link.ts`).
 */
export const callToActionBlock: Block = {
  slug: 'callToAction',
  interfaceName: 'CallToActionBlock',
  labels: { singular: 'Call to action', plural: 'Calls to action' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      required: true,
      label: 'Heading',
      admin: { description: 'What this is asking the reader to do.' },
    },
    {
      name: 'text',
      type: 'textarea',
      label: 'Supporting line',
      admin: { description: 'Optional. One or two sentences of context.' },
    },
    ...linkFields({
      owner: 'pages',
      hrefDescription: 'A path on this site, like /enroll, or a full web address.',
    }),
    {
      name: 'linkLabel',
      type: 'text',
      required: true,
      label: 'Button words',
      admin: {
        description:
          'What the button says. Describe the destination — "Start enrollment", never "Click here" (WCAG 2.4.4).',
      },
    },
    {
      name: 'newTab',
      type: 'checkbox',
      defaultValue: false,
      label: 'Open in a new tab',
      admin: {
        description:
          'The button says so out loud when this is on, so people using a screen reader are not moved without warning.',
      },
    },
  ],
}

/**
 * Stacked disclosures — the FAQ shape.
 *
 * `heading` on an item is text, not rich text: it renders inside a `<summary>`, and a link
 * there would be a second interactive target competing with the disclosure control itself.
 */
export const accordionBlock: Block = {
  slug: 'accordion',
  interfaceName: 'AccordionBlock',
  labels: { singular: 'Questions and answers', plural: 'Questions and answers' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: { description: 'Optional. A title for the whole set, like "Common questions".' },
    },
    {
      name: 'items',
      type: 'array',
      required: true,
      minRows: 1,
      label: 'Questions',
      labels: { singular: 'Question', plural: 'Questions' },
      fields: [
        { name: 'heading', type: 'text', required: true, label: 'Question' },
        { name: 'content', type: 'richText', required: true, label: 'Answer' },
      ],
    },
  ],
}

/**
 * Short, parallel items — programs, departments, quick links.
 *
 * TEXT-ONLY. The image field arrives with `media` in Phase 6 (`03` §3.1); an interim
 * external-URL image would bypass alt-required-at-upload (rule 7).
 */
export const cardGridBlock: Block = {
  slug: 'cardGrid',
  interfaceName: 'CardGridBlock',
  labels: { singular: 'Cards', plural: 'Cards' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: { description: 'Optional. A title for the whole set.' },
    },
    {
      name: 'cards',
      type: 'array',
      required: true,
      minRows: 1,
      label: 'Cards',
      labels: { singular: 'Card', plural: 'Cards' },
      fields: [
        { name: 'title', type: 'text', required: true, label: 'Title' },
        { name: 'text', type: 'textarea', label: 'Description' },
        // Optional: "Nothing" is the default. The title becomes the link.
        ...linkFields({
          owner: 'pages',
          optional: true,
          hrefDescription:
            'A path like /athletics, or a full web address. The title becomes the link.',
        }),
      ],
    },
  ],
}

/**
 * A menu of the pages beneath this one.
 *
 * ONE FIELD, AND THAT ONE OPTIONAL. The list itself is the page's own children, resolved at
 * render (`src/content/pages.ts`) — so there is nothing here to keep in step with the site's
 * structure, and no way to author a menu that disagrees with it. Adding a page beneath this
 * one puts it in the menu; unpublishing it takes it out.
 *
 * NO ORDERING FIELD AND NO DEPTH FIELD. The order is alphabetical and the depth is one level.
 * Both are decisions the platform makes so a school manager does not have to (`04` §2.1), and
 * both are cheap to revisit — a manual order needs a sort field on `pages`, which is an
 * authoring-model decision rather than a block one.
 */
export const childPageNavBlock: Block = {
  slug: 'childPageNav',
  interfaceName: 'ChildPageNavBlock',
  labels: { singular: 'Pages in this section', plural: 'Pages in this section' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        /**
         * The description carries what the block does, because the block has no other field
         * and would otherwise look broken in the admin — empty here, a list of links on the
         * site. Said out loud rather than left to be inferred (`04` §2.1).
         */
        description:
          'Optional. A title for the menu, like "In this section" — it also names the menu for screen readers. The menu itself lists every page saved underneath this one, in alphabetical order, and keeps itself up to date.',
      },
    },
  ],
}

/**
 * A third-party embed — a video, form, document, deck or map (`07` §6).
 *
 * THE ALLOWLIST IS ENFORCED TWICE, and the two layers answer different questions:
 *
 *   - **here**, so an editor pasting the wrong thing is told at once rather than publishing a
 *     block that silently vanishes;
 *   - **in `src/content/blocks.ts`**, which is the gate that actually holds — it also covers
 *     rows written by a migration or a direct database write, which never reach this validator.
 *
 * Both call the same normalizer, so there is one definition of what is allowed
 * (`src/lib/embed-url.ts`). YouTube from 2026-08-28; Microsoft Forms, Google Forms, Docs,
 * Slides and Maps and the county's school lookup from 2026-12-02 (Jason) — never "any iframe".
 * District-only: not on the schools' palette (`src/access/school-layout.ts`).
 */
export const embedBlock: Block = {
  slug: 'embed',
  interfaceName: 'EmbedBlock',
  labels: { singular: 'Embed', plural: 'Embeds' },
  fields: [
    {
      name: 'url',
      type: 'text',
      required: true,
      label: 'Link or embed code',
      admin: {
        description:
          'A YouTube video, a Microsoft or Google form, a Google Doc or Slides, a Google map, or the county’s school lookup map. Paste its link or its embed code. A Google Doc or Slides must be shared with anyone who has the link, or published to the web.',
      },
      validate: (value: unknown) => embedProblem(typeof value === 'string' ? value : null) ?? true,
    },
    {
      name: 'title',
      type: 'text',
      required: true,
      label: 'What it is',
      admin: {
        /**
         * Required, and said out loud: this is the frame's accessible name (WCAG 4.1.2), not a
         * caption. `07` §6 requires one on every embed.
         */
        description:
          'Describe it in a few words, like "Board meeting, 12 August" or "Volunteer sign-up form". People using a screen reader hear this instead of seeing it, and it is shown as the link below it.',
      },
    },
  ],
}

/**
 * A thematic break. No fields — it carries no content, which is also why the mapper can never
 * drop one for being empty.
 */
export const dividerBlock: Block = {
  slug: 'divider',
  interfaceName: 'DividerBlock',
  labels: { singular: 'Divider', plural: 'Dividers' },
  fields: [],
}

/**
 * The district's state-required information (Jason, 2026-12-17): the list kept in Administration, shown where the
 * district places it. The DISTRICT's section — not in the school palette.
 */
export const stateRequiredBlock: Block = {
  slug: 'stateRequired',
  interfaceName: 'StateRequiredBlockRow',
  labels: { singular: 'State-required information', plural: 'State-required information' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'Leave empty for "State required information" (or "School board orientation" for the figure alone). The list itself is kept in Administration › State-required information.',
      },
    },
    {
      name: 'show',
      type: 'radio',
      label: 'Show',
      defaultValue: 'both',
      options: [
        { label: 'The orientation figure and the list', value: 'both' },
        { label: 'Only the orientation figure', value: 'figure' },
        { label: 'Only the list', value: 'list' },
      ],
      admin: {
        layout: 'horizontal',
        description: 'The figure alone suits the school board’s page.',
      },
    },
  ],
}

/**
 * A table (Jason, 2026-12-17): bell schedules, supply lists, lunch times. Its cells are one value, edited as a grid
 * (`TableGridField`); the rules are `src/lib/table.ts`. Schools may add one.
 */
export const tableBlock: Block = {
  slug: 'table',
  interfaceName: 'TableBlockRow',
  labels: { singular: 'Table', plural: 'Tables' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: { description: 'Optional. A title above the table.' },
    },
    {
      name: 'caption',
      type: 'text',
      label: 'Caption',
      admin: {
        description:
          'Optional. A line that says what the table shows. Screen readers announce it as the table’s name.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'headerRow',
          type: 'checkbox',
          label: 'The first row is column headings',
          defaultValue: true,
        },
        {
          name: 'headerColumn',
          type: 'checkbox',
          label: 'The first column is row headings',
          defaultValue: false,
        },
      ],
    },
    {
      name: 'style',
      type: 'radio',
      label: 'Style',
      defaultValue: 'plain',
      options: TABLE_STYLES.map(({ value, label }) => ({ value, label })),
      admin: { layout: 'horizontal' },
    },
    widthField({
      designed: 'standard',
      description:
        'Standard sits in the text column. Contained is wider, for a table with many columns; Full width spreads to the page’s margins. In a column, a table fits its column.',
    }),
    {
      name: 'table',
      type: 'json',
      label: 'Table',
      defaultValue: { cells: emptyGrid(3, 3) },
      validate: (value: unknown) => gridProblems(value) ?? true,
      admin: { components: { Field: '/admin/Table/TableGridField#TableGridField' } },
    },
  ],
}

/**
 * A news feed (Jason, 2026-10-28) — Finalsite's post element. Stores a QUERY: which boards,
 * narrowed by which tags, how many. The announcements are loaded at render by the resolve pass
 * (`src/content/resolve-blocks.ts`); who can see each one is still its own sharing, so a board
 * from another site shows only what is shared with this one.
 *
 * Boards from ANY site may be picked — that is how SHS's homepage shows District News. Both
 * pickers are not sortable: order means nothing, and a sortable chip nests buttons (axe).
 */
export const feedBlock: Block = {
  slug: 'feed',
  interfaceName: 'FeedBlockRow',
  labels: { singular: 'News feed', plural: 'News feeds' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'Optional. A title above the posts, like "District news" — it also names this part of the page for screen readers.',
      },
    },
    {
      name: 'boards',
      type: 'relationship',
      relationTo: 'post-boards',
      hasMany: true,
      required: true,
      label: 'Boards',
      // Other sites' boards too — see src/lib/cross-tenant-relationships.ts.
      custom: { crossTenant: true },
      admin: {
        isSortable: false,
        description:
          'Which boards to show posts from. Another site’s board shows only the posts shared with this site.',
      },
    },
    {
      name: 'tags',
      type: 'relationship',
      relationTo: 'post-tags',
      hasMany: true,
      label: 'Only these tags',
      admin: {
        isSortable: false,
        description: 'Optional. Show only posts with any of these tags.',
      },
    },
    {
      name: 'limit',
      type: 'number',
      label: 'How many',
      min: 1,
      max: 10,
      defaultValue: 5,
      admin: {
        description:
          'Up to 10. "More news" links to the rest. With none to show, this part of the page is hidden.',
      },
    },
    {
      name: 'order',
      // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
      type: 'radio',
      label: 'Order',
      defaultValue: 'date',
      options: [
        { label: 'Newest first (featured posts on top)', value: 'date' },
        { label: 'By title, A to Z', value: 'title' },
        // As the district arranged each board with Move up / Move down (Jason, 2026-12-03).
        { label: 'List order (as arranged on the Posts screen)', value: 'list' },
      ],
    },
    {
      /**
       * What each post shows (Jason, 2026-12-03): the title, linked, unless the district ticks
       * more. A feed saved before these existed has none stored and gets the same defaults —
       * `feedShow` in src/content/blocks.ts.
       */
      name: 'show',
      type: 'group',
      label: 'Show for each post',
      admin: {
        description: 'With nothing ticked, the title shows.',
      },
      fields: [
        { name: 'title', type: 'checkbox', label: 'Title', defaultValue: true },
        {
          name: 'link',
          type: 'checkbox',
          label: 'Link the title to the post',
          defaultValue: true,
          admin: {
            condition: (_data, sibling: { title?: unknown } | undefined) =>
              sibling?.title !== false,
          },
        },
        { name: 'date', type: 'checkbox', label: 'Date', defaultValue: false },
        { name: 'time', type: 'checkbox', label: 'Time', defaultValue: false },
        { name: 'summary', type: 'checkbox', label: 'Summary', defaultValue: false },
        { name: 'thumbnail', type: 'checkbox', label: 'Picture', defaultValue: false },
      ],
    },
    {
      /** Bold Plus (Jason, 2026-12-14): the newest story large, the next two beside it. */
      name: 'layout',
      // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
      type: 'radio',
      label: 'Layout',
      defaultValue: 'list',
      options: [
        { label: 'A list', value: 'list' },
        { label: 'A lead story, with two beside it', value: 'lead' },
      ],
      admin: {
        description:
          'Lead story shows the first three posts, with their pictures — on a phone, the first alone and a More news button.',
      },
    },
  ],
}

/**
 * A calendar (Jason, 2026-11-11) — Finalsite's calendar element. Calendars from any site (the
 * district chooses, as a feed's boards), shown as a list of the next events or as a month grid.
 * District-only, like every data component (`src/access/school-layout.ts`).
 */
export const calendarBlock: Block = {
  slug: 'calendar',
  interfaceName: 'CalendarBlockRow',
  labels: { singular: 'Calendar', plural: 'Calendars' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'Optional. A title above the calendar, like "Upcoming events" — it also names this part of the page for screen readers.',
      },
    },
    {
      name: 'calendars',
      type: 'relationship',
      relationTo: 'calendars',
      hasMany: true,
      required: true,
      label: 'Calendars',
      // Other sites' calendars too — see src/lib/cross-tenant-relationships.ts.
      custom: { crossTenant: true },
      admin: {
        isSortable: false,
        description: 'Tick every calendar this section shows events from — any site’s.',
        // Checkboxes by site, not Payload's multi-select (Jason, 2026-11-19).
        components: { Field: '/admin/CalendarPicker/CalendarsField#CalendarsField' },
      },
    },
    {
      name: 'display',
      // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
      type: 'radio',
      label: 'Show as',
      defaultValue: 'list',
      options: [
        { label: 'A list of the next events', value: 'list' },
        { label: 'A month grid', value: 'grid' },
        // Bold Plus (Jason, 2026-12-14): a few at a time, with Earlier and Later.
        { label: 'A row of the next events, a few at a time', value: 'row' },
      ],
    },
    {
      name: 'limit',
      type: 'number',
      label: 'How many events',
      min: 1,
      max: 50,
      defaultValue: 5,
      admin: {
        description: 'Up to 50 of the next events. With none to show, the list is hidden.',
        condition: (_data, sibling: { display?: unknown } | undefined) =>
          sibling?.display !== 'grid',
      },
    },
    {
      // A row's "Full calendar" link (Bold Plus, Jason 2026-12-14), beside its heading. A
      // collapsible holds no data of its own, so the link fields sit on the block, as `hrefOf` reads.
      type: 'collapsible',
      label: 'Full calendar link',
      admin: {
        initCollapsed: false,
        description: 'Shown beside the heading as "Full calendar".',
        condition: (_data, sibling: { display?: unknown } | undefined) =>
          sibling?.display === 'row',
      },
      fields: linkFields({
        owner: 'pages',
        optional: true,
        hrefDescription: 'A path on this site, like /calendar, or a full web address.',
      }),
    },
    widthField({
      designed: 'contained',
      description: 'Full width spreads the events across the screen, with a margin at each side.',
      condition: (_data, sibling) => sibling?.display === 'row',
    }),
  ],
}

/**
 * The library, in the order it is offered to an editor. Prose first — it is what most
 * sections are — then the block that interrupts prose to ask for something.
 */
/**
 * Columns (Jason, 2026-11-04): two or three, each holding other blocks — any block in the library
 * but another set of columns, so nesting is one level deep. Side by side on a wide screen,
 * stacked with their contents on a narrow one (`src/blocks/Columns/`). Heading levels inside are
 * worked out from where each sits (`columnLevels`), so none is asked for here either. A nested
 * block is stored in the same `pages_blocks_*` table as a top-level one, told apart by its path.
 */
/**
 * How each email shows (Jason, 2026-12-14): the full address, a link on the person's name, or an
 * email icon. Shared by the staff list and school leaders.
 */
const emailDisplayField: Field = {
  name: 'emailDisplay',
  // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
  type: 'radio',
  label: 'Show each email as',
  defaultValue: 'address',
  options: [
    { label: 'The full address', value: 'address' },
    { label: 'A link on the person’s name', value: 'name' },
    { label: 'An email icon', value: 'icon' },
  ],
}

/**
 * A school's administrators (Jason, 2026-12-11) — its own approved list ("Update administrators"),
 * the principal's card slightly larger. Only a heading to set: the people come from the list, so
 * the page changes when an update to it is approved. District only (Jason, 2026-12-11), like every
 * data component (`src/access/school-layout.ts`).
 */
export const schoolLeadersBlock: Block = {
  slug: 'schoolLeaders',
  interfaceName: 'SchoolLeadersBlockRow',
  labels: { singular: 'School leaders', plural: 'School leaders' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'A title above the people, like "Our administrators" — it also names this part of the page for screen readers. The people come from the site’s administrators list.',
      },
    },
    emailDisplayField,
  ],
}

/**
 * A staff list (Jason, 2026-11-13) — Finalsite's constituent element. One group or sub-group
 * (SHS, or SHS › Counselors), its staff A–Z by last name, each with an email link. District only
 * (Jason), like every data component (`src/access/school-layout.ts`).
 */
export const staffListBlock: Block = {
  slug: 'staffList',
  interfaceName: 'StaffListBlockRow',
  labels: { singular: 'Staff list', plural: 'Staff lists' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'A title above the list, like "Our counselors" — it also names this part of the page for screen readers.',
      },
    },
    {
      name: 'group',
      type: 'relationship',
      relationTo: 'staff-groups',
      required: true,
      label: 'Group',
      admin: {
        description:
          'A school’s group lists everyone there; a sub-group lists the people in it. Groups come from CSI — if none are listed, the CSI sync hasn’t run yet.',
      },
    },
    {
      /** Jason, 2026-11-13: "a maximum of n columns, whether there is one staff member or 500". */
      name: 'maxColumns',
      // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
      type: 'radio',
      label: 'People side by side, at most',
      defaultValue: '3',
      options: [
        { label: '1', value: '1' },
        { label: '2', value: '2' },
        { label: '3', value: '3' },
        { label: '4', value: '4' },
      ],
      admin: {
        layout: 'horizontal',
        description: 'However many staff there are. Phones show fewer.',
      },
    },
    emailDisplayField,
  ],
}

/**
 * A document list (Jason, 2026-11-16) — every document in ONE folder of this site's library, A–Z,
 * kept up to date as files are added or removed. A document not yet checked for accessibility is
 * listed with a note offering an accessible copy (`07` §5). In the school palette.
 */
export const documentListBlock: Block = {
  slug: 'documentList',
  interfaceName: 'DocumentListBlockRow',
  labels: { singular: 'Document list', plural: 'Document lists' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'A title above the list, like "Enrollment forms" — it also names this part of the page for screen readers.',
      },
    },
    {
      name: 'folder',
      type: 'relationship',
      relationTo: 'resource-folders',
      required: true,
      label: 'Folder',
      // This site's folders only. Payload checks it on save too, not only in the picker.
      filterOptions: ({ data }: { data?: { tenant?: unknown } }) => {
        const tenant = data?.tenant
        return tenant === undefined || tenant === null ? true : { tenant: { equals: tenant } }
      },
      admin: {
        description:
          'Every document in this folder of the site’s library is listed, A–Z. Add or remove files there and the list follows.',
        allowCreate: false,
      },
    },
  ],
}

export const imageBlock: Block = {
  slug: 'image',
  interfaceName: 'ImageBlockRow',
  labels: { singular: 'Image', plural: 'Images' },
  fields: [
    libraryImageField({ description: 'An image from this site’s library. Upload it there first.' }),
    {
      name: 'caption',
      type: 'text',
      label: 'Caption',
      admin: { description: 'Shown under the image, for everyone to read.' },
    },
  ],
}

/**
 * A hero (Jason, 2026-11-13) — a large image at the top of a page and, optionally, a heading, a
 * subheading and a button: "images will not always have a heading". The words sit on a band
 * under the image, so they always meet contrast. District only.
 */
export const heroBlock: Block = {
  slug: 'hero',
  interfaceName: 'HeroBlockRow',
  labels: { singular: 'Hero', plural: 'Heroes' },
  fields: [
    libraryImageField({
      label: 'First photo',
      description: 'The large photo across the top. Upload it to this site’s library first.',
    }),
    {
      /** Jason, 2026-12-14 (Bold Plus): up to five photos, clicked through with previous/next. */
      name: 'morePhotos',
      type: 'array',
      label: 'More photos',
      labels: { singular: 'Photo', plural: 'Photos' },
      maxRows: 4,
      admin: {
        description:
          'Up to four more. Visitors click through them with the previous and next buttons; nothing moves on its own.',
      },
      fields: [libraryImageField({ label: 'Photo', description: 'From this site’s library.' })],
    },
    { name: 'heading', type: 'text', label: 'Heading' },
    { name: 'subheading', type: 'text', label: 'Subheading' },
    ...linkFields({
      owner: 'pages',
      optional: true,
      hrefDescription: 'A path on this site, like /enroll, or a full web address.',
    }),
    {
      name: 'linkLabel',
      type: 'text',
      label: 'Button words',
      admin: {
        description:
          'What the button says. Describe the destination — "Start enrollment", never "Click here".',
        condition: (_data, siblingData) =>
          (siblingData as { linkType?: unknown } | undefined)?.linkType !== 'none',
      },
    },
    {
      name: 'newTab',
      type: 'checkbox',
      defaultValue: false,
      label: 'Open in a new tab',
      admin: {
        condition: (_data, siblingData) =>
          (siblingData as { linkType?: unknown } | undefined)?.linkType !== 'none',
      },
    },
    widthField({
      designed: 'standard',
      description:
        'Standard: to the screen’s edges at the top of a home page, contained anywhere else. Full width always goes to the edges.',
    }),
    heightField('How tall the photos are.'),
  ],
}

/** The icon choices, in the order the form lists them (Jason, 2026-12-14). */
const TILE_ICON_OPTIONS: { label: string; value: TileIcon }[] = [
  { label: 'Link', value: 'link' },
  { label: 'Lunch', value: 'lunch' },
  { label: 'Clock (bell schedule)', value: 'clock' },
  { label: 'Calendar', value: 'calendar' },
  { label: 'Graduation cap (enroll)', value: 'enroll' },
  { label: 'Bus', value: 'bus' },
  { label: 'Book', value: 'book' },
  { label: 'Form', value: 'forms' },
  { label: 'Health', value: 'health' },
  { label: 'Trophy (athletics)', value: 'athletics' },
  { label: 'Palette (arts)', value: 'arts' },
  { label: 'Phone', value: 'phone' },
  { label: 'Email', value: 'email' },
  { label: 'Map pin', value: 'map' },
  { label: 'People', value: 'people' },
  { label: 'Laptop', value: 'laptop' },
  { label: 'Card (payments)', value: 'payments' },
  { label: 'Information', value: 'info' },
]

/**
 * Quick tiles (Jason, 2026-12-14; Bold Plus) — icon tiles that link somewhere: Lunch menu, Bell
 * schedule, Calendar, Enroll. On a home page, straight after the hero, they overlap its photos.
 * Schools may use it (Jason, 2026-12-14): their own links, through approval.
 */
export const quickTilesBlock: Block = {
  slug: 'quickTiles',
  interfaceName: 'QuickTilesBlockRow',
  labels: { singular: 'Quick tiles', plural: 'Quick tiles' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Name for screen readers',
      admin: {
        description:
          'Not shown — it names the tiles for screen readers. Leave empty for "Quick links".',
      },
    },
    {
      name: 'tiles',
      type: 'array',
      required: true,
      minRows: 1,
      maxRows: 8,
      label: 'Tiles',
      labels: { singular: 'Tile', plural: 'Tiles' },
      fields: [
        { name: 'label', type: 'text', required: true, label: 'Words on the tile' },
        ...linkFields({
          owner: 'pages',
          hrefDescription: 'A path on this site, like /lunch, or a full web address.',
        }),
        {
          name: 'newTab',
          type: 'checkbox',
          defaultValue: false,
          label: 'Open in a new tab',
        },
        {
          name: 'icon',
          // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
          type: 'radio',
          label: 'Icon',
          defaultValue: 'link',
          options: TILE_ICON_OPTIONS,
        },
      ],
    },
    widthField({
      designed: 'contained',
      description: 'Full width spreads the tiles across the screen, with a margin at each side.',
    }),
  ],
}

/**
 * The Leader's message (Jason, 2026-12-14; Bold Plus; the superintendent's too, and renamed,
 * 2026-12-15 — the slug stays, being how it is stored) — a band in the school's color over a
 * photo, to stand out from the page. The name, title and photo come from the
 * site's administrators list (`leadTitleOf`); here only the words, the photo and a button. In the
 * school palette (Jason, 2026-12-14).
 */
export const principalMessageBlock: Block = {
  slug: 'principalMessage',
  interfaceName: 'PrincipalMessageBlockRow',
  labels: { singular: 'Leader’s message', plural: 'Leader’s messages' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'Leave empty for "A message from our principal" — on the district’s site, "our superintendent".',
      },
    },
    {
      name: 'message',
      type: 'textarea',
      required: true,
      label: 'Message',
      admin: {
        description:
          'A few short paragraphs; leave a blank line between them. The name and photo come from the site’s administrators list: the Principal, or on the district’s site the Superintendent.',
      },
    },
    libraryImageField({
      name: 'background',
      label: 'Photo behind the message',
      required: false,
      description:
        'Shows through the school color around the words. From this site’s library; it is decoration, so its alt text is not read.',
    }),
    ...linkFields({
      owner: 'pages',
      optional: true,
      hrefDescription: 'A page with the full letter, like /principal, or a full web address.',
    }),
    {
      name: 'linkLabel',
      type: 'text',
      label: 'Button words',
      admin: {
        description: 'Like "Read the full letter" — never "Click here".',
        condition: (_data, siblingData) =>
          (siblingData as { linkType?: unknown } | undefined)?.linkType !== 'none',
      },
    },
    {
      name: 'newTab',
      type: 'checkbox',
      defaultValue: false,
      label: 'Open in a new tab',
      admin: {
        condition: (_data, siblingData) =>
          (siblingData as { linkType?: unknown } | undefined)?.linkType !== 'none',
      },
    },
    widthField({
      designed: 'standard',
      description:
        'Standard: about two-thirds of a wide screen. Full width goes to the screen’s edges, and a card after it moves below.',
    }),
  ],
}

/**
 * The Board of Trustees card (Jason, 2026-12-15; Bold Plus): the next meeting, from the
 * Board calendar, then three links whose words are the platform's. The DISTRICT's section — not in the school palette.
 */
export const boardCardBlock: Block = {
  slug: 'boardCard',
  interfaceName: 'BoardCardBlockRow',
  labels: { singular: 'Board of Trustees card', plural: 'Board of Trustees cards' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'Leave empty for "Board of Trustees". Placed right after the Leader’s message, the card sits beside it on a wide screen.',
      },
    },
    {
      // The site's own calendars only: the multi-tenant plugin filters the list, and the save.
      name: 'calendar',
      type: 'relationship',
      relationTo: 'calendars',
      label: 'Board calendar',
      admin: {
        description:
          'The next event on this calendar shows as the next meeting, and moves on by itself.',
        allowCreate: false,
      },
    },
    ...(
      [
        ['agendas', 'Agendas and minutes'],
        ['boardMembers', 'Board members'],
        ['watchMeetings', 'Watch meetings'],
      ] as const
    ).map(([name, label]) => ({
      name,
      type: 'group' as const,
      label,
      fields: linkFields({
        owner: 'pages',
        optional: true,
        hrefDescription: 'A path on this site, like /board, or a full web address.',
      }),
    })),
  ],
}

/**
 * The School card (Jason, 2026-12-15; Bold Plus): office hours, Contact us, Report an absence and
 * Enroll. A heading is all a page holds — the details are the site's, in Site settings, so every
 * card says the same and one edit changes them all.
 */
export const schoolCardBlock: Block = {
  slug: 'schoolCard',
  interfaceName: 'SchoolCardBlockRow',
  labels: { singular: 'School card', plural: 'School cards' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'Leave empty for "Main office". The office hours and links come from Site settings, which the district keeps. Placed right after the Leader’s message, the card sits beside it on a wide screen.',
      },
    },
  ],
}

/**
 * The numbers band (Jason, 2026-12-15; Bold Plus): the site's figures on an edge-to-edge band in its
 * color. The figures are in Site settings, so one edit changes them everywhere; a page holds only
 * the heading and the photo.
 */
export const numbersBandBlock: Block = {
  slug: 'numbersBand',
  interfaceName: 'NumbersBandBlockRow',
  labels: { singular: 'Numbers band', plural: 'Numbers bands' },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'Leave empty for "By the numbers". The numbers come from Site settings, which the district keeps.',
      },
    },
    libraryImageField({
      name: 'background',
      label: 'Photo behind the numbers',
      required: false,
      description:
        'Shows through the site’s color. From this site’s library; it is decoration, so its alt text is not read.',
    }),
    widthField({
      designed: 'full',
      description: 'Full width goes to the screen’s edges; contained is a rounded panel.',
    }),
    heightField('At least this tall; it grows to fit its numbers.'),
  ],
}

/**
 * The dates to come of one type of meeting (Jason, 2026-12-15), as the school adds them in its Meetings
 * form. The DISTRICT's section — not in the school palette.
 */
export const meetingDatesBlock: Block = {
  slug: 'meetingDates',
  interfaceName: 'MeetingDatesBlockRow',
  labels: { singular: 'Meeting dates', plural: 'Meeting dates' },
  fields: [
    ...meetingTypeFields,
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'Leave empty for "SIC meeting dates", or the type you chose. Past dates drop off by themselves; with none to come, the section is hidden.',
      },
    },
  ],
}

/** Each meeting of one type with its agenda and minutes (Jason, 2026-12-15). The DISTRICT's section. */
export const meetingsBlock: Block = {
  slug: 'meetings',
  interfaceName: 'MeetingsBlockRow',
  labels: { singular: 'Meetings', plural: 'Meetings' },
  fields: [
    ...meetingTypeFields,
    {
      name: 'heading',
      type: 'text',
      label: 'Heading',
      admin: {
        description:
          'Leave empty for "SIC meetings", or the type you chose. Shows this school year’s; older ones are behind a button.',
      },
    },
  ],
}

/** With its drawing in "Add Section" (`section-pictures.ts`). The name under it says what it is: no words of its own. */
const pictured = (block: Block): Block => {
  const url = sectionPicture(block.slug)
  return url === null
    ? block
    : { ...block, admin: { ...block.admin, images: { thumbnail: { url, alt: '' } } } }
}

/** What each column of a column section holds. */
const columnFields: Field[] = [
  {
    name: 'heading',
    type: 'text',
    label: 'Column heading',
    admin: { description: 'Optional.' },
  },
  {
    name: 'content',
    type: 'blocks',
    label: 'In this column',
    labels: { singular: 'Section', plural: 'Sections' },
    admin: { components: { afterInput: ['/admin/CopySection/PasteSection#PasteSection'] } },
    // As on the page: a school's picker offers the simple components (`schoolPalette`).
    filterOptions: ({ siblingData, user }) =>
      sendsForApproval(user as AuthUser | null)
        ? schoolPalette((siblingData as { content?: unknown } | undefined)?.content)
        : true,
    blocks: [
      richTextBlock,
      callToActionBlock,
      accordionBlock,
      cardGridBlock,
      childPageNavBlock,
      embedBlock,
      dividerBlock,
      feedBlock,
      calendarBlock,
      staffListBlock,
      schoolLeadersBlock,
      documentListBlock,
      imageBlock,
      // Jason, 2026-12-16: an SIC page's meetings beside its members.
      meetingDatesBlock,
      meetingsBlock,
      tableBlock,
    ].map(pictured),
  },
  boxFields({ inColumn: true }),
]

/** Every column as tall as the tallest (Jason, 2026-12-17): the district's, as the rest of the frame is. */
const equalHeightField: Field = {
  name: 'equalHeight',
  type: 'checkbox',
  label: 'Make the columns the same height',
  defaultValue: false,
  admin: {
    description:
      'Side by side, each column is as tall as the tallest — so their backgrounds and borders line up.',
  },
}

const columnsHeading: Field = {
  name: 'heading',
  type: 'text',
  label: 'Heading',
  admin: { description: 'A title over all the columns.' },
}

/** A section per layout, its columns there to fill (Jason, 2026-12-16): the list is `column-layouts.ts`. */
const columnLayoutBlock = ({ slug, interfaceName, label, count, narrow }: ColumnLayout): Block => {
  return {
    slug,
    interfaceName,
    labels: { singular: label, plural: label },
    fields: [
      columnsHeading,
      equalHeightField,
      {
        name: 'columns',
        type: 'array',
        required: true,
        minRows: count,
        maxRows: count,
        defaultValue: Array.from({ length: count }, () => ({})),
        label: 'Columns',
        labels: { singular: 'Column', plural: 'Columns' },
        admin: {
          description: `${
            narrow === undefined
              ? ''
              : `The ${narrow === 'start' ? 'first' : 'second'} column is the narrow one. `
          }Side by side on a wide screen; on a phone, one above the other.`,
        },
        fields: columnFields,
      },
    ],
  }
}

/** The first Columns section (2026-11-04), two or three added by hand: see `column-layouts.ts`. */
export const columnsBlock: Block = {
  slug: 'columns',
  interfaceName: 'ColumnsBlock',
  labels: { singular: 'Columns', plural: 'Columns' },
  fields: [
    columnsHeading,
    equalHeightField,
    {
      name: 'columns',
      type: 'array',
      required: true,
      minRows: 2,
      maxRows: 3,
      label: 'Columns',
      labels: { singular: 'Column', plural: 'Columns' },
      admin: {
        description: 'Two or three. They sit side by side on a wide screen and stack on a phone.',
      },
      fields: columnFields,
    },
  ],
}

export const blockLibrary: Block[] = [
  richTextBlock,
  accordionBlock,
  cardGridBlock,
  callToActionBlock,
  childPageNavBlock,
  feedBlock,
  calendarBlock,
  staffListBlock,
  schoolLeadersBlock,
  documentListBlock,
  imageBlock,
  heroBlock,
  quickTilesBlock,
  principalMessageBlock,
  boardCardBlock,
  schoolCardBlock,
  numbersBandBlock,
  meetingDatesBlock,
  meetingsBlock,
  embedBlock,
  dividerBlock,
  tableBlock,
  stateRequiredBlock,
  ...COLUMN_LAYOUTS.map(columnLayoutBlock),
  columnsBlock,
].map(pictured)
