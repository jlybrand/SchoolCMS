import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import type { AuthUser } from '@/access/types'
import { getDocumentSentences } from '@/content/translation-screen'
import { LOCALE_NAMES, TIER_1_LOCALES } from '@/lib/locales'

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
 * District only (`08` §9). A school manager is sent home; corrections refuse them independently.
 */
const searchValue = (value: unknown): string | null =>
  typeof value === 'string'
    ? value
    : Array.isArray(value) && typeof value[0] === 'string'
      ? value[0]
      : null

export const TranslationsView = async ({ initPageResult, searchParams }: AdminViewServerProps) => {
  const { req } = initPageResult
  if (!isDistrictAdmin(req.user as AuthUser | null)) redirect('/admin')

  const collection = searchValue(searchParams?.collection) === 'posts' ? 'posts' : 'pages'
  const id = searchValue(searchParams?.id)
  const requested = searchValue(searchParams?.locale)
  const locale = requested && TIER_1_LOCALES.includes(requested) ? requested : TIER_1_LOCALES[0]!
  const href = (code: string) =>
    `/admin/translations?collection=${collection}&id=${encodeURIComponent(id ?? '')}&locale=${code}`

  const found = id ? await getDocumentSentences({ collection, id }, locale) : null
  const language = LOCALE_NAMES[locale] ?? locale

  return (
    <Gutter>
      <div className={styles.view} id="translations">
        <h1 className={styles.title}>
          Translations{found ? <span className={styles.of}>: {found.title}</span> : null}
        </h1>
        {found === null ? (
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
            <table className={styles.table}>
              <caption className={styles.caption}>
                Each sentence of this {collection === 'posts' ? 'post' : 'page'}, in English and in{' '}
                {language}. Highlighted words are formatted or a link.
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
                {found.sentences.map((row) => (
                  <SentenceRow key={row.key} language={language} locale={locale} row={row} />
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </Gutter>
  )
}
