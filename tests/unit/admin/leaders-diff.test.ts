import { describe, expect, it } from 'vitest'

import { diffLeaders } from '@/admin/Approvals/page-diff'
import { LEADER_TITLES, leaderTitle, leadersListTitle, titlesOffered } from '@/lib/school-leaders'

/**
 * A school's administrators in the approval queue (Jason, 2026-12-11). Approve stays one click from
 * the diff (`04` §4.2), so each person reads as one plain line — their title, their name, and what
 * happened — the same lines a page's sections use. Matched by each row's id, so an edit reads as an
 * edit and a move as a move.
 */

const person = (
  id: string,
  name: string,
  title: string = 'assistant-principal',
  extra: Record<string, unknown> = {},
) => ({ id, name, title, ...extra })

describe('leaderTitle — a partly fixed list (Jason, 2026-12-11)', () => {
  it('Principal and Assistant principal from the list; anything else as typed under Other', () => {
    expect(LEADER_TITLES.map((t) => t.value)).toEqual([
      'principal',
      'assistant-principal',
      'superintendent',
      'other',
    ])
    expect(leaderTitle({ title: 'superintendent' })).toBe('Superintendent')
    expect(leaderTitle({ title: 'principal' })).toBe('Principal')
    expect(leaderTitle({ title: 'assistant-principal' })).toBe('Assistant principal')
    expect(leaderTitle({ title: 'other', otherTitle: '  Dean of students ' })).toBe(
      'Dean of students',
    )
  })

  it('a school manager is not offered Superintendent, unless the row already says so', () => {
    const values = (district: boolean, current?: unknown) =>
      titlesOffered(LEADER_TITLES, { district, current }).map((t) => t.value)
    expect(values(true)).toContain('superintendent')
    expect(values(false)).toEqual(['principal', 'assistant-principal', 'other'])
    expect(values(false, 'superintendent')).toContain('superintendent')
  })

  it('Other with nothing typed, or no title at all, has none', () => {
    expect(leaderTitle({ title: 'other', otherTitle: ' ' })).toBeNull()
    expect(leaderTitle({})).toBeNull()
    expect(leaderTitle({ title: 'mayor' })).toBeNull()
  })
})

describe('diffLeaders', () => {
  it('a first list: everyone added, in order', () => {
    const diff = diffLeaders(null, {
      leaders: [person('a', 'Ana Ruiz', 'principal'), person('b', 'Tom Lee')],
    })
    expect(diff.isNew).toBe(true)
    expect(diff.sections?.changes).toEqual([
      { change: 'added', kind: 'Principal', summary: 'Ana Ruiz', where: null, words: null },
      {
        change: 'added',
        kind: 'Assistant principal',
        summary: 'Tom Lee',
        where: null,
        words: null,
      },
    ])
  })

  it('nothing changed: no lines', () => {
    const live = { leaders: [person('a', 'Ana Ruiz', 'principal')] }
    expect(diffLeaders(live, structuredClone(live)).sections).toBeUndefined()
  })

  it('added, removed, moved — each person once', () => {
    const live = {
      leaders: [
        person('a', 'Ana Ruiz', 'principal'),
        person('b', 'Tom Lee'),
        person('c', 'Kim Wu'),
      ],
    }
    const proposed = {
      leaders: [person('a', 'Ana Ruiz', 'principal'), person('c', 'Kim Wu'), person('d', 'Sam Oh')],
    }
    const changes = diffLeaders(live, proposed).sections?.changes
    expect(changes?.map((c) => [c.change, c.summary])).toEqual([
      ['removed', 'Tom Lee'],
      ['added', 'Sam Oh'],
    ])
    const moved = diffLeaders(live, {
      leaders: [
        person('c', 'Kim Wu'),
        person('a', 'Ana Ruiz', 'principal'),
        person('b', 'Tom Lee'),
      ],
    }).sections?.changes
    expect(moved?.map((c) => [c.change, c.summary])).toEqual([['moved', 'Kim Wu']])
  })

  it('a change says what changed, in words', () => {
    const live = { leaders: [person('b', 'Tom Lee', 'assistant-principal', { photo: 4 })] }
    const proposed = {
      leaders: [
        person('b', 'Tom Lee', 'other', {
          otherTitle: 'Dean of students',
          photo: 9,
          email: 'tl@x.org',
        }),
      ],
    }
    expect(diffLeaders(live, proposed).sections?.changes).toEqual([
      {
        change: 'changed',
        kind: 'Dean of students',
        summary: 'Tom Lee — title, photo, email',
        where: null,
        words: null,
      },
    ])
  })

  it('survives junk rows', () => {
    expect(
      diffLeaders({ leaders: 'x' }, { leaders: [null, 3, person('a', 'Ana')] }).sections?.changes,
    ).toHaveLength(1)
  })
})

describe('leadersListTitle — the form’s heading (Jason, 2026-12-11: not the list’s number)', () => {
  it('names the list and its school', () => {
    expect(leadersListTitle('Summerville High School')).toBe(
      'Administrators — Summerville High School',
    )
  })

  it('without a school name: just the list', () => {
    expect(leadersListTitle(null)).toBe('Administrators')
    expect(leadersListTitle('  ')).toBe('Administrators')
  })
})
