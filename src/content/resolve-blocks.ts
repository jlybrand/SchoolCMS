import { firstPerCalendar } from '@/lib/calendar-filter'
import { getStateRequired } from './state-required'
import { toGridMonths, weekdayNames } from '@/lib/calendar-view'
import { subscribeOrigin, subscribeUrl } from '@/lib/ical'
import { localizedPath } from '@/lib/locales'
import { monthRange, monthsFrom } from '@/lib/month-grid'
import { NEWS_PATH, toNewsItems } from '@/lib/post-url'
import { DISTRICT_TIME_ZONE } from '@/lib/queue-age'
import { addDays, localDateOf } from '@/lib/recurrence'

import { listCalendarRefs, listEventOccurrences } from './events'
import { listStaff } from './people'
import { fillRichTextImages } from './rich-text-images'
import { fillRichTextLinks } from './rich-text-links'
import { getImageAsset, listFolderDocuments } from './resources'
import { listPosts } from './posts'
import { listSiteMeetings } from './meetings'
import { listSchoolLeaders } from './school-leaders'
import { getFigures, getSchoolCard } from './settings'
import type {
  ImageAsset,
  CalendarBlock,
  ContentContext,
  FeedBlock,
  PageBlock,
  ResolvedCalendarBlock,
  ResolvedPageBlock,
} from './types'
import { datesToCome, meetingsToShow } from '@/lib/meetings'

/**
 * THE RESOLVE PASS (Jason, 2026-10-28; `03` §3.2).
 *
 * ============================================================================
 * STORED SETTINGS IN, READY-TO-RENDER BLOCKS OUT. ON THE PAYLOAD SIDE.
 * ============================================================================
 *
 * A block never fetches (CLAUDE.md rule 1), so a block whose content is an editor-configured
 * query — a news feed now; a staff list, a document list, a gallery later — gets its data here,
 * between the pure mapper (`toPageBlocks`, which the migration runs with no CMS) and the
 * renderer (`BlockList`, which accepts only `ResolvedPageBlock`s, so skipping this does not
 * compile).
 *
 * Finalsite's post element is the same idea — a saved board/tag/count query rendered on the
 * server — with the query moved out of the component into the content layer.
 *
 * EMPTINESS IS DECIDED HERE: a data block with nothing to show is dropped, so no heading sits
 * over an empty box (Jason, 2026-10-28). Runs at build or revalidate time, never per visitor.
 */

type Options = {
  /** `NEXT_PUBLIC_SERVER_URL` — how a shared announcement links to its home site (`postHref`). */
  serverUrl: string
  /** The district's date today, `YYYY-MM-DD`. Defaults to the clock; tests pass one. */
  today?: string
}

/** How far ahead a calendar looks: a list's next events within a year; a grid's twelve months. */
const LIST_DAYS_AHEAD = 365
const GRID_MONTHS = 12

const resolveFeed = async (ctx: ContentContext, block: FeedBlock, { serverUrl }: Options) => {
  const posts = await listPosts(ctx, {
    boards: block.boards,
    tags: block.tags,
    limit: block.limit,
    order: block.order,
  })
  if (posts.length === 0) return null
  return {
    kind: 'feed' as const,
    id: block.id,
    heading: block.heading,
    items: toNewsItems(
      posts,
      { siteTenantId: ctx.tenant.id, locale: ctx.locale, serverUrl },
      block.show,
    ),
    moreHref: localizedPath(NEWS_PATH, ctx.locale),
    layout: block.layout,
  }
}

/**
 * A calendar's events (Jason, 2026-11-11). A LIST is the next events from today, at most the
 * block's number, and is dropped when there are none — the feed's rule. A GRID is this month and
 * the eleven after, and is always shown: an empty month is still a calendar.
 *
 * Pages revalidate hourly, so "today" moves on without a publish.
 */
const resolveCalendar = async (
  ctx: ContentContext,
  block: CalendarBlock,
  today: string,
  serverUrl: string,
): Promise<ResolvedCalendarBlock | null> => {
  const refs = await listCalendarRefs(block.calendars)
  const calendars = refs.map((ref) => ({
    id: ref.id,
    name: ref.name,
    href: subscribeUrl(serverUrl, ref.hostname, ref.id),
  }))
  const base = {
    kind: 'calendar' as const,
    id: block.id,
    heading: block.heading,
    calendars,
    feedOrigin: subscribeOrigin(serverUrl, ctx.tenant.hostname),
    fullCalendarHref: block.fullCalendarHref,
    ...(block.width ? { width: block.width } : {}),
  }
  if (block.display === 'row') {
    // The next N across every calendar (Bold Plus, 2026-12-14): a row has no filter to fill.
    const events = (
      await listEventOccurrences(ctx, {
        calendars: block.calendars,
        range: { from: today, to: addDays(today, LIST_DAYS_AHEAD) },
      })
    ).slice(0, block.limit)
    return events.length === 0 ? null : { ...base, display: 'row', events }
  }
  if (block.display === 'list') {
    // Each calendar's next N, so a visitor's filter still fills the list (`firstPerCalendar`).
    const events = firstPerCalendar(
      await listEventOccurrences(ctx, {
        calendars: block.calendars,
        range: { from: today, to: addDays(today, LIST_DAYS_AHEAD) },
      }),
      block.limit,
    )
    return events.length === 0 ? null : { ...base, display: 'list', events, limit: block.limit }
  }
  const months = monthsFrom(today, GRID_MONTHS)
  const range = { from: monthRange(months[0]!).from, to: monthRange(months.at(-1)!).to }
  const events = await listEventOccurrences(ctx, { calendars: block.calendars, range })
  return {
    ...base,
    display: 'grid',
    weekdays: weekdayNames(ctx.locale),
    months: toGridMonths(events, { months, today, locale: ctx.locale }),
    events,
  }
}

/**
 * A page's sections, ready to render — and the images in their words filled in from the library,
 * once for the whole page (`fillRichTextImages`), and its links to library files given their
 * addresses (`fillRichTextLinks`) — Jason 2026-11-19.
 */
export const resolvePageBlocks = async (
  ctx: ContentContext,
  blocks: readonly PageBlock[],
  options: Options,
): Promise<ResolvedPageBlock[]> =>
  fillRichTextLinks(await fillRichTextImages(await resolveBlocks(ctx, blocks, options)))

const resolveBlocks = async (
  ctx: ContentContext,
  blocks: readonly PageBlock[],
  options: Options,
): Promise<ResolvedPageBlock[]> => {
  const today = options.today ?? localDateOf(new Date().toISOString(), DISTRICT_TIME_ZONE)
  const resolved = await Promise.all(
    blocks.map(async (block): Promise<ResolvedPageBlock | null> => {
      switch (block.kind) {
        case 'feed':
          return resolveFeed(ctx, block, options)
        case 'calendar':
          return resolveCalendar(ctx, block, today, options.serverUrl)
        case 'image': {
          // The library's image; gone, or not an image, and the block goes too.
          const image = await getImageAsset(block.image)
          return image ? { ...block, image } : null
        }
        case 'hero': {
          // Each photo from the library (Jason, 2026-12-14); a gone one is skipped, none left and
          // the hero goes.
          const found = await Promise.all(block.images.map((id) => getImageAsset(id)))
          const images = found.filter((image): image is ImageAsset => image !== null)
          return images.length === 0 ? null : { ...block, images }
        }
        case 'staffList': {
          // Nobody to list: the block becomes nothing, as an empty feed does.
          const staff = await listStaff(block.group)
          return staff.length === 0
            ? null
            : {
                kind: 'staffList',
                id: block.id,
                heading: block.heading,
                maxColumns: block.maxColumns,
                emailDisplay: block.emailDisplay,
                staff,
              }
        }
        case 'principalMessage': {
          // Its photo from the library; whoever leads the site — principal, or superintendent
          // (Jason, 2026-12-15) — from its APPROVED administrators (2026-12-14). Neither found, still the message.
          const [background, leaders] = await Promise.all([
            block.background === null ? null : getImageAsset(block.background),
            listSchoolLeaders(ctx),
          ])
          return {
            ...block,
            background,
            leader: leaders.find((leader) => leader.featured) ?? null,
            leads: ctx.tenant.type,
          }
        }
        case 'boardCard': {
          // The next event on the Board calendar, from today (Jason, 2026-12-15), so it moves on by
          // itself. None, and the links alone; no links either, and the card goes.
          const [event] =
            block.calendar === null
              ? []
              : await listEventOccurrences(ctx, {
                  calendars: [block.calendar],
                  range: { from: today, to: addDays(today, LIST_DAYS_AHEAD) },
                  limit: 1,
                })
          if (!event && block.links.length === 0) return null
          return {
            kind: 'boardCard',
            id: block.id,
            heading: block.heading,
            links: block.links,
            nextMeeting: event
              ? { start: event.start, date: event.dateLabel, time: event.timeLabel }
              : null,
          }
        }
        case 'schoolCard': {
          // The site's own details from Site settings (Jason, 2026-12-15); none, and it goes.
          const card = await getSchoolCard(ctx)
          return card && { ...block, ...card }
        }
        case 'numbersBand': {
          // The site's own figures from Site settings (Jason, 2026-12-15); none, and it goes.
          const [figures, background] = await Promise.all([
            getFigures(ctx),
            block.background === null ? null : getImageAsset(block.background),
          ])
          return figures.length === 0 ? null : { ...block, figures, background }
        }
        case 'meetingDates': {
          // The dates to come (Jason, 2026-12-15); none, and the section goes.
          const { typeName, meetings } = await listSiteMeetings(ctx, block)
          const dates = datesToCome(meetings, today)
          return dates.length === 0
            ? null
            : {
                kind: 'meetingDates',
                id: block.id,
                heading: block.heading,
                typeName,
                ofDistrict: block.type === 'other',
                dates: dates.map(({ id, iso, label }) => ({ id, iso, label })),
              }
        }
        case 'stateRequired': {
          // The district's form (Jason, 2026-12-17); with nothing to list, the section goes.
          const found = await getStateRequired(ctx)
          // Only the part chosen; with nothing in it, the section goes.
          const items = block.show === 'figure' ? [] : found.items
          const orientationPercent = block.show === 'list' ? null : found.orientationPercent
          return items.length === 0 && orientationPercent === null
            ? null
            : { ...block, items, orientationPercent }
        }
        case 'meetings': {
          // This school year's, and the older ones apart (Jason, 2026-12-15).
          const { typeName, meetings } = await listSiteMeetings(ctx, block)
          const { current, earlier } = meetingsToShow(meetings, today)
          const shown = ({ id, iso, label, agenda, minutes }: (typeof meetings)[number]) => ({
            id,
            iso,
            label,
            agenda,
            minutes,
          })
          return current.length === 0 && earlier.length === 0
            ? null
            : {
                kind: 'meetings',
                id: block.id,
                heading: block.heading,
                typeName,
                ofDistrict: block.type === 'other',
                current: current.map(shown),
                earlier: earlier.map(shown),
              }
        }
        case 'schoolLeaders': {
          // The site's APPROVED administrators (Jason, 2026-12-11); none, and the block goes.
          const leaders = await listSchoolLeaders(ctx)
          return leaders.length === 0
            ? null
            : {
                kind: 'schoolLeaders',
                id: block.id,
                heading: block.heading,
                emailDisplay: block.emailDisplay,
                leaders,
              }
        }
        case 'documentList': {
          // An empty folder, or one that is gone, lists nothing — and the block goes.
          const documents = await listFolderDocuments(ctx.tenant.id, block.folder)
          return documents.length === 0
            ? null
            : {
                kind: 'documentList',
                id: block.id,
                heading: block.heading,
                documents,
                contactName: ctx.tenant.name,
              }
        }
        case 'columns':
          // A column's data blocks — a feed in a column — resolve as a page's do.
          return {
            ...block,
            columns: await Promise.all(
              block.columns.map(async (column) => ({
                ...column,
                blocks: await resolveBlocks(ctx, column.blocks, { ...options, today }),
              })),
            ),
          }
        default:
          return block
      }
    }),
  )
  return resolved.filter((block): block is ResolvedPageBlock => block !== null)
}
