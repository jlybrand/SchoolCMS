import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { Container } from '@/components/Container'
import { Heading, PAGE_TITLE_LEVEL } from '@/components/Heading'
import { Link } from '@/components/Link'
import { SearchForm } from '@/components/SearchForm'
import { SearchResults } from '@/components/SearchResults'
import { Stack } from '@/components/Stack'
import { searchSite } from '@/content/search'
import { getTranslationNotice, getUiStrings, translateSearchResults } from '@/content/translate'
import { TranslationNotice } from '@/components/TranslationNotice'
import { DEFAULT_LOCALE } from '@/lib/locales'
import { fillUi } from '@/lib/ui-strings'
import type { SearchScope } from '@/content/types'
import { tenantTag } from '@/lib/cache-tags'
import { localizedPath } from '@/lib/locales'
import { parseSearchParams, SEARCH_PATH, searchHref } from '@/lib/search'
import { buildPageMetadata, indexingAllowed } from '@/lib/seo'

import { resolveSite, SiteFrame, type SiteParams } from '../site'

import styles from './search.module.css'

/**
 * `/search?q=…` — the site's search results (Jason, 2026-11-16; Phase 6 D).
 *
 * A school searches ITS OWN SITE by default, the district site EVERYTHING; either can switch,
 * by a link that keeps the words. The results come from `searchSite` (the content layer, which
 * scopes the query); this page lays them out.
 *
 * DYNAMIC — it reads the query, so it is rendered per request, never cached — and `noindex`: a
 * results page is not a page for a search engine to list.
 *
 * THE OUTLINE: "Search" is the page's `h1`; each result's title an `h2`. Two search landmarks sit
 * on this page (the header's and this one), named apart.
 */

type Props = {
  params: Promise<SiteParams>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

const defaultScopeFor = (type: 'district' | 'school'): SearchScope =>
  type === 'district' ? 'all' : 'site'

/** The same search in English, its words kept — for a language turned off (Phase 7 PR 6). */
const englishSearchPath = async (searchParams: Props['searchParams']): Promise<string> => {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const one of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      query.append(key, one)
    }
  }
  const tail = query.toString()
  return tail === '' ? '/search' : `/search?${tail}`
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const site = await resolveSite(await params, await englishSearchPath(searchParams))
  if (!site) return {}
  const metadata = buildPageMetadata({
    tenant: { name: site.siteName, hostname: site.tenant.hostname },
    page: {
      title: (await getUiStrings(site.ctx.locale)).search,
      path: SEARCH_PATH,
      body: [],
      seo: { title: null, description: null },
    },
    locale: site.ctx.locale,
    locales: site.settings.enabledLocales,
    indexable: indexingAllowed(process.env),
    defaultDescription: site.settings.defaultDescription,
    defaultImage: site.settings.primaryThumbnail,
  })
  return { ...metadata, robots: { index: false, follow: true } }
}

export default async function SearchPage({ params, searchParams }: Props) {
  const site = await resolveSite(await params, await englishSearchPath(searchParams))
  if (!site) notFound()

  const locale = site.ctx.locale
  const defaultScope = defaultScopeFor(site.tenant.type)
  const request = parseSearchParams(await searchParams, defaultScope)
  const searched = await searchSite(site.ctx, request)
  /**
   * In the visitor's language (Phase 7 PR 2c): the page's words, each result's title and place.
   * Search itself looks in the English (Jason, 2026-12-08, option 1), and a translated page says so;
   * the snippets show the English that matched.
   */
  const [results, notice, words] = await Promise.all([
    translateSearchResults(site.ctx, searched.results),
    getTranslationNotice(site.ctx),
    getUiStrings(locale),
  ])
  const found = { ...searched, results }
  const translated = locale !== DEFAULT_LOCALE
  const everywhere = request.scope === 'all'
  /** One whole sentence per case, so a language orders it its own way; its plural rules choose. */
  const countLine = (query: string) => {
    const values = { query, site: site.siteName, count: found.total }
    if (found.total === 0)
      return fillUi(everywhere ? words.noResultsAll : words.noResultsSite, values)
    const one = new Intl.PluralRules(locale).select(found.total) === 'one'
    const template = everywhere
      ? one
        ? words.resultsAllOne
        : words.resultsAllMany
      : one
        ? words.resultsSiteOne
        : words.resultsSiteMany
    return fillUi(template, values)
  }

  const href = (over: Partial<typeof request>) =>
    searchHref({ ...request, page: 1, ...over }, locale, defaultScope)
  const otherScope: SearchScope = request.scope === 'all' ? 'site' : 'all'
  const otherScopeLabel =
    otherScope === 'all'
      ? words.searchAllSites
      : fillUi(words.searchOnlySite, { site: site.siteName })

  return (
    <SiteFrame site={site} currentPath={SEARCH_PATH} cacheTags={tenantTag(site.tenant.id)}>
      <Container>
        <Stack space="lg">
          {notice ? (
            <TranslationNotice
              englishHref={SEARCH_PATH}
              linkLabel={notice.linkLabel}
              text={notice.text}
            />
          ) : null}
          <Heading level={PAGE_TITLE_LEVEL}>{words.search}</Heading>
          <SearchForm
            action={localizedPath(SEARCH_PATH, locale)}
            id="page-search"
            label={
              everywhere
                ? words.searchAllSites
                : fillUi(words.searchOneSite, { site: site.siteName })
            }
            landmark={words.searchAgain}
            query={request.query}
            scope={request.scope === defaultScope ? null : request.scope}
            showLabel
          />

          {translated ? <p>{words.searchInEnglish}</p> : null}
          {request.query === null ? (
            <p>{words.searchHint}</p>
          ) : (
            <>
              <div className={styles.summary}>
                <p className={styles.count}>{countLine(request.query)}</p>
                <p>
                  <Link href={href({ scope: otherScope })}>{otherScopeLabel}</Link>
                </p>
              </div>

              {found.results.length > 0 ? (
                <SearchResults
                  level={2}
                  results={found.results}
                  start={(found.page - 1) * 10 + 1}
                  {...(translated ? { snippetLang: DEFAULT_LOCALE } : {})}
                />
              ) : null}

              {found.pageCount > 1 ? (
                <nav aria-label={words.searchResultPages} className={styles.pages}>
                  {found.page > 1 ? (
                    <Link href={href({ page: found.page - 1 })}>{words.previousPage}</Link>
                  ) : null}
                  <span>
                    {fillUi(words.pageOfPages, { page: found.page, pages: found.pageCount })}
                  </span>
                  {found.page < found.pageCount ? (
                    <Link href={href({ page: found.page + 1 })}>{words.nextPage}</Link>
                  ) : null}
                </nav>
              ) : null}
            </>
          )}
        </Stack>
      </Container>
    </SiteFrame>
  )
}
