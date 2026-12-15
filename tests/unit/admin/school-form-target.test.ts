import { describe, expect, it } from 'vitest'

import { schoolFormTarget } from '@/admin/SchoolPlane/school-form-target'

/**
 * A school task form ("Update administrators", Jason, 2026-12-11; "Update state report card",
 * 2026-12-15): where the task takes someone. A manager whose site has the form on goes to their school's list — made first, empty,
 * if it has none. Everyone else goes somewhere that makes sense for them; nobody is shown a form
 * their site has not turned on.
 */
describe('schoolFormTarget', () => {
  const manager = { district: false, school: '7', formOn: true }

  it('a manager with the form on: their school’s list', () => {
    expect(schoolFormTarget('administrators', { ...manager, recordId: '42' })).toEqual({
      go: '/admin/collections/school-leaders/42',
    })
  })

  it('…and when the school has none yet: make it, then open it', () => {
    expect(schoolFormTarget('administrators', { ...manager, recordId: null })).toEqual({
      create: '7',
    })
  })

  it('a manager whose site has the form off, or who has no school: home', () => {
    expect(
      schoolFormTarget('administrators', { ...manager, formOn: false, recordId: '42' }),
    ).toEqual({
      go: '/admin',
    })
    expect(
      schoolFormTarget('administrators', { ...manager, school: null, recordId: null }),
    ).toEqual({
      go: '/admin',
    })
  })

  it('the district: "Which site?", as the side menu asks', () => {
    expect(
      schoolFormTarget('administrators', {
        district: true,
        school: null,
        formOn: false,
        recordId: null,
      }),
    ).toEqual({ go: '/admin/choose-site?for=leaders' })
  })

  it('each form opens its own record, and its own "Which site?"', () => {
    expect(schoolFormTarget('reportCard', { ...manager, recordId: '9' })).toEqual({
      go: '/admin/collections/report-cards/9',
    })
    expect(
      schoolFormTarget('reportCard', {
        district: true,
        school: null,
        formOn: false,
        recordId: null,
      }),
    ).toEqual({ go: '/admin/choose-site?for=reportCards' })
  })

  it('a form with many records opens its own screen (Jason, 2026-12-15: SIC meetings)', () => {
    expect(schoolFormTarget('sicMeetings', { ...manager, recordId: null })).toEqual({
      go: '/admin/sic-meetings',
    })
    expect(
      schoolFormTarget('sicMeetings', {
        district: true,
        school: null,
        formOn: false,
        recordId: null,
      }),
    ).toEqual({ go: '/admin/sic-meetings' })
  })
})
