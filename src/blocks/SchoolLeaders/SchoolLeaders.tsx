import { Mail } from 'lucide-react'

import { ui } from '@/lib/request-ui'
import type { HeadingLevel } from '@/components/Heading'
import { Link } from '@/components/Link'
import { Section } from '@/components/Section'
import { VisuallyHidden } from '@/components/VisuallyHidden'
import type { EmailDisplay, ResolvedSchoolLeadersBlock, SchoolLeader } from '@/content/types'

import styles from './SchoolLeaders.module.css'

/**
 * A school's administrators on a page (Jason, 2026-12-11) — its own APPROVED list, kept up to date
 * through "Update administrators". District only (`src/access/school-layout.ts`).
 *
 * HANDED ITS PEOPLE, never fetching them: `resolvePageBlocks` read the list (CLAUDE.md rule 1).
 *
 * THE PRINCIPAL SLIGHTLY LARGER (Jason, 2026-12-11): featured cards sit in their own row above the
 * rest, with a bigger photo and name. People are list items, not headings, as in a staff list —
 * the outline keeps the block's one heading. Each photo is described by the person's name.
 *
 * Nothing to show, nothing rendered: the resolve pass drops an empty list; this agrees.
 *
 * THE EMAIL, AS THE BLOCK SAYS (Jason, 2026-12-14): the full address; a link on the person's name;
 * or an email icon. A name or an icon alone would not say where it goes, so both are named
 * "Email <name>" for a screen reader — the visible name stays inside that (2.5.3).
 */
export type SchoolLeadersProps = {
  readonly block: ResolvedSchoolLeadersBlock
  readonly baseLevel: HeadingLevel
}

type CardProps = {
  readonly person: SchoolLeader
  readonly emailDisplay: EmailDisplay
  readonly emailLabel: string
}

const Card = ({ person, emailDisplay, emailLabel }: CardProps) => {
  const email = person.email
  return (
    <li className={styles.card} data-featured={person.featured || undefined}>
      {person.photo ? (
        // A library image, sized by its srcSet: the design system fetches and optimises nothing.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt={person.photo.alt}
          className={styles.photo}
          decoding="async"
          sizes={person.featured ? '14rem' : '11.25rem'}
          src={person.photo.src}
          srcSet={person.photo.srcSet}
          {...(person.photo.width ? { width: person.photo.width } : {})}
          {...(person.photo.height ? { height: person.photo.height } : {})}
        />
      ) : null}
      <p className={styles.name}>
        {email && emailDisplay === 'name' ? (
          <Link href={email.href}>
            <VisuallyHidden>{emailLabel} </VisuallyHidden>
            {person.name}
          </Link>
        ) : (
          person.name
        )}
      </p>
      {person.title ? <p className={styles.title}>{person.title}</p> : null}
      {email && emailDisplay === 'address' ? (
        <p className={styles.email}>
          <Link href={email.href}>{email.text}</Link>
        </p>
      ) : null}
      {email && emailDisplay === 'icon' ? (
        <p className={styles.email}>
          <a className={styles.iconLink} href={email.href}>
            <Mail aria-hidden="true" className={styles.icon} focusable="false" />
            <VisuallyHidden>
              {emailLabel} {person.name}
            </VisuallyHidden>
          </a>
        </p>
      ) : null}
    </li>
  )
}

export const SchoolLeaders = ({ block, baseLevel }: SchoolLeadersProps) => {
  if (block.leaders.length === 0) return null
  // Visitor-facing words in the page's language (Phase 7 PR 2b), as the staff list does.
  const emailLabel = ui().email
  const card = (person: SchoolLeader) => (
    <Card
      emailDisplay={block.emailDisplay}
      emailLabel={emailLabel}
      key={person.id}
      person={person}
    />
  )
  const featured = block.leaders.filter((p) => p.featured)
  const others = block.leaders.filter((p) => !p.featured)

  const people = (
    <div className={styles.people}>
      {featured.length > 0 ? (
        <ul className={styles.list} data-row="featured">
          {featured.map(card)}
        </ul>
      ) : null}
      {others.length > 0 ? <ul className={styles.list}>{others.map(card)}</ul> : null}
    </div>
  )

  // As wide as a four-across staff list, so the two line up (Jason, 2026-12-14).
  return (
    <div className={styles.block}>
      {block.heading === null ? (
        people
      ) : (
        <Section heading={block.heading} headingId={`${block.id}-heading`} level={baseLevel}>
          {people}
        </Section>
      )}
    </div>
  )
}
