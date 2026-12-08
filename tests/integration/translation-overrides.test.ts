import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { getUiStrings } from '@/content/translate'
import { translationKey } from '@/lib/translation/translate'
import { UI_STRINGS } from '@/lib/ui-strings'

import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

/**
 * The district's corrections (`translation-overrides`, Phase 7 PR 3; `08` §3, §9): district-only;
 * who corrected and when are the server's, never the request's; one per sentence and language;
 * and the public site uses a correction ahead of anything machine-made — with no engine at all,
 * as here. Precedence itself is unit-tested (`tests/unit/translation/translate.test.ts`).
 */

let payload: Payload
let f: Fixtures

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

let seq = 0
const sentence = () => `Bring a lunch ${Date.now()} ${(seq += 1)}.`
const correction = (source: string, text = 'Traiga almuerzo.') => ({
  sourceHash: translationKey(source),
  locale: 'es',
  source,
  text,
})

describe('who corrects', () => {
  it('the district does; who and when are stamped by the server, not taken from the request', async () => {
    const made = await payload.create({
      collection: 'translation-overrides',
      data: {
        ...correction(sentence()),
        correctedBy: f.managerA.id,
        correctedAt: '2000-01-01T00:00:00.000Z',
      } as never,
      user: f.districtAdmin as never,
      overrideAccess: false,
    })
    const by = made.correctedBy as unknown
    expect(typeof by === 'object' && by !== null ? (by as { id: unknown }).id : by).toBe(
      f.districtAdmin.id,
    )
    expect(new Date(String(made.correctedAt)).getFullYear()).toBeGreaterThan(2020)
  })

  it.each([
    ['a school manager', () => f.managerA],
    ['the sync account', () => f.systemSync],
    ['anonymous', () => undefined],
  ])('%s can neither read nor make one', async (_label, user) => {
    await payload.create({
      collection: 'translation-overrides',
      data: correction(sentence()) as never,
      overrideAccess: true,
    })
    const as = { user: user() as never, overrideAccess: false }
    const read = await payload.find({ collection: 'translation-overrides', ...as }).then(
      (result) => result.docs.length,
      () => 0,
    )
    expect(read).toBe(0)
    await expect(
      payload.create({
        collection: 'translation-overrides',
        data: correction(sentence()) as never,
        ...as,
      }),
    ).rejects.toThrow()
  })
})

describe('one per sentence and language', () => {
  it('a second correction of the same sentence in the same language is refused', async () => {
    const data = correction(sentence())
    await payload.create({
      collection: 'translation-overrides',
      data: data as never,
      overrideAccess: true,
    })
    await expect(
      payload.create({
        collection: 'translation-overrides',
        data: data as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow()
  })
})

describe('the public site uses it', () => {
  it('ahead of the machine — with no engine configured at all', async () => {
    const made = await payload.create({
      collection: 'translation-overrides',
      data: correction(UI_STRINGS.moreNews, 'Más noticias') as never,
      overrideAccess: true,
    })
    try {
      expect((await getUiStrings('es')).moreNews).toBe('Más noticias')
    } finally {
      await payload.delete({
        collection: 'translation-overrides',
        id: made.id,
        overrideAccess: true,
      })
    }
  })
})

describe('a correction keeps every formatted or linked part', () => {
  /** A different sentence each time, so one test's row never collides with another's. */
  const linked = () => `Bring the <t1>permission form</t1> ${Date.now()} ${(seq += 1)}.`

  it('refused when a part is lost — by any route, not only the screen', async () => {
    const source = linked()
    await expect(
      payload.create({
        collection: 'translation-overrides',
        data: { ...correction(source), source, text: 'Traiga el formulario.' } as never,
        user: f.districtAdmin as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('accepted with the part kept, reworded around it', async () => {
    const source = linked()
    const made = await payload.create({
      collection: 'translation-overrides',
      data: {
        ...correction(source),
        source,
        text: 'Traiga el <t1>formulario de permiso</t1>.',
      } as never,
      user: f.districtAdmin as never,
      overrideAccess: false,
    })
    expect(made.text).toBe('Traiga el <t1>formulario de permiso</t1>.')
  })
})
