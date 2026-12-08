import { getPayload } from 'payload'
import { cache } from 'react'

import config from '@payload-config'

import { DEFAULT_LOCALE } from '@/lib/locales'
import { engineFromEnv } from '@/lib/translation/engine'
import { translateAll } from '@/lib/translation/translate'
import {
  mapNavigation,
  mapPageBlocks,
  mapPageHead,
  mapPageLinks,
  translateTree,
  type TextFn,
} from '@/lib/translation/tree'
import { UI_STRINGS, uiStringsFrom, type UiStrings } from '@/lib/ui-strings'

import { payloadTranslationStore } from './translation-store'
import type { ContentContext, Navigation, Page, ResolvedPageBlock } from './types'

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

/** Translates a batch of English strings into the request's language. */
const translatorFor =
  (ctx: ContentContext) =>
  async (texts: string[]): Promise<ReadonlyMap<string, string>> => {
    const payload = await getPayload({ config })
    const { translations } = await translateAll({
      texts,
      locale: ctx.locale,
      store: payloadTranslationStore(payload),
      engine: engineFromEnv(process.env),
    })
    return translations
  }

/**
 * The machine-translation notice (`08` §6): a translated page says so, visibly, in its own
 * language, and offers the English — the official version. Its words go through the pipeline like
 * the page's, so they are stored once for every site.
 */
export type TranslationNotice = { text: string; linkLabel: string }

const NOTICE: TranslationNotice = {
  text: 'This page was translated automatically, so some words may not be right. The English page is the official version.',
  linkLabel: 'Read this page in English',
}

type PageView = { page: Page; blocks: ResolvedPageBlock[]; notice: TranslationNotice }

const mapPageView = (view: PageView, fn: TextFn): PageView => ({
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
): Promise<{ page: Page; blocks: ResolvedPageBlock[]; notice: TranslationNotice | null }> => {
  if (ctx.locale === DEFAULT_LOCALE) return { page, blocks, notice: null }
  return translateTree({ page, blocks, notice: NOTICE }, mapPageView, translatorFor(ctx))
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
  const translations = await translatorFor({ locale } as ContentContext)(Object.values(UI_STRINGS))
  return uiStringsFrom((english) => translations.get(english) ?? english)
})

/** A site's menus in the request's language (Phase 7 PR 2b). English as it is. */
export const translateNavigation = async (
  ctx: ContentContext,
  nav: Navigation,
): Promise<Navigation> =>
  ctx.locale === DEFAULT_LOCALE ? nav : translateTree(nav, mapNavigation, translatorFor(ctx))
