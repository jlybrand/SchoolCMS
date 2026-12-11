import { describe, expect, it } from 'vitest'

import {
  PUBLIC_LEADERS_CONSTRAINT,
  schoolLeadersCreateAccess,
  schoolLeadersDeleteAccess,
  schoolLeadersReadAccess,
  schoolLeadersReadVersionsAccess,
  schoolLeadersUpdateAccess,
} from '@/access/school-leaders'
import type { AuthUser } from '@/access/types'

/**
 * Access for `school-leaders` — a school's administrators, one list per school (Jason,
 * 2026-12-11: the first school task form). The rules are `posts`' (tests/unit/access/posts.test.ts):
 * reads are QUERY CONSTRAINTS for any scoped user, and a `school-manager` cannot publish BY ANY
 * ROUTE (CLAUDE.md rule 3) — a change to the list goes through approval. Deleting the list itself
 * is the district's: a school removes PEOPLE from it, which is an update.
 */

const args = (user: AuthUser | null, extra: Record<string, unknown> = {}) =>
  ({ req: { user }, ...extra }) as never

const districtAdmin: AuthUser = { id: 'u1', roles: ['district-admin'], tenants: [] }
const managerA: AuthUser = { id: 'u2', roles: ['school-manager'], tenants: [{ tenant: 'A' }] }
const managerNoTenant: AuthUser = { id: 'u4', roles: ['school-manager'], tenants: [] }
const systemSync: AuthUser = { id: 'u5', roles: ['system-sync'], tenants: [{ tenant: 'A' }] }

describe('schoolLeadersReadAccess', () => {
  it('district: everything', () => {
    expect(schoolLeadersReadAccess(args(districtAdmin))).toBe(true)
  })

  it('school manager: a constraint to their school — NEVER true', () => {
    expect(schoolLeadersReadAccess(args(managerA))).toEqual({ tenant: { in: ['A'] } })
  })

  it('denies a manager with no school, and system-sync', () => {
    expect(schoolLeadersReadAccess(args(managerNoTenant))).toBe(false)
    expect(schoolLeadersReadAccess(args(systemSync))).toBe(false)
  })

  it('anonymous: published lists only', () => {
    expect(schoolLeadersReadAccess(args(null))).toEqual(PUBLIC_LEADERS_CONSTRAINT)
    expect(PUBLIC_LEADERS_CONSTRAINT).toEqual({ _status: { equals: 'published' } })
  })
})

describe('schoolLeadersCreateAccess', () => {
  it('district: yes, published or not', () => {
    expect(schoolLeadersCreateAccess(args(districtAdmin, { data: { tenant: 'A' } }))).toBe(true)
    expect(
      schoolLeadersCreateAccess(
        args(districtAdmin, { data: { tenant: 'A', _status: 'published' } }),
      ),
    ).toBe(true)
  })

  it('school manager: their own school, as a draft', () => {
    expect(schoolLeadersCreateAccess(args(managerA, { data: { tenant: 'A' } }))).toBe(true)
    expect(schoolLeadersCreateAccess(args(managerA, { data: { tenant: 'B' } }))).toBe(false)
  })

  it('school manager: NEVER published — not even their own school', () => {
    expect(
      schoolLeadersCreateAccess(args(managerA, { data: { tenant: 'A', _status: 'published' } })),
    ).toBe(false)
  })

  it('answers Payload’s empty "may you create?" for a manager with a school, and no one else', () => {
    expect(schoolLeadersCreateAccess(args(managerA, { data: undefined }))).toBe(true)
    expect(schoolLeadersCreateAccess(args(managerNoTenant, { data: undefined }))).toBe(false)
    // A real create that names no school is refused.
    expect(schoolLeadersCreateAccess(args(managerA, { data: { leaders: [] } }))).toBe(false)
  })

  it('anonymous and system-sync: no', () => {
    expect(schoolLeadersCreateAccess(args(null, { data: { tenant: 'A' } }))).toBe(false)
    expect(schoolLeadersCreateAccess(args(systemSync, { data: { tenant: 'A' } }))).toBe(false)
  })
})

describe('schoolLeadersUpdateAccess', () => {
  it('district: yes', () => {
    expect(schoolLeadersUpdateAccess(args(districtAdmin, { data: {} }))).toBe(true)
  })

  it('school manager: a constraint to their school — NEVER true', () => {
    expect(schoolLeadersUpdateAccess(args(managerA, { data: { leaders: [] } }))).toEqual({
      tenant: { in: ['A'] },
    })
  })

  it('school manager: a publishing write is refused outright', () => {
    expect(schoolLeadersUpdateAccess(args(managerA, { data: { _status: 'published' } }))).toBe(
      false,
    )
  })

  it('anonymous, no school, system-sync: no', () => {
    expect(schoolLeadersUpdateAccess(args(null, { data: {} }))).toBe(false)
    expect(schoolLeadersUpdateAccess(args(managerNoTenant, { data: {} }))).toBe(false)
    expect(schoolLeadersUpdateAccess(args(systemSync, { data: {} }))).toBe(false)
  })
})

describe('schoolLeadersDeleteAccess and version history', () => {
  it('only the district deletes the list', () => {
    expect(schoolLeadersDeleteAccess(args(districtAdmin))).toBe(true)
    expect(schoolLeadersDeleteAccess(args(managerA))).toBe(false)
    expect(schoolLeadersDeleteAccess(args(null))).toBe(false)
  })

  it('only the district reads the version history', () => {
    expect(schoolLeadersReadVersionsAccess(args(districtAdmin))).toBe(true)
    expect(schoolLeadersReadVersionsAccess(args(managerA))).toBe(false)
  })
})
