import { describe, expect, it } from 'vitest'

import { auditEntries } from '@/lib/audit'

/**
 * THE SCHOOL FORMS ARE IN THE ACTIVITY LOG (2026-12-15). Their hook ran from the first one, but the log
 * knew only pages, posts and events, so a sent or approved change to a school's administrators was
 * never written down (`04` §8: every approval-path action on content).
 */
const user = { id: 7, email: 'office@example.org' }

describe('auditEntries — the school task forms', () => {
  it.each(['school-leaders', 'report-cards', 'contact-info', 'meeting-papers'])(
    '%s: sent, then approved, then removed',
    (collection) => {
      const doc = { id: 3, tenant: 5, title: 'A record — School A' }
      const entry = (operation: 'update' | 'delete', previous: object, after: object) =>
        auditEntries({
          collection,
          operation,
          previous: { ...doc, ...previous },
          doc: { ...doc, ...after },
          user,
        })[0]
      expect(entry('update', {}, { _status: 'draft', reviewState: 'submitted' })).toMatchObject({
        action: 'submit',
        documentTitle: 'A record — School A',
        tenant: '5',
        actor: '7',
      })
      expect(entry('update', { reviewState: 'submitted' }, { _status: 'published' })).toMatchObject(
        { action: 'approve' },
      )
      expect(entry('delete', {}, {})).toMatchObject({ action: 'delete' })
    },
  )
})

describe('auditEntries — a meeting’s date, which skips approval', () => {
  const on = (date: string, day = '') => ({
    id: 4,
    tenant: 5,
    date,
    title: day && `SIC meeting, ${day}`,
  })
  const log = (operation: 'create' | 'update' | 'delete', previous: object | null, doc: object) =>
    auditEntries({
      collection: 'meetings',
      operation,
      previous: previous as never,
      doc: doc as never,
      user,
    })

  it('added, moved and removed, each by its day', () => {
    const jan = on('2027-01-06T12:00:00.000Z', 'January 6, 2027')
    expect(log('create', null, jan)).toMatchObject([
      { action: 'publish', documentTitle: 'SIC meeting, January 6, 2027', tenant: '5' },
    ])
    expect(log('update', jan, on('2027-01-13T12:00:00.000Z'))).toMatchObject([
      { action: 'publish', summary: 'Moved from January 6, 2027 to January 13, 2027' },
    ])
    expect(log('update', jan, jan)).toEqual([])
    expect(log('delete', null, jan)).toMatchObject([{ action: 'delete' }])
  })
})
