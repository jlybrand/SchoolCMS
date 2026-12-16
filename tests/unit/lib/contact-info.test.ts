import { describe, expect, it } from 'vitest'

import {
  CONTACT_MESSAGES,
  contactProblem,
  hasContactDetails,
  NEEDS_CONTACT,
} from '@/lib/contact-info'

/**
 * A site's contact information (Jason, 2026-12-15): phone, fax, email, address and office hours, in
 * a form of their own.
 */
describe('contactProblem — what stops a send, in words', () => {
  const good = {
    street: '1101 Boone Hill Road',
    city: 'Summerville',
    state: 'SC',
    zip: '29483',
    phone: '843-873-6460',
    fax: '843-821-3989',
    email: 'office@example.org',
    officeHours: 'Monday–Friday, 8:30 AM – 4:00 PM',
  }

  it('nothing, when every detail given is one', () => {
    expect(contactProblem(good)).toBeNull()
    expect(contactProblem({ phone: '(843) 555-0100' })).toBeNull()
  })

  it.each([
    ['phone', 'call the office'],
    ['fax', '12'],
    ['email', 'office at example'],
    ['state', 'S1'],
    ['zip', '2948'],
  ] as const)('a %s that is not one, by its own sentence', (field, value) => {
    expect(contactProblem({ ...good, [field]: value })).toBe(CONTACT_MESSAGES[field])
  })

  it('nothing filled in at all', () => {
    for (const values of [{}, null, { phone: ' ', officeHours: '' }])
      expect(contactProblem(values)).toBe(NEEDS_CONTACT)
  })
})

describe('hasContactDetails', () => {
  it('any detail at all', () => {
    expect(hasContactDetails({ fax: '843-821-3989' })).toBe(true)
    expect(hasContactDetails({ tenant: 3, _status: 'draft' })).toBe(false)
  })
})
