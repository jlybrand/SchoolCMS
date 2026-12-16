import { toEmailHref, toPhoneHref, toSocialHref, toStateCode, toZipCode } from '@/lib/contact'
import { DEFAULT_LOCALE } from '@/lib/locales'

import { toImageAsset } from './image-asset'

import type {
  ContactBlock,
  ContactLink,
  HeaderContent,
  SiteSettings,
  SocialLink,
  SocialPlatform,
} from './types'

/**
 * Payload `settings` row -> DD2 site settings (`03` §5, `02` §11).
 *
 * PURE, and in its own file for the reason `menus.ts` is: `settings.ts` imports the Payload
 * config to run the query.
 *
 * Takes `unknown` and never throws. Settings render on every page of a tenant, so a
 * malformed value costs that value and its neighbours render — and every destination is
 * checked HERE as well as by its field validator, which only tells the editor.
 */

type Row = Record<string, unknown>

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const str = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

/** The closed list, and what each is called. The collection's options are built from this. */
export const SOCIAL_PLATFORMS: Readonly<Record<SocialPlatform, string>> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'X',
  youtube: 'YouTube',
  linkedin: 'LinkedIn',
  // The district's family messaging (Jason, 2026-12-10).
  parentsquare: 'ParentSquare',
}

const isPlatform = (value: unknown): value is SocialPlatform =>
  typeof value === 'string' && Object.hasOwn(SOCIAL_PLATFORMS, value)

const toContactLink = (
  value: unknown,
  toHref: (value: unknown) => string | null,
): ContactLink | null => {
  const text = str(value)
  const href = toHref(text)
  return text === null || href === null ? null : { text, href }
}

const toSocial = (value: unknown): SocialLink[] => {
  if (!Array.isArray(value)) return []

  const links: SocialLink[] = []

  value.forEach((row, index) => {
    if (!isRow(row) || !isPlatform(row.platform)) return

    const href = toSocialHref(row.url)
    if (href === null) return

    links.push({
      id: str(row.id) ?? `social-${index}`,
      platform: row.platform,
      label: SOCIAL_PLATFORMS[row.platform],
      href,
    })
  })

  return links
}

/**
 * The address lines (Jason, 2026-11-18: street, city, state and zip as their own fields): the
 * street, then "City, ST 12345", each line only what it has.
 */
const toAddress = (contact: Row): string[] => {
  const street = str(contact.street)
  const city = str(contact.city)
  const state = toStateCode(contact.state)
  const zip = toZipCode(contact.zip)

  const place = [city, [state, zip].filter((part) => part !== null).join(' ')]
    .filter((part) => part !== null && part !== '')
    .join(', ')
  return [street, place].filter((line): line is string => line !== null && line !== '')
}

/** A fax number shown as typed — but only one a phone could dial (`toPhoneHref`). */
const toFax = (value: unknown): string | null => {
  const text = str(value)
  return text !== null && toPhoneHref(text) !== null ? text : null
}

/** The footer's contact block, from a `contact-info` record; empty for a site with none. */
export const toContactBlock = (value: unknown): ContactBlock => {
  const contact: Row = isRow(value) ? value : {}
  return {
    address: toAddress(contact),
    phone: toContactLink(contact.phone, toPhoneHref),
    fax: toFax(contact.fax),
    email: toContactLink(contact.email, toEmailHref),
  }
}

export const toSiteSettings = (doc: unknown): SiteSettings => {
  const row: Row = isRow(doc) ? doc : {}

  return {
    siteTitle: str(row.siteTitle),
    // Not on this row: `getSettings` puts the site's own record here (Jason, 2026-12-15).
    contact: toContactBlock(null),
    social: toSocial(row.socialLinks),
    defaultDescription: str(row.defaultDescription),
    // English only, until languages are handled another way (Jason, 2026-11-18). The row's old
    // `enabledLocales` checkboxes are no longer read; `toEnabledLocales` waits for Phase 7.
    enabledLocales: [DEFAULT_LOCALE],
    logo: toImageAsset(row.logo),
    secondaryLogo: toImageAsset(row.secondaryLogo),
    primaryThumbnail: toImageAsset(row.primaryThumbnail),
    secondaryThumbnail: toImageAsset(row.secondaryThumbnail),
    header: toHeaderContent(row.header),
  }
}

/** The header's second line (Jason, 2026-12-10): trimmed, and linking only when there is one. */
const toHeaderContent = (value: unknown): HeaderContent => {
  const header: Row = isRow(value) ? value : {}
  const secondLine = str(header.secondLine)
  return {
    secondLine,
    secondLineToDistrict: secondLine !== null && header.secondLineToDistrict === true,
  }
}
