import { describe, expect, it } from 'vitest'

import { splitSchoolName } from '@/lib/school-name'

/**
 * ON A PHONE, a school's name in two lines (Jason, 2026-12-11): the place on one, the level —
 * "Elementary School", "Middle School", "High School" — on the next. Only a name that ENDS in a
 * level splits; anything else stays whole.
 */
describe('splitSchoolName', () => {
  it.each([
    ['Summerville High School', 'Summerville', 'High School'],
    ['Alston Middle School', 'Alston', 'Middle School'],
    ['Beech Hill Elementary School', 'Beech Hill', 'Elementary School'],
    ['School B Elementary', 'School B', 'Elementary'],
    ['Ashley Ridge high school', 'Ashley Ridge', 'high school'],
  ])('%s → %s / %s', (name, place, level) => {
    expect(splitSchoolName(name)).toEqual({ place, level })
  })

  it.each([
    'Givhans School of Discovery',
    'Dorchester School District Two',
    'DDTwo',
    'High School', // nothing left for the first line
    'Highland Park',
  ])('%s stays whole', (name) => {
    expect(splitSchoolName(name)).toBeNull()
  })
})
