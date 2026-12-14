import { getPayload } from 'payload'
import { cache } from 'react'

import config from '@payload-config'

import { DEFAULT_LOCALE, TIER_1_LOCALES } from '@/lib/locales'
import { engineFromEnv } from '@/lib/translation/engine'
import { glossaryMatcher, type GlossaryMatcher } from '@/lib/translation/glossary'
import { translateAll, translationKey } from '@/lib/translation/translate'
import { contentKey, isHeld } from '@/lib/translation/verification'
import {
  mapAlerts,
  mapNavigation,
  mapPageBlocks,
  mapPageHead,
  mapPageLinks,
  mapPost,
  mapNewsItems,
  mapSearchResults,
  translateTree,
  type TextFn,
} from '@/lib/translation/tree'
import { UI_STRINGS, uiStringsFrom, type UiStrings } from '@/lib/ui-strings'

import { getServedLocales } from './settings'
import { payloadCorrections, payloadTranslationStore } from './translation-store'
import type { NewsItem } from '@/lib/post-url'

import type {
  ContentContext,
  Navigation,
  Page,
  QuickTilesBlock,
  Post,
  ResolvedPageBlock,
  SearchResult,
  SiteAlert,
} from './types'

/**
 * TRANSLATED PAGES (Phase 7 PR 2, `08` §3–§5) — the content layer's side: the renderer is handed
 * pages already in the visitor's language and never learns that translation happened.
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * It may import the SDK. It returns DD2 domain types and nothing else.
 * ============================================================================
 *
 * Runs at build or revalidate time, never per visitor (`02` §5): the translated page is cached
 * like any other. The engine is the environment's (`engineFromEnv`); with none, the page stays
 * English and nothing is stored.
 */

/**
 * WORDS KEPT IN ENGLISH (Phase 7 PR 2d; Jason, 2026-12-08): every site's name and title and every
 * staff member's name, automatically, and the district's own list (`glossary-terms`). Read once per
 * request, as the platform — names only, all public on the sites already.
 */
export const getGlossary = cache(async (): Promise<GlossaryMatcher> => {
  const payload = await getPayload({ config })
  const all = { pagination: false, depth: 0, overrideAccess: true } as const
  const [tenants, settings, people, terms] = await Promise.all([
    payload.find({ collection: 'tenants', ...all, select: { name: true } }),
    payload.find({ collection: 'settings', ...all, select: { siteTitle: true } }),
    payload.find({ collection: 'people', ...all, select: { name: true } }),
    payload.find({ collection: 'glossary-terms', ...all, select: { term: true } }),
  ])
  const words = [
    ...tenants.docs.map((doc) => doc.name),
    ...settings.docs.map((doc) => doc.siteTitle),
    ...people.docs.map((doc) => doc.name),
    ...terms.docs.map((doc) => doc.term),
  ].filter((word): word is string => typeof word === 'string')
  return glossaryMatcher(words)
})

/** Translates a batch of English strings into the request's language. */
export const translatorFor =
  (ctx: ContentContext) =>
  async (texts: string[]): Promise<ReadonlyMap<string, string>> => {
    const payload = await getPayload({ config })
    const { translations } = await translateAll({
      texts,
      locale: ctx.locale,
      store: payloadTranslationStore(payload),
      engine: engineFromEnv(process.env),
      glossary: await getGlossary(),
      // The district's corrections win over anything machine-made (PR 3, `08` §3).
      corrections: payloadCorrections(payload),
    })
    return translations
  }

/**
 * The machine-translation notice (`08` §6): a translated page says so, visibly, in its own
 * language, and offers the English — the official version. Its words go through the pipeline like
 * the page's, so they are stored once for every site.
 */
export type TranslationNotice = { text: string; linkLabel: string }

export const NOTICE: TranslationNotice = {
  text: 'This page was translated automatically, so some words may not be right. The English page is the official version.',
  linkLabel: 'Read this page in English',
}

type PageView = { page: Page; blocks: ResolvedPageBlock[]; notice: TranslationNotice }

export const mapPageView = (view: PageView, fn: TextFn): PageView => ({
  // The title, and the child pages a section menu lists (Phase 7 PR 2b).
  page: {
    ...view.page,
    title: fn(view.page.title),
    children: mapPageLinks(view.page.children, fn),
  },
  blocks: mapPageBlocks(view.blocks, fn),
  notice: { text: fn(view.notice.text), linkLabel: fn(view.notice.linkLabel) },
})

/**
 * A page's title and sections in the request's language, with the notice. English, and no notice,
 * for English. One trip to the translation store for the whole page.
 */
export const translatePage = async (
  ctx: ContentContext,
  page: Page,
  blocks: ResolvedPageBlock[],
): Promise<{
  page: Page
  blocks: ResolvedPageBlock[]
  notice: TranslationNotice | null
  held: boolean
}> => {
  if (ctx.locale === DEFAULT_LOCALE) return { page, blocks, notice: null, held: false }
  // Held in English until a person checks it (PR 4).
  if (await isPageHeld(ctx, page, blocks)) {
    return { page, blocks, notice: await heldNotice(ctx), held: true }
  }
  return {
    ...(await translateTree({ page, blocks, notice: NOTICE }, mapPageView, translatorFor(ctx))),
    held: false,
  }
}

/**
 * The home page's Quick tiles for the phone menu (Jason, 2026-12-14), in the request's language.
 * A home page whose translations wait for a person's check keeps them in English here — the menu
 * cannot afford the whole page's check on every page of the site.
 */
export const translateQuickTiles = async (
  ctx: ContentContext,
  page: Page,
  tiles: QuickTilesBlock,
): Promise<QuickTilesBlock> => {
  if (ctx.locale === DEFAULT_LOCALE) return tiles
  if (page.requiresTranslationReview && TIER_1_LOCALES.includes(ctx.locale)) return tiles
  return translateTree(
    tiles,
    (block, fn) => mapPageBlocks([block], fn)[0] as QuickTilesBlock,
    translatorFor(ctx),
  )
}

/** What a page's `<head>` describes, in the request's language (`mapPageHead`). */
export const translatePageHead = async (ctx: ContentContext, page: Page): Promise<Page> =>
  ctx.locale === DEFAULT_LOCALE ? page : translateTree(page, mapPageHead, translatorFor(ctx))

/**
 * The site's own words (`src/lib/ui-strings.ts`) in a language — translated together, once, and
 * shared by every site; English as it is. Cached for the request, so the layout and the page,
 * which both set them (`setUi`), ask the store once.
 */
export const getUiStrings = cache(async (locale: string): Promise<UiStrings> => {
  if (locale === DEFAULT_LOCALE) return UI_STRINGS
  // A language turned off is redirected to English by the page; translate nothing for it (PR 6).
  if (!(await getServedLocales()).includes(locale)) return UI_STRINGS
  const translations = await translatorFor({ locale } as ContentContext)(Object.values(UI_STRINGS))
  return uiStringsFrom((english) => translations.get(english) ?? english)
})

/** A site's menus in the request's language (Phase 7 PR 2b). English as it is. */
export const translateNavigation = async (
  ctx: ContentContext,
  nav: Navigation,
): Promise<Navigation> =>
  ctx.locale === DEFAULT_LOCALE ? nav : translateTree(nav, mapNavigation, translatorFor(ctx))

/** Anything a mapper walks, in the request's language; English as it is (Phase 7 PR 2c). */
const translated = <T>(ctx: ContentContext, value: T, map: (value: T, fn: TextFn) => T) =>
  ctx.locale === DEFAULT_LOCALE
    ? Promise.resolve(value)
    : translateTree(value, map, translatorFor(ctx))

type PostView = { post: Post; notice: TranslationNotice }

export const mapPostView = (view: PostView, fn: TextFn): PostView => ({
  post: mapPost(view.post, fn),
  notice: { text: fn(view.notice.text), linkLabel: fn(view.notice.linkLabel) },
})

/**
 * An announcement in the request's language, with the notice (`08` §6), as `translatePage`
 * gives a page. English: as it is, no notice.
 */
export const translatePost = async (
  ctx: ContentContext,
  post: Post,
): Promise<{ post: Post; notice: TranslationNotice | null; held: boolean }> => {
  if (ctx.locale === DEFAULT_LOCALE) return { post, notice: null, held: false }
  // Held in English until a person checks it (PR 4).
  if (await isPostHeld(ctx, post)) return { post, notice: await heldNotice(ctx), held: true }
  return {
    ...(await translateTree({ post, notice: NOTICE }, mapPostView, translatorFor(ctx))),
    held: false,
  }
}

/**
 * The alert banners in the request's language (PR 5; Jason, 2026-12-09): translated as any other
 * words, the district's corrections first — no separate template library (`08` §7.2 as built).
 */
export const translateAlerts = (ctx: ContentContext, alerts: SiteAlert[]) =>
  translated(ctx, alerts, mapAlerts)

/** Announcements as a list shows them, in the request's language. */
export const translateNewsItems = (ctx: ContentContext, items: NewsItem[]) =>
  translated(ctx, items, mapNewsItems)

/** Search results' titles and places, in the request's language; snippets stay English. */
export const translateSearchResults = (ctx: ContentContext, results: SearchResult[]) =>
  translated(ctx, results, mapSearchResults)

/** The machine-translation notice alone, for a screen that is not one page or post (PR 2c). */
export const getTranslationNotice = (ctx: ContentContext): Promise<TranslationNotice | null> =>
  ctx.locale === DEFAULT_LOCALE
    ? Promise.resolve(null)
    : translateTree(
        NOTICE,
        (notice, fn) => ({ text: fn(notice.text), linkLabel: fn(notice.linkLabel) }),
        translatorFor(ctx),
      )

// ---------------------------------------------------------------------------------------------
// THE REVIEW HOLD (`08` §8.1, Phase 7 PR 4; Jason, 2026-12-09)
// ---------------------------------------------------------------------------------------------

/**
 * Shown in place of a held page's translation, in the visitor's language. No language-assistance
 * contact yet (Jason, 2026-12-09: DD2 has none to give — add it here when there is one). No link:
 * the page below is already the English.
 */
export const HELD_NOTICE: TranslationNotice = {
  text: 'This page has not been checked in your language yet, so it is shown in English.',
  linkLabel: '',
}

const heldNotice = (ctx: ContentContext): Promise<TranslationNotice> =>
  translateTree(
    HELD_NOTICE,
    (notice, fn) => ({ text: fn(notice.text), linkLabel: notice.linkLabel }),
    translatorFor(ctx),
  )

/**
 * The content key (`contentKey`) of what a view shows — every sentence the walk collects, the
 * notice left out. ONE function for both sides: "Mark as checked" stores it
 * (`src/content/translation-screen.ts`), the hold compares against it, so they cannot disagree.
 */
export const viewContentKey = async <T>(
  view: T,
  map: (view: T, fn: TextFn) => T,
): Promise<string> => {
  const texts: string[] = []
  map(view, (source) => (texts.push(source), source))
  const glossary = await getGlossary()
  const notice = new Set([NOTICE.text, NOTICE.linkLabel])
  const keys = texts
    .map((text) => text.trim())
    .filter((text) => text !== '' && !notice.has(text) && /\p{L}/u.test(text))
    .map((text) => translationKey(text, glossary))
  return contentKey(keys)
}

/** The content key a person checked for a document in a language, or null if never. */
const checkedKey = async (
  docCollection: 'pages' | 'posts',
  docId: string,
  locale: string,
): Promise<string | null> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'translation-verifications',
    where: {
      and: [
        { docCollection: { equals: docCollection } },
        { docId: { equals: docId } },
        { locale: { equals: locale } },
      ],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const key = docs[0]?.contentKey
  return typeof key === 'string' ? key : null
}

/** Whether a page is held in English in the request's language (`isHeld`). */
export const isPageHeld = async (
  ctx: ContentContext,
  page: Page,
  blocks: ResolvedPageBlock[],
): Promise<boolean> => {
  if (!page.requiresTranslationReview || !TIER_1_LOCALES.includes(ctx.locale)) return false
  const current = await viewContentKey({ page, blocks, notice: NOTICE }, mapPageView)
  const checked = await checkedKey('pages', page.id, ctx.locale)
  return isHeld({ flagged: true, locale: ctx.locale, checked, current })
}

/** Whether a post is held in English in the request's language. */
export const isPostHeld = async (ctx: ContentContext, post: Post): Promise<boolean> => {
  if (!post.requiresTranslationReview || !TIER_1_LOCALES.includes(ctx.locale)) return false
  const current = await viewContentKey({ post, notice: NOTICE }, mapPostView)
  const checked = await checkedKey('posts', post.id, ctx.locale)
  return isHeld({ flagged: true, locale: ctx.locale, checked, current })
}
