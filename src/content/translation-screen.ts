import { getPayload } from 'payload'

import config from '@payload-config'

import { DEFAULT_LOCALE } from '@/lib/locales'
import { UI_STRINGS } from '@/lib/ui-strings'
import { translationKey } from '@/lib/translation/translate'
import { mapPageHead, type TextFn } from '@/lib/translation/tree'

import { getPageByPath, getPagePathById } from './pages'
import { getPostBySlug } from './posts'
import { resolvePageBlocks } from './resolve-blocks'
import { listActiveTenants } from './tenants'
import { getGlossary, mapPageView, mapPostView, NOTICE } from './translate'
import { payloadTranslationStore } from './translation-store'
import type { ContentContext } from './types'

/**
 * The "Translations" screen's data (Phase 7 PR 3). Its own module, apart from `./translate.ts`:
 * it loads pages and posts, and the page loaders reach `./translate.ts` themselves ("All day").
 *
 * ============================================================================
 * THIS FILE IS ON THE PAYLOAD SIDE OF THE BOUNDARY.
 * ============================================================================
 */

/**
 * ONE SENTENCE ON THE "TRANSLATIONS" SCREEN (Phase 7 PR 3; Jason, 2026-12-08): the English as the
 * pipeline carries it, its key, and what a visitor gets in `locale` — the district's correction if
 * there is one, else the machine's stored translation, else nothing yet.
 */
export type SentenceRow = {
  key: string
  source: string
  /** The correction's id, to change or remove it; null when there is none. */
  correctionId: string | null
  correction: string | null
  machine: string | null
}

/**
 * Every sentence a page or post shows a visitor, in order, once each — collected by the same walk
 * `translatePage` / `translatePost` uses, from the PUBLISHED version as the public route loads it,
 * so the list cannot differ from what visitors read. Null when it is not published.
 */
export const getDocumentSentences = async (
  doc: { collection: 'pages' | 'posts'; id: string },
  locale: string,
): Promise<{ title: string; sentences: SentenceRow[] } | null> => {
  const payload = await getPayload({ config })
  const row = (await payload
    .findByID({ collection: doc.collection, id: doc.id, depth: 0, overrideAccess: true })
    .catch(() => null)) as { tenant?: unknown; slug?: unknown } | null
  if (!row) return null
  const tenantId =
    typeof row.tenant === 'object' ? (row.tenant as { id?: unknown })?.id : row.tenant
  const tenant = (await listActiveTenants()).find((t) => t.id === String(tenantId))
  if (!tenant) return null
  const ctx: ContentContext = { tenant, locale: DEFAULT_LOCALE }

  const texts: string[] = []
  const record: TextFn = (source) => (texts.push(source), source)
  let title: string
  if (doc.collection === 'pages') {
    const path = await getPagePathById(ctx, doc.id)
    const page = path === null ? null : await getPageByPath(ctx, path)
    if (!page) return null
    const blocks = await resolvePageBlocks(ctx, page.layout, {
      serverUrl: process.env.NEXT_PUBLIC_SERVER_URL ?? '',
    })
    mapPageView({ page, blocks, notice: NOTICE }, record)
    mapPageHead(page, record)
    title = page.title
  } else {
    const post = typeof row.slug === 'string' ? await getPostBySlug(ctx, row.slug) : null
    if (!post) return null
    mapPostView({ post, notice: NOTICE }, record)
    title = post.title
  }

  // The notice is the site's own sentence, not this document's (Jason, 2026-12-09: not listed here).
  const notice = new Set([NOTICE.text, NOTICE.linkLabel])
  return {
    title,
    sentences: await rowsFor(
      texts.filter((text) => !notice.has(text.trim())),
      locale,
    ),
  }
}

/**
 * Sentences to rows, once each by key, in the order given: each with its correction (and id) and
 * the machine's stored translation in `locale`. Shared by both screens.
 */
const rowsFor = async (texts: readonly string[], locale: string): Promise<SentenceRow[]> => {
  const payload = await getPayload({ config })
  const glossary = await getGlossary()
  const seen = new Set<string>()
  const unique: { key: string; source: string }[] = []
  for (const text of texts) {
    const source = text.trim()
    if (source === '' || !/\p{L}/u.test(source)) continue
    const key = translationKey(source, glossary)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push({ key, source })
  }
  const keys = unique.map((u) => u.key)
  const [corrections, machine] = await Promise.all([
    keys.length === 0
      ? { docs: [] }
      : payload.find({
          collection: 'translation-overrides',
          where: { and: [{ sourceHash: { in: keys } }, { locale: { equals: locale } }] },
          pagination: false,
          depth: 0,
          overrideAccess: true,
          select: { sourceHash: true, text: true },
        }),
    payloadTranslationStore(payload).find(keys, locale),
  ])
  const byKey = new Map(
    corrections.docs.map((doc) => [
      String(doc.sourceHash),
      { id: String(doc.id), text: String(doc.text) },
    ]),
  )
  return unique.map(({ key, source }) => ({
    key,
    source,
    correctionId: byKey.get(key)?.id ?? null,
    correction: byKey.get(key)?.text ?? null,
    machine: machine.get(key) ?? null,
  }))
}

/**
 * "SITE WORDS AND MENUS" (Phase 7 PR 3b; Jason, 2026-12-09) — what no single page owns: the site's
 * own words (`UI_STRINGS`), the translation notice, and every site's menu labels, once each (a
 * label is one translation for every site that uses it), A to Z by the English. `query` keeps
 * those whose English holds it, case ignored.
 */
export const getSiteSentences = async (
  locale: string,
  query: string | null,
): Promise<SentenceRow[]> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'navigation',
    pagination: false,
    depth: 0,
    overrideAccess: true,
    select: { primary: true, utility: true, footer: true },
  })
  const labels = docs.flatMap((doc) =>
    (['primary', 'utility', 'footer'] as const).flatMap((menu) =>
      (Array.isArray(doc[menu]) ? doc[menu] : []).map((link) =>
        typeof (link as { label?: unknown }).label === 'string'
          ? (link as { label: string }).label
          : '',
      ),
    ),
  )
  const texts = [...Object.values(UI_STRINGS), NOTICE.text, NOTICE.linkLabel, ...labels]
  const wanted = query?.trim().toLowerCase() ?? ''
  const matching =
    wanted === '' ? texts : texts.filter((text) => text.toLowerCase().includes(wanted))
  // A-to-Z by the English (Jason, 2026-12-09), case ignored, numbers in number order.
  return (await rowsFor(matching, locale)).sort((a, b) =>
    a.source.localeCompare(b.source, 'en', { sensitivity: 'base', numeric: true }),
  )
}
