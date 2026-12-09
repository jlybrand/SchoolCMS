import type { Payload } from 'payload'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

import { getServedLocales } from '@/content/settings'
import { getUiStrings } from '@/content/translate'
import { LANGUAGES_LOCKED } from '@/lib/languages'
import { localeFieldName, TIER_1_LOCALES } from '@/lib/locales'
import { UI_STRINGS } from '@/lib/ui-strings'

import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

/**
 * THE DISTRICT'S LANGUAGES (Phase 7 PR 6; Jason, 2026-12-09, option A): one list for every site,
 * district only, LOCKED until a translation engine is connected, and every change in the activity
 * log. The rules themselves are unit-tested (`tests/unit/languages.test.ts`).
 */

let payload: Payload
let f: Fixtures
const engineBefore = process.env.TRANSLATION_ENGINE

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

const withEngine = (on: boolean) => {
  if (on) process.env.TRANSLATION_ENGINE = 'fake'
  else delete process.env.TRANSLATION_ENGINE
}

const allOff = Object.fromEntries(TIER_1_LOCALES.map((l) => [localeFieldName(l), false]))

afterEach(async () => {
  withEngine(true)
  await payload.updateGlobal({ slug: 'languages', data: allOff, overrideAccess: true })
  if (engineBefore === undefined) delete process.env.TRANSLATION_ENGINE
  else process.env.TRANSLATION_ENGINE = engineBefore
})

describe('who turns languages on', () => {
  it('the district does, and every site serves them', async () => {
    withEngine(true)
    await payload.updateGlobal({
      slug: 'languages',
      data: { es: true, ar: true },
      user: f.districtAdmin as never,
      overrideAccess: false,
    })
    expect(await getServedLocales()).toEqual(['en', 'es', 'ar'])
  })

  it.each([
    ['a school manager', () => f.managerA],
    ['the sync account', () => f.systemSync],
    ['anonymous', () => undefined],
  ])('%s can neither read nor change the list', async (_label, user) => {
    withEngine(true)
    await expect(
      payload.updateGlobal({
        slug: 'languages',
        data: { es: true },
        user: user() as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.findGlobal({ slug: 'languages', user: user() as never, overrideAccess: false }),
    ).rejects.toThrow()
    expect(await getServedLocales()).toEqual(['en'])
  })
})

describe('the lock', () => {
  it('with no engine, turning a language on is refused, saying why', async () => {
    withEngine(false)
    const refused = await payload
      .updateGlobal({
        slug: 'languages',
        data: { ar: true },
        user: f.districtAdmin as never,
        overrideAccess: false,
      })
      .then(
        () => null,
        (err: { data?: { errors?: unknown } }) => err.data?.errors,
      )
    // Under the box that was ticked.
    expect(refused).toEqual([{ path: 'ar', message: LANGUAGES_LOCKED }])
    expect(await getServedLocales()).toEqual(['en'])
  })

  it('turned on, then the engine goes: every site is English again', async () => {
    withEngine(true)
    await payload.updateGlobal({ slug: 'languages', data: { es: true }, overrideAccess: true })
    expect(await getServedLocales()).toEqual(['en', 'es'])
    withEngine(false)
    expect(await getServedLocales()).toEqual(['en'])
    // …and nothing is translated for it.
    expect((await getUiStrings('es')).moreNews).toBe(UI_STRINGS.moreNews)
  })

  it('turning them off is always allowed, engine or not', async () => {
    withEngine(true)
    await payload.updateGlobal({ slug: 'languages', data: { es: true }, overrideAccess: true })
    withEngine(false)
    await payload.updateGlobal({
      slug: 'languages',
      data: { es: false },
      user: f.districtAdmin as never,
      overrideAccess: false,
    })
    withEngine(true)
    expect(await getServedLocales()).toEqual(['en'])
  })
})

describe('the activity log', () => {
  it('records who turned what on and off, for no one site', async () => {
    withEngine(true)
    const since = new Date().toISOString()
    await payload.updateGlobal({
      slug: 'languages',
      data: { ko: true },
      user: f.districtAdmin as never,
      overrideAccess: false,
    })
    await payload.updateGlobal({
      slug: 'languages',
      data: { ko: false, pt: true },
      user: f.districtAdmin as never,
      overrideAccess: false,
    })
    const { docs } = await payload.find({
      collection: 'audit-events',
      where: {
        and: [{ action: { equals: 'languages-change' } }, { createdAt: { greater_than: since } }],
      },
      sort: 'createdAt',
      overrideAccess: true,
      depth: 0,
    })
    expect(docs.map((d) => d.summary)).toEqual([
      'Turned on Korean.',
      'Turned on Portuguese. Turned off Korean.',
    ])
    expect(docs[0]).toMatchObject({ tenant: null, actor: f.districtAdmin.id })
  })
})
