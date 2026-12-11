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
import {
  getGlossary,
  mapPageView,
  mapPostView,
  NOTICE,
  translatorFor,
  viewContentKey,
} from './translate'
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
): Promise<{
  title: string
  tenantId: string
  /** What "Mark as checked" stores: the shared `viewContentKey` of the published view. */
  contentKey: string
  /** Flagged "Requires Translation Review", and this language's check if there is one (PR 4). */
  review: { flagged: boolean; check: ReviewCheck | null }
  sentences: SentenceRow[]
} | null> => {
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
  let key: string
  let flagged: boolean
  if (doc.collection === 'pages') {
    const path = await getPagePathById(ctx, doc.id)
    const page = path === null ? null : await getPageByPath(ctx, path)
    if (!page) return null
    const blocks = await resolvePageBlocks(ctx, page.layout, {
      serverUrl: process.env.NEXT_PUBLIC_SERVER_URL ?? '',
    })
    mapPageView({ page, blocks, notice: NOTICE }, record)
    key = await viewContentKey({ page, blocks, notice: NOTICE }, mapPageView)
    mapPageHead(page, record)
    title = page.title
    flagged = page.requiresTranslationReview
  } else {
    const post = typeof row.slug === 'string' ? await getPostBySlug(ctx, row.slug) : null
    if (!post) return null
    mapPostView({ post, notice: NOTICE }, record)
    key = await viewContentKey({ post, notice: NOTICE }, mapPostView)
    title = post.title
    flagged = post.requiresTranslationReview === true
  }

  // The notice is the site's own sentence, not this document's (Jason, 2026-12-09: not listed here).
  const notice = new Set([NOTICE.text, NOTICE.linkLabel])
  return {
    title,
    tenantId: tenant.id,
    contentKey: key,
    review: { flagged, check: await reviewCheck(doc, locale, key) },
    sentences: await rowsTranslated(
      texts.filter((text) => !notice.has(text.trim())),
      { tenant, locale },
    ),
  }
}

/**
 * Rows with every sentence translated: one not translated yet is asked for now. A page held until
 * it is checked (PR 4) is shown in English, so nothing would ever translate it — the person
 * checking it would find nothing to check. The public page is untouched.
 */
const rowsTranslated = async (texts: readonly string[], ctx: ContentContext) => {
  const rows = await rowsFor(texts, ctx.locale)
  const missing = rows.filter((row) => row.machine === null && row.correction === null)
  if (missing.length === 0 || ctx.locale === DEFAULT_LOCALE) return rows
  await translatorFor(ctx)(missing.map((row) => row.source))
  return rowsFor(texts, ctx.locale)
}

/** A language's check (PR 4): who, when, and whether it still covers what is shown. */
export type ReviewCheck = { id: string; by: string; at: string; current: boolean }

const reviewCheck = async (
  doc: { collection: 'pages' | 'posts'; id: string },
  locale: string,
  key: string,
): Promise<ReviewCheck | null> => {
  const payload = await getPayload({ config })
  const { docs } = await payload.find({
    collection: 'translation-verifications',
    where: {
      and: [
        { docCollection: { equals: doc.collection } },
        { docId: { equals: doc.id } },
        { locale: { equals: locale } },
      ],
    },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const found = docs[0]
  if (!found) return null
  const by = found.verifiedBy as { email?: unknown; name?: unknown } | number | null | undefined
  return {
    id: String(found.id),
    by:
      typeof by === 'object' && by !== null
        ? String((typeof by.name === 'string' && by.name) || by.email || 'Someone')
        : 'Someone',
    at: String(found.verifiedAt ?? ''),
    current: found.contentKey === key,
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
 * own words (`UI_STRINGS`), the translation notice, every site's menu labels, and the alerts'
 * words (PR 5), once each (a label is one translation for every site that uses it), A to Z by the
 * English. `query` keeps those whose English holds it, case ignored.
 */
export const getSiteSentences = async (
  locale: string,
  query: string | null,
): Promise<SentenceRow[]> => {
  const payload = await getPayload({ config })
  const [{ docs }, alerts] = await Promise.all([
    payload.find({
      collection: 'navigation',
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { primary: true, utility: true, footer: true, join: true },
    }),
    // The alerts' words (PR 5): those showing now and those still to come, so a message can be
    // corrected before it goes up; not ended ones.
    payload.find({
      collection: 'alerts',
      where: {
        or: [{ endAt: { exists: false } }, { endAt: { greater_than: new Date().toISOString() } }],
      },
      pagination: false,
      depth: 0,
      overrideAccess: true,
      select: { text: true, linkUrl: true, linkLabel: true },
    }),
  ])
  const alertWords = alerts.docs.flatMap((doc) => [
    typeof doc.text === 'string' ? doc.text : '',
    // A label is shown only with a link (`getAlerts`).
    doc.linkUrl && typeof doc.linkLabel === 'string' ? doc.linkLabel.trim() : '',
  ])
  const labels = docs.flatMap((doc) =>
    (['primary', 'utility', 'footer', 'join'] as const).flatMap((menu) =>
      (Array.isArray(doc[menu]) ? doc[menu] : []).map((link) =>
        typeof (link as { label?: unknown }).label === 'string'
          ? (link as { label: string }).label
          : '',
      ),
    ),
  )
  const texts = [
    ...Object.values(UI_STRINGS),
    NOTICE.text,
    NOTICE.linkLabel,
    ...labels,
    ...alertWords,
  ]
  const wanted = query?.trim().toLowerCase() ?? ''
  const matching =
    wanted === '' ? texts : texts.filter((text) => text.toLowerCase().includes(wanted))
  // A-to-Z by the English (Jason, 2026-12-09), case ignored, numbers in number order.
  return (await rowsFor(matching, locale)).sort((a, b) =>
    a.source.localeCompare(b.source, 'en', { sensitivity: 'base', numeric: true }),
  )
}
