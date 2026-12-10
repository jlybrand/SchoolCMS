import { ui } from '@/lib/request-ui'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { Link } from '@/components/Link'
import { MenuList } from '@/components/MenuList'
import { SearchForm } from '@/components/SearchForm'
import type { ImageAsset, Locale, MenuLink } from '@/content/types'
import { localizedPath } from '@/lib/locales'
import { SEARCH_PATH } from '@/lib/search'

import { PhoneMenu } from './PhoneMenu'
import { SearchDialog, SearchOpener } from './SearchDialog'
import styles from './SiteHeader.module.css'

/**
 * The site header — the banner landmark (`03` §5, `07` §3), in the Bold Plus design (2026-12-10).
 *
 * THE SITE NAME IS A LINK, NOT A HEADING. The page title is each page's only `h1`
 * (`PAGE_TITLE_LEVEL`); a site name in an `h1` would put the same heading at the top of every
 * page's outline and push the one that differs to second place.
 *
 * ON A WIDE SCREEN: the name (and logo, and the optional second line) at inline-start; the main
 * menu as pills; then the quick links, the languages and the search icon. ON A PHONE: the header
 * stays at the top of the screen with the name and, at its end, a hamburger with a small search
 * icon under it (Jason, 2026-12-10); the hamburger opens the same menu, quick links and languages
 * below (`PhoneMenu`). One copy of each
 * link either way. The search icon opens the search box over the page (`SearchDialog`).
 *
 * DOM ORDER IS THE VISUAL ORDER for each layout: name, then (phone) the hamburger and the search
 * icon under it, then the panel — menu, quick links, languages, and (wide) search. Nothing is reordered with `order` or
 * positioned out of flow, so a keyboard user tabs through what a sighted user sees (1.3.2,
 * 2.4.3); the phone's and the wide screen's search buttons are two, each shown only where it
 * sits in order.
 *
 * Takes menus as props and fetches nothing — `src/components/` may not import the Payload SDK
 * (CLAUDE.md rule 1). The page template resolves them through `src/content/navigation`.
 */
export type SiteHeaderProps = {
  /** The tenant's name. Links to the front page in the current locale. */
  readonly siteName: string
  /**
   * The site's primary logo (Jason, 2026-11-18; its Site settings), beside the name in the same
   * link. Its alt is EMPTY here: the name right beside it already names the link, and the
   * library's alt ("Dakota District 2") would be read twice.
   */
  readonly logo?: ImageAsset | null
  /**
   * A smaller line under the name (Jason, 2026-12-10; Site settings → Header), linking to the
   * district's site when `href` is given. Null: the name stands on one line.
   */
  readonly secondLine?: { readonly text: string; readonly href: string | null } | null
  readonly primary: readonly MenuLink[]
  readonly utility: readonly MenuLink[]
  /** The unprefixed path of the page being rendered — see `MenuList`. */
  readonly currentPath: string
  readonly locale: Locale
  /**
   * The languages this site offers. REQUIRED rather than defaulted, because a forgotten prop
   * would silently hide the switcher — and the failure this platform accepts is offering too
   * many languages, never too few (`08` §10).
   */
  readonly locales: readonly Locale[]
  /** Landmark names. Props because they are visitor-facing text (`08` §4). */
  readonly primaryLabel?: string
  readonly utilityLabel?: string
}

const SEARCH_DIALOG = 'site-search-dialog'

export const SiteHeader = ({
  siteName,
  logo = null,
  secondLine = null,
  primary,
  utility,
  currentPath,
  locale,
  locales,
  primaryLabel = ui().mainMenu,
  utilityLabel = ui().quickLinks,
}: SiteHeaderProps) => (
  <header className={styles.header}>
    <div className={`dd2-wide ${styles.bar}`}>
      <div className={styles.brand}>
        <Link href={localizedPath('/', locale)}>
          {/* A span for the layout: the design system's `Link` takes no `className`. */}
          <span className={styles.home}>
            {logo ? (
              // A library image of any size, held to the header's height: next/image is not used
              // in the design system, which fetches and optimises nothing (`src/components/`).
              // eslint-disable-next-line @next/next/no-img-element
              <img
                alt=""
                className={styles.logo}
                src={logo.src}
                {...(logo.srcSet ? { srcSet: logo.srcSet, sizes: '160px' } : {})}
                {...(logo.width ? { width: logo.width } : {})}
                {...(logo.height ? { height: logo.height } : {})}
              />
            ) : null}
            <span className={styles.name}>{siteName}</span>
          </span>
        </Link>
        {secondLine ? (
          <span className={styles.secondLine}>
            {secondLine.href ? (
              <Link href={secondLine.href}>{secondLine.text}</Link>
            ) : (
              secondLine.text
            )}
          </span>
        ) : null}
      </div>
      <PhoneMenu
        beside={
          <SearchOpener dialogId={SEARCH_DIALOG} label={ui().searchThisSite} placement="phone" />
        }
        closeLabel={ui().close}
        openLabel={ui().menu}
      >
        <MenuList
          currentPath={currentPath}
          label={primaryLabel}
          links={primary}
          locale={locale}
          variant="pills"
        />
        <div className={styles.tools}>
          <MenuList
            currentPath={currentPath}
            label={utilityLabel}
            links={utility}
            locale={locale}
            variant="quick"
          />
          <LanguageSwitcher currentPath={currentPath} locale={locale} locales={locales} />
          <SearchOpener dialogId={SEARCH_DIALOG} label={ui().searchThisSite} placement="desktop" />
        </div>
      </PhoneMenu>
    </div>
    {/* The search box, over the page (Jason, 2026-12-10): a GET form to the results page. */}
    <SearchDialog closeLabel={ui().close} id={SEARCH_DIALOG} title={ui().searchThisSite}>
      <SearchForm
        action={localizedPath(SEARCH_PATH, locale)}
        autoFocus
        fullWidth
        id="site-search"
        landmark={ui().siteSearch}
      />
    </SearchDialog>
  </header>
)
