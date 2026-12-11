import { describe, expect, it } from 'vitest'

import { groupSchools } from '@/content/school-groups'

/**
 * THE "OUR SCHOOLS" LIST (Jason, 2026-12-10; Bold Plus 3b-2): every school, grouped Elementary /
 * Middle / High, each linking to its own site's front page. The grouping comes from the levels a
 * school serves (`tenants.gradesServed`, already ticked for alerts by level), so a K–8 is listed
 * under both Elementary and Middle.
 *
 * Pure, and handed `unknown`: a malformed row costs that school, never the list.
 */

const row = (
  name: string,
  hostname: string,
  levels: Partial<Record<'elementary' | 'middle' | 'high', boolean>> = {},
  extra: Record<string, unknown> = {},
) => ({ id: hostname, name, hostname, type: 'school', gradesServed: levels, ...extra })

const names = (groups: ReturnType<typeof groupSchools>) =>
  groups.map((group) => [group.level, group.schools.map((school) => school.name)])

describe('groupSchools', () => {
  it('groups Elementary, then Middle, then High, each A to Z', () => {
    const groups = groupSchools(
      [
        row('Summerville High', 'shs.ddtwo.org', { high: true }),
        row('Oakbrook Middle', 'oms.ddtwo.org', { middle: true }),
        row('Beech Hill Elementary', 'bhe.ddtwo.org', { elementary: true }),
        row('Alston Middle', 'ams.ddtwo.org', { middle: true }),
        row('Ashley Ridge High', 'arh.ddtwo.org', { high: true }),
      ],
      'en',
    )
    expect(names(groups)).toEqual([
      ['elementary', ['Beech Hill Elementary']],
      ['middle', ['Alston Middle', 'Oakbrook Middle']],
      ['high', ['Ashley Ridge High', 'Summerville High']],
    ])
  })

  it('lists a school that serves two levels under both', () => {
    const groups = groupSchools(
      [row('Givhans', 'givhans.ddtwo.org', { elementary: true, middle: true })],
      'en',
    )
    expect(names(groups)).toEqual([
      ['elementary', ['Givhans']],
      ['middle', ['Givhans']],
    ])
  })

  it('puts a school with no level ticked under Other, last — never drops it', () => {
    const groups = groupSchools(
      [row('Unsorted', 'u.ddtwo.org'), row('Alston Middle', 'ams.ddtwo.org', { middle: true })],
      'en',
    )
    expect(names(groups)).toEqual([
      ['middle', ['Alston Middle']],
      ['other', ['Unsorted']],
    ])
  })

  it('leaves out the district site and empty levels', () => {
    const groups = groupSchools(
      [
        row('DDTwo', 'ddtwo.org', {}, { type: 'district' }),
        row('Alston Middle', 'ams.ddtwo.org', { middle: true }),
      ],
      'en',
    )
    expect(names(groups)).toEqual([['middle', ['Alston Middle']]])
  })

  it('links each school to its own front page, in the visitor’s language', () => {
    const [group] = groupSchools([row('Alston Middle', 'ams.ddtwo.org', { middle: true })], 'es')
    expect(group?.schools[0]).toEqual({
      id: 'ams.ddtwo.org',
      name: 'Alston Middle',
      href: 'https://ams.ddtwo.org/es',
    })
    const [local] = groupSchools([row('A', 'a.localhost', { middle: true })], 'en')
    expect(local?.schools[0]?.href).toBe('http://a.localhost/')
  })

  it('drops a row with no name or no hostname, and survives junk', () => {
    const groups = groupSchools(
      [null, 'x', row('', 'a.ddtwo.org', { high: true }), row('B', '', { high: true })],
      'en',
    )
    expect(groups).toEqual([])
    expect(groupSchools(undefined, 'en')).toEqual([])
  })
})
