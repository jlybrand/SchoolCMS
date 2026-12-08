import { getPayload } from 'payload'

import config from '@payload-config'

import { DEFAULT_LOCALE } from '@/lib/locales'
import { engineFromEnv } from '@/lib/translation/engine'
import { translateAll } from '@/lib/translation/translate'
import { mapPageBlocks, mapPageHead, translateTree, type TextFn } from '@/lib/translation/tree'

import { payloadTranslationStore } from './translation-store'
import type { ContentContext, Page, ResolvedPageBlock } from './types'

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
  page: { ...view.page, title: fn(view.page.title) },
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
