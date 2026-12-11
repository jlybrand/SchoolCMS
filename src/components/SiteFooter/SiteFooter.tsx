import { fillUi } from '@/lib/ui-strings'
import { ui } from '@/lib/request-ui'
import { Link } from '@/components/Link'
import { MenuList } from '@/components/MenuList'
import type { ContactBlock, ImageAsset, Locale, MenuLink, SocialLink } from '@/content/types'

import styles from './SiteFooter.module.css'
import { SocialIcon } from './SocialIcon'

/**
 * The site footer — the contentinfo landmark (`03` §5, `07` §3), in the Bold Plus design (Jason,
 * 2026-12-10/11): white, its words in the site's color.
 *
 *   - The site's name, and its social accounts as round icons, on one line above a rule.
 *   - "Visit us" (the address) and "Contact us" (phone, fax, email) in one `<address>`.
 *   - "Join us" (registration, careers) and "Resources": the DISTRICT's footer links on every site (Jason, 2026-12-11 — one list the
 *     district keeps; `getNavigation`), a navigation named by its heading.
 *
 * Like `SiteHeader`, it takes everything as props and fetches nothing (CLAUDE.md rule 1).
 */

export type SiteFooterProps = {
  readonly siteName: string
  /**
   * The site's secondary logo (Site settings), beside the name (Jason, 2026-12-11). Its alt is
   * EMPTY: the name right beside it says the same.
   */
  readonly secondaryLogo?: ImageAsset | null
  /** The Resources links — the district's, on every site. */
  readonly links: readonly MenuLink[]
  /** The "Join us" links — registration, careers; the district's, on every site (2026-12-11). */
  readonly join?: readonly MenuLink[]
  readonly contact?: ContactBlock
  readonly social?: readonly SocialLink[]
  /** The unprefixed path of the page being rendered — see `MenuList`. */
  readonly currentPath: string
  readonly locale: Locale
  /** Visitor-facing words — props so the localization pipeline can give them a language (`08` §4). */
  readonly label?: string
  readonly socialLabel?: string
  /** The word before a fax number. */
  readonly faxLabel?: string
}

const NO_CONTACT: ContactBlock = { address: [], phone: null, fax: null, email: null }

const RESOURCES_HEADING = 'site-footer-resources'
const JOIN_HEADING = 'site-footer-join'

export const SiteFooter = ({
  siteName,
  secondaryLogo = null,
  links,
  join = [],
  contact = NO_CONTACT,
  social = [],
  currentPath,
  locale,
  label = ui().resources,
  socialLabel = ui().socialMedia,
  faxLabel = ui().fax,
}: SiteFooterProps) => {
  const hasVisit = contact.address.length > 0
  const hasContact = contact.phone !== null || contact.fax !== null || contact.email !== null

  return (
    <footer className={styles.footer}>
      <div className={`dd2-wide ${styles.inner}`}>
        <div className={styles.top}>
          <p className={styles.siteName}>
            {secondaryLogo ? (
              // A library image of any size, held to a line's height: next/image is not used in
              // the design system, which fetches and optimises nothing (`src/components/`).
              // eslint-disable-next-line @next/next/no-img-element
              <img
                alt=""
                className={styles.logo}
                src={secondaryLogo.src}
                {...(secondaryLogo.srcSet ? { srcSet: secondaryLogo.srcSet, sizes: '160px' } : {})}
                {...(secondaryLogo.width ? { width: secondaryLogo.width } : {})}
                {...(secondaryLogo.height ? { height: secondaryLogo.height } : {})}
              />
            ) : null}
            {siteName}
          </p>
          {social.length > 0 ? (
            <nav aria-label={socialLabel}>
              <ul className={styles.social}>
                {social.map((account) => (
                  <li key={account.id}>
                    {/* An icon only; the link named in words — "DDTwo on Facebook". */}
                    <Link
                      href={account.href}
                      label={fillUi(ui().onSocial, { site: siteName, platform: account.label })}
                    >
                      <span className={styles.socialIcon}>
                        <SocialIcon platform={account.platform} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
        </div>

        <div className={styles.columns}>
          {/*
            `<address>` is contact information for the page's owner, which is exactly this. An
            empty one is not rendered: a site set up this morning has no contact details yet.
            Its two groups are labelled in bold, not headed: a heading may not sit in <address>.
          */}
          {hasVisit || hasContact ? (
            <address className={styles.contact}>
              {hasVisit ? (
                <div className={styles.group}>
                  <strong>{ui().visitUs}</strong>
                  {contact.address.map((line, index) => (
                    // Positional: lines are not reordered, and two may be identical. Each line
                    // isolated in a <bdi>: an English line keeps its numbers in place on an Arabic
                    // page (`08` §7).
                    <span className={styles.line} key={index}>
                      <bdi>{line}</bdi>
                    </span>
                  ))}
                </div>
              ) : null}
              {hasContact ? (
                <div className={styles.group}>
                  <strong>{ui().contactUs}</strong>
                  {/*
                    `dir="ltr"` on each: a phone number is digits and punctuation, which the bidi
                    algorithm reorders on an Arabic page into a number nobody can dial (`08` §6).
                    A direction ATTRIBUTE on content, not a physical CSS property — rule 5 stands.
                  */}
                  {contact.phone ? (
                    <span className={styles.line} dir="ltr">
                      <Link href={contact.phone.href}>{contact.phone.text}</Link>
                    </span>
                  ) : null}
                  {/*
                    A fax number is text, not a link (Jason, 2026-11-18): nothing dials a fax from
                    a web page. Only its digits are held left-to-right; the label follows the page.
                  */}
                  {contact.fax ? (
                    <span className={styles.line}>
                      {faxLabel}: <span dir="ltr">{contact.fax}</span>
                    </span>
                  ) : null}
                  {contact.email ? (
                    <span className={styles.line} dir="ltr">
                      <Link href={contact.email.href}>{contact.email.text}</Link>
                    </span>
                  ) : null}
                </div>
              ) : null}
            </address>
          ) : null}

          {join.length > 0 ? (
            <div className={styles.join}>
              <MenuList
                currentPath={currentPath}
                heading={{ id: JOIN_HEADING, className: styles.heading }}
                label={ui().joinUs}
                links={join}
                locale={locale}
                variant="resources"
              />
            </div>
          ) : null}

          <div className={styles.resources}>
            <MenuList
              currentPath={currentPath}
              heading={{ id: RESOURCES_HEADING, className: styles.heading }}
              label={label}
              links={links}
              locale={locale}
              variant="resources"
            />
          </div>
        </div>
      </div>
    </footer>
  )
}
