import { ui } from '@/lib/request-ui'
import { LanguageSwitcher } from '@/components/LanguageSwitcher'
import { Link } from '@/components/Link'
import { MenuList } from '@/components/MenuList'
import { Tiles } from '@/components/Tiles'
import { SearchForm } from '@/components/SearchForm'
import {
  isSchoolsLink,
  type ImageAsset,
  type Locale,
  type MenuLink,
  type QuickLink,
  type QuickTilesBlock,
  type SchoolGroup,
} from '@/content/types'
import { localizedPath } from '@/lib/locales'
import { splitSchoolName } from '@/lib/school-name'
import { SEARCH_PATH } from '@/lib/search'

import { PhoneMenu } from './PhoneMenu'
import { Overlay, SearchOpener } from './Overlay'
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
 * stays at the top of the screen with the name (its level on a second line) and a hamburger
 * (Jason, 2026-12-10/11); the hamburger opens the panel — the second line and the search icon at
 * its top, then the same menu, quick links and languages (`PhoneMenu`). The search icon opens the
 * search box over the page (`Overlay`), and an "Our schools" quick link opens the list of schools
 * the same way (Jason, 2026-12-10).
 *
 * DOM ORDER IS THE VISUAL ORDER for each layout: name, (wide) second line, the hamburger, then the
 * panel — (phone) second line and search, menu, quick links, languages, (wide) search. Nothing is
 * reordered with `order` or positioned out of flow, so a keyboard user tabs through what a sighted
 * user sees (1.3.2, 2.4.3). The second line and the search button each exist twice, one per
 * layout, and CSS shows only the one that sits in order.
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
  readonly utility: readonly QuickLink[]
  /**
   * Every school, by level, for an "Our schools" quick link (Jason, 2026-12-10). Empty — or no such
   * link — and there is no overlay; the link is left out rather than opening an empty list.
   */
  readonly schools?: readonly SchoolGroup[]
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
  /**
   * The home page's Quick tiles (Jason, 2026-12-14), first in the open phone menu on every page;
   * null when the home page has none.
   */
  readonly menuTiles?: QuickTilesBlock | null
}

/**
 * The name, with a school's level on its own line on a phone (Jason, 2026-12-11): "Summerville" /
 * "High School". One text with a space in it, so it reads as one name; CSS does the line break.
 */
const SiteName = ({ name }: { name: string }) => {
  const split = splitSchoolName(name)
  return (
    <span className={styles.name}>
      {split ? (
        <>
          {split.place} <span className={styles.nameLevel}>{split.level}</span>
        </>
      ) : (
        name
      )}
    </span>
  )
}

/** The smaller line under the name — linking to the district when it has an address. */
const SecondLine = ({
  line,
  placement,
}: {
  line: { readonly text: string; readonly href: string | null }
  placement: 'phone' | 'desktop'
}) => (
  <span className={styles.secondLine} data-placement={placement}>
    {line.href ? <Link href={line.href}>{line.text}</Link> : line.text}
  </span>
)

const SEARCH_DIALOG = 'site-search-dialog'
const SCHOOLS_DIALOG = 'our-schools-dialog'

/** Each level's heading, in the visitor's language. */
const levelHeading = (level: SchoolGroup['level']): string =>
  ({
    elementary: ui().elementarySchools,
    middle: ui().middleSchools,
    high: ui().highSchools,
    other: ui().otherSchools,
  })[level]

/**
 * THE LIST OF SCHOOLS (Jason, 2026-12-10; Bold Plus 3b-2): one heading per level, each school a
 * link to its own site. The dialog's title is the quick link's own words, so the button and what
 * it opens say the same thing. Levels are h3 under the dialog's h2.
 */
const SchoolsList = ({ groups }: { groups: readonly SchoolGroup[] }) => (
  <div className={styles.schools}>
    {groups.map((group) => (
      <section aria-labelledby={`${SCHOOLS_DIALOG}-${group.level}`} key={group.level}>
        <h3 className={styles.schoolsLevel} id={`${SCHOOLS_DIALOG}-${group.level}`}>
          {levelHeading(group.level)}
        </h3>
        <ul className={styles.schoolsList}>
          {group.schools.map((school) => (
            <li key={school.id}>
              <Link href={school.href}>{school.name}</Link>
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
)

export const SiteHeader = ({
  siteName,
  logo = null,
  secondLine = null,
  primary,
  utility,
  schools = [],
  currentPath,
  locale,
  locales,
  primaryLabel = ui().mainMenu,
  utilityLabel = ui().quickLinks,
  menuTiles = null,
}: SiteHeaderProps) => {
  const schoolsLink = schools.length > 0 ? (utility.find(isSchoolsLink) ?? null) : null
  return (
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
              <SiteName name={siteName} />
            </span>
          </Link>
          {secondLine ? <SecondLine line={secondLine} placement="desktop" /> : null}
        </div>
        <PhoneMenu closeLabel={ui().close} openLabel={ui().menu}>
          {/*
           * ON A PHONE the second line and the search icon wait at the top of the open menu
           * (Jason, 2026-12-11), so the closed header is the name and the hamburger alone. The
           * wide screen shows its own copies, each where it reads in order; CSS shows one of each.
           */}
          <div className={styles.phoneTop}>
            {secondLine ? <SecondLine line={secondLine} placement="phone" /> : <span />}
            <SearchOpener dialogId={SEARCH_DIALOG} label={ui().searchThisSite} placement="phone" />
          </div>
          {/*
           * The home page's Quick tiles, first in the open menu on every page (Jason, 2026-12-14):
           * two to a row, the icon above the words. PHONES only (below 48rem): from a tablet up the
           * home page shows them itself, so the menu leaves them out.
           */}
          {menuTiles && menuTiles.tiles.length > 0 ? (
            <div className={styles.menuTiles}>
              <Tiles label={menuTiles.heading} tiles={menuTiles.tiles} variant="menu" />
            </div>
          ) : null}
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
              schoolsDialogId={schoolsLink ? SCHOOLS_DIALOG : null}
              variant="quick"
            />
            <LanguageSwitcher currentPath={currentPath} locale={locale} locales={locales} />
            <SearchOpener
              dialogId={SEARCH_DIALOG}
              label={ui().searchThisSite}
              placement="desktop"
            />
          </div>
        </PhoneMenu>
      </div>
      {/* The search box, over the page (Jason, 2026-12-10): a GET form to the results page. */}
      <Overlay closeLabel={ui().close} id={SEARCH_DIALOG} title={ui().searchThisSite}>
        <SearchForm
          action={localizedPath(SEARCH_PATH, locale)}
          autoFocus
          fullWidth
          id="site-search"
          landmark={ui().siteSearch}
        />
      </Overlay>
      {schoolsLink ? (
        <Overlay closeLabel={ui().close} id={SCHOOLS_DIALOG} title={schoolsLink.label}>
          <SchoolsList groups={schools} />
        </Overlay>
      ) : null}
    </header>
  )
}
