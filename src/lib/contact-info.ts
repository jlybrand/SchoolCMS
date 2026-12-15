import { toEmailHref, toPhoneHref, toStateCode, toZipCode } from './contact'

/**
 * A site's contact information (Jason, 2026-12-15) — phone, fax, email, address, office hours — in one
 * record a site (`contact-info`), changed through a form and approved by the district. Until
 * then these were in Site settings.
 *
 * PURE, shared by the form's fields, its send button and the one-time move.
 */
export const CONTACT_FIELDS = [
  'street',
  'city',
  'state',
  'zip',
  'phone',
  'fax',
  'email',
  'officeHours',
] as const

export type ContactField = (typeof CONTACT_FIELDS)[number]

type Row = Record<string, unknown>

const rowOf = (value: unknown): Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Row) : {}

const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

export const CONTACT_MESSAGES = {
  state: 'Use the two-letter state code, like SC.',
  zip: 'Use five digits for the zip code, like 29483, or ZIP+4, like 29483-1234.',
  phone: 'Use a phone number people can dial, like (843) 555-0100, without an extension.',
  fax: 'Use a fax number like (843) 555-0101.',
  email: 'Use one email address, like office@example.org.',
} as const

export const NEEDS_CONTACT =
  'Fill in at least one of these before sending it, like the phone number.'

const CHECKS: Record<keyof typeof CONTACT_MESSAGES, (value: unknown) => string | null> = {
  state: toStateCode,
  zip: toZipCode,
  phone: toPhoneHref,
  fax: toPhoneHref,
  email: toEmailHref,
}

/** A field's check: empty is fine, and anything else must be one. */
export const validateContactField =
  (field: keyof typeof CONTACT_MESSAGES) =>
  (value: unknown): true | string =>
    str(value) === '' || CHECKS[field](value) !== null ? true : CONTACT_MESSAGES[field]

export const hasContactDetails = (values: unknown): boolean =>
  CONTACT_FIELDS.some((field) => str(rowOf(values)[field]) !== '')

/** What stops the form being sent, in words; null when it may go. */
export const contactProblem = (values: unknown): string | null => {
  if (!hasContactDetails(values)) return NEEDS_CONTACT
  for (const field of Object.keys(CHECKS) as (keyof typeof CONTACT_MESSAGES)[]) {
    const problem = validateContactField(field)(rowOf(values)[field])
    if (problem !== true) return problem
  }
  return null
}

/** "Summerville, SC 29483" — the last line of an address typed in one box. */
const PLACE = /^(.+?),?\s+([A-Za-z]{2})\s+(\d{5}(?:-\d{4})?)$/

const fromOneBox = (address: string): Partial<Record<ContactField, string>> => {
  const lines = address
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
  const place = lines.length > 1 ? PLACE.exec(lines[lines.length - 1]!) : null
  if (!place) return lines.length === 0 ? {} : { street: lines.join(', ') }
  return {
    street: lines.slice(0, -1).join(', '),
    city: place[1]!,
    state: place[2]!.toUpperCase(),
    zip: place[3]!,
  }
}

/**
 * What a site's Site settings held, as the record keeps it; only what is filled in. A row from
 * before the address was split (2026-11-18) has its one box read, and kept whole if it cannot be.
 */
export const contactFromSettings = (settings: unknown): Partial<Record<ContactField, string>> => {
  const contact = rowOf(rowOf(settings).contact)
  const values: Partial<Record<ContactField, string>> = {}
  for (const field of CONTACT_FIELDS) {
    const value =
      field === 'officeHours'
        ? str(rowOf(rowOf(settings).schoolCard).officeHours)
        : str(contact[field])
    if (value !== '') values[field] = value
  }
  const split = values.street || values.city || values.state || values.zip
  return split ? values : { ...fromOneBox(str(contact.address)), ...values }
}
