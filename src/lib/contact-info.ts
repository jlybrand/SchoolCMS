import { toEmailHref, toPhoneHref, toStateCode, toZipCode } from './contact'

/**
 * A site's contact information (Jason, 2026-12-15) — phone, fax, email, address, office hours — in one
 * record a site (`contact-info`), changed through a form and approved by the district.
 *
 * PURE, shared by the form's fields and its send button.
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
