import { inPayloadFrame } from '@/admin/frame'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { AllSettings } from '@/admin/Administration/AllSettings'
import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { getDocumentSentences, getSiteSentences } from '@/content/translation-screen'
import { LOCALE_NAMES, TIER_1_LOCALES } from '@/lib/locales'

import { ReviewControls } from './ReviewControls'
import { SentenceRow } from './SentenceRow'
import styles from './Translations.module.css'

/**
 * "TRANSLATIONS" for one page or post (Phase 7 PR 3; Jason, 2026-12-08) at
 * `/admin/translations?collection=pages&id=12&locale=es` — every sentence visitors read, the English
 * beside what they get in that language: the district's correction, the machine's translation, or
 * nothing yet.
 *
 * Each row corrects in the usual text editor (Jason, 2026-12-09; `SentenceRow`, `CorrectionEditor`).
 * The pipeline's tags never show: formatted and linked words are marked instead (`readableParts`).
 * The notice is the site's own sentence and is not listed (Jason, 2026-12-09).
 *
 * With no page or post chosen, "Site words and menus" (PR 3b): the site's own words, the notice and
 * every site's menu labels (`getSiteSentences`), with a search box over the English.
 *
 * District only (`08` §9). A school manager is sent home; corrections refuse them independently.
 */
const searchValue = (value: unknown): string | null =>
  typeof value === 'string'
    ? value
    : Array.isArray(value) && typeof value[0] === 'string'
      ? value[0]
      : null

export const TranslationsView = async (props: AdminViewServerProps) => {
  const { initPageResult, searchParams } = props
  const { req } = initPageResult
  if (!isDistrictAdmin(req.user as AuthUser | null)) redirect('/admin')

  const collection = searchValue(searchParams?.collection) === 'posts' ? 'posts' : 'pages'
  const id = searchValue(searchParams?.id)
  const query = searchValue(searchParams?.q)
  const requested = searchValue(searchParams?.locale)
  const locale = requested && TIER_1_LOCALES.includes(requested) ? requested : TIER_1_LOCALES[0]!
  const language = LOCALE_NAMES[locale] ?? locale

  /** One page or post — or, with none chosen, "Site words and menus" (PR 3b). */
  const forDocument = id !== null && id !== ''
  const found = forDocument ? await getDocumentSentences({ collection, id }, locale) : null
  const rows = forDocument ? (found?.sentences ?? null) : await getSiteSentences(locale, query)
  const href = (code: string) => {
    const params = new URLSearchParams(
      forDocument
        ? { collection, id, locale: code }
        : { locale: code, ...(query ? { q: query } : {}) },
    )
    return `/admin/translations?${params.toString()}`
  }

  // In Payload's frame — the side menu and top bar — as Languages is (Jason, 2026-12-09).
  return inPayloadFrame(
    props,
    <Gutter>
      <div className={styles.view} id="translations">
        <AllSettings />
        <h1 className={styles.title}>
          Translations
          <span className={styles.of}>
            : {forDocument ? (found?.title ?? 'not on the website') : 'Site words and menus'}
          </span>
        </h1>
        {forDocument ? (
          <p>
            <Link href={`/admin/translations?locale=${locale}`}>Site words and menus</Link> — the
            words every page shares, and every menu.
          </p>
        ) : (
          <>
            <p>
              The site&rsquo;s own words — buttons, labels, the translation notice — and every
              site&rsquo;s menus. Correcting one corrects it on every site. Names the translations
              leave in English are in{' '}
              <Link href="/admin/collections/glossary-terms">Words to keep in English</Link>.
            </p>
            <form action="/admin/translations" className={styles.search} method="get" role="search">
              <input name="locale" type="hidden" value={locale} />
              <label htmlFor="translations-q">Find English words</label>
              <input defaultValue={query ?? ''} id="translations-q" name="q" type="search" />
              <button className="btn btn--style-secondary btn--size-small" type="submit">
                Find
              </button>
            </form>
          </>
        )}
        {rows === null ? (
          <p>
            Open this from a page or post that is on the website. A draft has nothing translated
            yet.
          </p>
        ) : (
          <>
            <nav aria-label="Language" className={styles.languages}>
              <ul>
                {TIER_1_LOCALES.map((code) => (
                  <li key={code}>
                    <Link
                      aria-current={code === locale ? 'page' : undefined}
                      href={href(code)}
                      hrefLang={code}
                      lang={code}
                    >
                      {LOCALE_NAMES[code] ?? code}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            {/* The review hold, for a flagged page or post (Phase 7 PR 4). */}
            {forDocument && found?.review.flagged && id ? (
              <ReviewControls
                check={found.review.check}
                docCollection={collection}
                docId={id}
                language={language}
                locale={locale}
              />
            ) : null}
            {rows.length === 0 ? (
              <p role="status">Nothing matches “{query}”.</p>
            ) : (
              <table className={styles.table}>
                <caption className={styles.caption}>
                  {forDocument
                    ? `Each sentence of this ${collection === 'posts' ? 'post' : 'page'}, in English and in ${language}.`
                    : `The site's own words and the menus, in English and in ${language}.`}{' '}
                  Highlighted words are formatted or a link.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">English</th>
                    <th scope="col">{language}</th>
                    <th scope="col">From</th>
                    <th scope="col">
                      <span className={styles.hidden}>Correct</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <SentenceRow key={row.key} language={language} locale={locale} row={row} />
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>
    </Gutter>,
  )
}
