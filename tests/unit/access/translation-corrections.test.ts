import { describe, expect, it } from 'vitest'

import { createCorrection } from '@/collections/TranslationOverrides'

/**
 * Making a correction (Phase 7; Jason, 2026-12-09): the district does, from the Translations
 * screen. "Translations" sits under Administration beside Users, and its card offers no "Create
 * new": Payload asks whether one may be created WITHOUT a record to make (the card, the create
 * view) and with one on a real save — only the second is a correction.
 */

const req = (role: string | null) =>
  ({ req: { user: role ? { id: 1, roles: [role] } : null } }) as never

describe('createCorrection', () => {
  it('the district, saving a correction: yes', () => {
    expect(
      createCorrection({ ...(req('district-admin') as object), data: { text: 'x' } } as never),
    ).toBe(true)
  })

  it('the district, with nothing to save (a "Create new" button): no', () => {
    expect(createCorrection(req('district-admin'))).toBe(false)
  })

  it.each([['school-manager'], ['system-sync'], [null]])('%s: never', (role) => {
    expect(createCorrection({ ...(req(role) as object), data: { text: 'x' } } as never)).toBe(false)
  })
})
