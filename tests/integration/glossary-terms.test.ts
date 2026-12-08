import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

/**
 * "Words to keep in English" (`glossary-terms`, Phase 7 PR 2d; Jason, 2026-12-08): the district's
 * do-not-translate list. District-wide, district-only, one entry per word. How the words are kept
 * is unit-tested (`tests/unit/translation/glossary.test.ts`, `translate.test.ts`).
 */

let payload: Payload
let f: Fixtures

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

let seq = 0
const word = () => `AVID-${Date.now()}-${(seq += 1)}`

describe('words to keep in English', () => {
  it('the district adds, reads, changes and removes one', async () => {
    const as = { user: f.districtAdmin as never, overrideAccess: false }
    const made = await payload.create({
      collection: 'glossary-terms',
      data: { term: word(), note: 'A college-readiness program.' },
      ...as,
    })
    expect((await payload.findByID({ collection: 'glossary-terms', id: made.id, ...as })).id).toBe(
      made.id,
    )
    await payload.update({ collection: 'glossary-terms', id: made.id, data: { note: 'x' }, ...as })
    await payload.delete({ collection: 'glossary-terms', id: made.id, ...as })
  })

  it('one entry per word', async () => {
    const term = word()
    await payload.create({ collection: 'glossary-terms', data: { term }, overrideAccess: true })
    await expect(
      payload.create({ collection: 'glossary-terms', data: { term }, overrideAccess: true }),
    ).rejects.toThrow()
  })

  it.each([
    ['a school manager', () => f.managerA],
    ['the sync account', () => f.systemSync],
    ['anonymous', () => undefined],
  ])('%s can neither read nor change the list', async (_label, user) => {
    const row = await payload.create({
      collection: 'glossary-terms',
      data: { term: word() },
      overrideAccess: true,
    })
    const as = { user: user() as never, overrideAccess: false }
    const read = await payload.find({ collection: 'glossary-terms', ...as }).then(
      (result) => result.docs.length,
      () => 0,
    )
    expect(read).toBe(0)
    await expect(
      payload.create({ collection: 'glossary-terms', data: { term: word() }, ...as }),
    ).rejects.toThrow()
    await expect(
      payload.update({ collection: 'glossary-terms', id: row.id, data: { term: word() }, ...as }),
    ).rejects.toThrow()
    await expect(
      payload.delete({ collection: 'glossary-terms', id: row.id, ...as }),
    ).rejects.toThrow()
  })
})
