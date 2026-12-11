import { describe, expect, it } from 'vitest'

import { updateAdministratorsTarget } from '@/admin/SchoolPlane/update-administrators'

/**
 * "Update administrators" (`/admin/update-administrators`; Jason, 2026-12-11): where the task takes
 * someone. A manager whose site has the form on goes to their school's list — made first, empty,
 * if it has none. Everyone else goes somewhere that makes sense for them; nobody is shown a form
 * their site has not turned on.
 */
describe('updateAdministratorsTarget', () => {
  const manager = { district: false, school: '7', formOn: true }

  it('a manager with the form on: their school’s list', () => {
    expect(updateAdministratorsTarget({ ...manager, listId: '42' })).toEqual({
      go: '/admin/collections/school-leaders/42',
    })
  })

  it('…and when the school has none yet: make it, then open it', () => {
    expect(updateAdministratorsTarget({ ...manager, listId: null })).toEqual({ create: '7' })
  })

  it('a manager whose site has the form off, or who has no school: home', () => {
    expect(updateAdministratorsTarget({ ...manager, formOn: false, listId: '42' })).toEqual({
      go: '/admin',
    })
    expect(updateAdministratorsTarget({ ...manager, school: null, listId: null })).toEqual({
      go: '/admin',
    })
  })

  it('the district: "Which site?", as the side menu asks', () => {
    expect(
      updateAdministratorsTarget({ district: true, school: null, formOn: false, listId: null }),
    ).toEqual({ go: '/admin/choose-site?for=leaders' })
  })
})
