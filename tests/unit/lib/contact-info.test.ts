import { describe, expect, it } from 'vitest'

import {
  CONTACT_MESSAGES,
  contactFromSettings,
  contactProblem,
  hasContactDetails,
  NEEDS_CONTACT,
} from '@/lib/contact-info'

/**
 * A site's contact information (Jason, 2026-12-15): phone, fax, email, address and office hours, in
 * a form of their own — moved out of Site settings, so they are kept in one place.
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

describe('contactFromSettings — the one-time move', () => {
  it('each detail, from where Site settings kept it', () => {
    expect(
      contactFromSettings({
        contact: {
          street: ' 1 Alpha Road ',
          city: 'Summerville',
          state: 'SC',
          zip: '29483',
          phone: '(843) 555-0100',
          fax: null,
          email: '',
          address: 'the old one box',
        },
        schoolCard: { officeHours: 'Monday–Friday\n8 to 4' },
      }),
    ).toEqual({
      street: '1 Alpha Road',
      city: 'Summerville',
      state: 'SC',
      zip: '29483',
      phone: '(843) 555-0100',
      officeHours: 'Monday–Friday\n8 to 4',
    })
  })

  it('a row from before the address was split: its first line the street, the rest read as a place', () => {
    expect(
      contactFromSettings({ contact: { address: '1 Alpha Road\nSummerville, SC 29483' } }),
    ).toEqual({ street: '1 Alpha Road', city: 'Summerville', state: 'SC', zip: '29483' })
    // A place it cannot read is kept whole rather than lost.
    expect(
      contactFromSettings({ contact: { address: 'Suite 4\nBehind the gym\nSummerville' } }),
    ).toEqual({ street: 'Suite 4, Behind the gym, Summerville' })
  })

  it('nothing to move is nothing', () => {
    for (const row of [null, undefined, {}, { contact: null }, { contact: { phone: '  ' } }])
      expect(contactFromSettings(row)).toEqual({})
  })
})

describe('hasContactDetails', () => {
  it('any detail at all', () => {
    expect(hasContactDetails({ fax: '843-821-3989' })).toBe(true)
    expect(hasContactDetails({ tenant: 3, _status: 'draft' })).toBe(false)
  })
})
