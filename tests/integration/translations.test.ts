import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { payloadTranslationStore } from '@/content/translation-store'
import { fakeEngine } from '@/lib/translation/engine'
import { sourceHash } from '@/lib/translation/source'
import { translateAll } from '@/lib/translation/translate'

import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

/**
 * The `translations` store over Postgres (`08` §4, Phase 7 PR 1): what `translateAll` stores is
 * found again by fingerprint and language; one row per string and language; shared by every site;
 * written only by the server. The pipeline's rules are unit-tested
 * (`tests/unit/translation/translate.test.ts`); this proves the store and its access.
 */

let payload: Payload
let f: Fixtures

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

let seq = 0
/** A string no other test or run has stored. */
const unique = (stem: string) => `${stem} ${Date.now()} ${(seq += 1)}`

describe('the store', () => {
  it('keeps what translateAll stores, and finds it again by fingerprint and language', async () => {
    const store = payloadTranslationStore(payload)
    const text = unique('Upcoming events')

    const first = await translateAll({ texts: [text], locale: 'es', store, engine: fakeEngine })
    expect(first.translations.get(text)).toBe(`[es] ${text}`)
    expect(first.stats.translated).toBe(1)

    const again = await translateAll({ texts: [text], locale: 'es', store, engine: fakeEngine })
    expect(again.stats).toMatchObject({ stored: 1, translated: 0 })

    expect(await store.find([sourceHash(text)], 'ko')).toEqual(new Map())
  })

  it('one row per string and language: a second save keeps the first', async () => {
    const store = payloadTranslationStore(payload)
    const source = unique('Staff directory')
    const row = { sourceHash: sourceHash(source), locale: 'es', source, engine: 'fake' }
    await store.save([{ ...row, text: 'Directorio del personal' }])
    await store.save([{ ...row, text: 'Otra cosa' }])

    const { totalDocs } = await payload.count({
      collection: 'translations',
      where: { sourceHash: { equals: row.sourceHash } },
      overrideAccess: true,
    })
    expect(totalDocs).toBe(1)
    expect((await store.find([row.sourceHash], 'es')).get(row.sourceHash)).toBe(
      'Directorio del personal',
    )
  })

  it('the database refuses a second row for the same string and language', async () => {
    const source = unique('Menu')
    const data = {
      sourceHash: sourceHash(source),
      locale: 'es',
      source,
      text: 'Menú',
      engine: 'fake',
    }
    await payload.create({ collection: 'translations', data, overrideAccess: true })
    await expect(
      payload.create({ collection: 'translations', data, overrideAccess: true }),
    ).rejects.toThrow()
  })

  it('is not per site: there is no tenant on a row', async () => {
    const source = unique('News')
    const doc = await payload.create({
      collection: 'translations',
      data: {
        sourceHash: sourceHash(source),
        locale: 'es',
        source,
        text: 'Noticias',
        engine: 'fake',
      },
      overrideAccess: true,
    })
    expect(doc).not.toHaveProperty('tenant')
  })
})

describe('who may read and write it', () => {
  const someRow = async () => {
    const source = unique('Calendar')
    return payload.create({
      collection: 'translations',
      data: {
        sourceHash: sourceHash(source),
        locale: 'es',
        source,
        text: 'Calendario',
        engine: 'fake',
      },
      overrideAccess: true,
    })
  }

  it('the district reads it', async () => {
    const row = await someRow()
    const read = await payload.findByID({
      collection: 'translations',
      id: row.id,
      user: f.districtAdmin as never,
      overrideAccess: false,
    })
    expect(read.id).toBe(row.id)
  })

  it.each([
    ['a school manager', () => f.managerA],
    ['the sync account', () => f.systemSync],
    ['anonymous', () => undefined],
  ])('%s reads none of it', async (_label, user) => {
    await someRow()
    const read = await payload
      .find({ collection: 'translations', user: user() as never, overrideAccess: false })
      .then(
        (result) => result.docs.length,
        () => 0,
      )
    expect(read).toBe(0)
  })

  it.each([
    ['the district', () => f.districtAdmin],
    ['a school manager', () => f.managerA],
    ['anonymous', () => undefined],
  ])('%s cannot create, change or delete a row through the API', async (_label, user) => {
    const row = await someRow()
    const as = { user: user() as never, overrideAccess: false }
    const source = unique('Forged')
    await expect(
      payload.create({
        collection: 'translations',
        data: { sourceHash: sourceHash(source), locale: 'es', source, text: 'x', engine: 'x' },
        ...as,
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({ collection: 'translations', id: row.id, data: { text: 'x' }, ...as }),
    ).rejects.toThrow()
    await expect(
      payload.delete({ collection: 'translations', id: row.id, ...as }),
    ).rejects.toThrow()
  })
})
