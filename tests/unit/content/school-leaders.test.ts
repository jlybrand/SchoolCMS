import { describe, expect, it } from 'vitest'

import { toSchoolLeaders } from '@/content/school-leaders-mapper'
import type { ImageAsset } from '@/content/types'

/**
 * A school's administrators as its page shows them (Jason, 2026-12-11) — from the APPROVED list,
 * in its order. The principal's card is slightly larger (`featured`). Each photo is described by
 * the person's name (Jason, 2026-12-11), whatever the library's alt says.
 *
 * Pure, and handed `unknown`: a malformed row costs that person, never the section.
 */

const photo: ImageAsset = { src: '/a.jpg', srcSet: '', width: 400, height: 400, alt: 'IMG_2041' }
const photos = new Map([['9', photo]])

describe('toSchoolLeaders', () => {
  it('each person in order: name, title, photo described by their name, email; the principal featured', () => {
    expect(
      toSchoolLeaders(
        {
          leaders: [
            { id: 'a', name: 'Ana Ruiz', title: 'principal', photo: 9, email: 'ana@ddtwo.org' },
            { id: 'b', name: ' Tom Lee ', title: 'assistant-principal' },
            { id: 'c', name: 'Kim Wu', title: 'other', otherTitle: 'Dean of students' },
          ],
        },
        photos,
      ),
    ).toEqual([
      {
        id: 'a',
        name: 'Ana Ruiz',
        title: 'Principal',
        photo: { ...photo, alt: 'Ana Ruiz' },
        email: { text: 'ana@ddtwo.org', href: 'mailto:ana@ddtwo.org' },
        featured: true,
      },
      {
        id: 'b',
        name: 'Tom Lee',
        title: 'Assistant principal',
        photo: null,
        email: null,
        featured: false,
      },
      {
        id: 'c',
        name: 'Kim Wu',
        title: 'Dean of students',
        photo: null,
        email: null,
        featured: false,
      },
    ])
  })

  it('a photo gone from the library, or an unusable email, is left off — the person stays', () => {
    const [ana] = toSchoolLeaders(
      {
        leaders: [
          { id: 'a', name: 'Ana Ruiz', title: 'principal', photo: 404, email: 'not an email' },
        ],
      },
      photos,
    )
    expect(ana?.photo).toBeNull()
    expect(ana?.email).toBeNull()
  })

  it('drops a row with no name, and survives junk', () => {
    expect(toSchoolLeaders({ leaders: [{ title: 'principal' }, null, 'x'] }, photos)).toEqual([])
    expect(toSchoolLeaders(null, photos)).toEqual([])
  })

  it('the photo ids it needs, to read them in one go', async () => {
    const { leaderPhotoIds } = await import('@/content/school-leaders-mapper')
    expect(
      leaderPhotoIds({
        leaders: [{ name: 'A', photo: 9 }, { name: 'B', photo: { id: 12 } }, { name: 'C' }],
      }),
    ).toEqual(['9', '12'])
  })

  it('features the one who leads THIS site: the superintendent on the district’s, the principal on a school’s', () => {
    const doc = {
      leaders: [
        { name: 'Ana Ruiz', title: 'principal' },
        { name: 'Robin Vale', title: 'superintendent' },
      ],
    }
    const featured = (type: 'school' | 'district') =>
      toSchoolLeaders(doc, photos, type)
        .filter((p) => p.featured)
        .map((p) => [p.name, p.title])
    expect(featured('district')).toEqual([['Robin Vale', 'Superintendent']])
    expect(featured('school')).toEqual([['Ana Ruiz', 'Principal']])
  })
})
