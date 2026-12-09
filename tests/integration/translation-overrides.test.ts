import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { getUiStrings } from '@/content/translate'
import { getSiteSentences } from '@/content/translation-screen'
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
  it('ahead of the machine', async () => {
    // Spanish served (Phase 7 PR 6): an engine connected and the language turned on.
    const engine = process.env.TRANSLATION_ENGINE
    process.env.TRANSLATION_ENGINE = 'fake'
    await payload.updateGlobal({ slug: 'languages', data: { es: true }, overrideAccess: true })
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
      await payload.updateGlobal({ slug: 'languages', data: { es: false }, overrideAccess: true })
      if (engine === undefined) delete process.env.TRANSLATION_ENGINE
      else process.env.TRANSLATION_ENGINE = engine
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

/**
 * "Site words and menus" (Phase 7 PR 3b; Jason, 2026-12-09): what no single page owns — the site's
 * own words, the translation notice, and every site's menu labels, once each.
 */
describe('the site-wide list', () => {
  it('lists the site’s own words, the notice and the menus’ labels, once each', async () => {
    const rows = await getSiteSentences('es', null)
    const sources = rows.map((row) => row.source)
    expect(sources).toContain(UI_STRINGS.moreNews)
    expect(sources).toContain(UI_STRINGS.searchThisSite)
    expect(sources.some((s) => s.startsWith('This page was translated automatically'))).toBe(true)
    expect(sources).toContain('Staff email')
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length)
  })

  it('in alphabetical order of the English (Jason, 2026-12-09)', async () => {
    const sources = (await getSiteSentences('es', null)).map((row) => row.source)
    const sorted = [...sources].sort((a, b) =>
      a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true }),
    )
    expect(sources).toEqual(sorted)
  })

  it('finds by English words, ignoring case', async () => {
    const rows = await getSiteSentences('es', 'staff EMAIL')
    expect(rows.map((row) => row.source)).toEqual(['Staff email'])
  })

  it('lists the alerts’ words — showing or still to come — but not ended ones (PR 5)', async () => {
    const alert = (message: string, over: Record<string, unknown> = {}) =>
      payload.create({
        collection: 'alerts',
        data: {
          kind: 'custom',
          message,
          severity: 'info',
          confirmCustom: true,
          siteScope: 'all',
          pageScope: 'every',
          linkUrl: 'https://example.org/more',
          linkLabel: `Details ${message}`,
          ...over,
        } as never,
        overrideAccess: true,
      })
    const stamp = Date.now()
    const day = 24 * 60 * 60 * 1000
    const made = await Promise.all([
      alert(`Showing now ${stamp}.`),
      alert(`Still to come ${stamp}.`, { startAt: new Date(stamp + day).toISOString() }),
      alert(`Over already ${stamp}.`, {
        startAt: new Date(stamp - 2 * day).toISOString(),
        endAt: new Date(stamp - day).toISOString(),
      }),
    ])
    try {
      const sources = (await getSiteSentences('es', String(stamp))).map((row) => row.source)
      expect(sources).toEqual([
        `Details Showing now ${stamp}.`,
        `Details Still to come ${stamp}.`,
        `Showing now ${stamp}.`,
        `Still to come ${stamp}.`,
      ])
    } finally {
      for (const doc of made) {
        await payload.delete({ collection: 'alerts', id: doc.id, overrideAccess: true })
      }
    }
  })

  it('shows a correction where there is one', async () => {
    const made = await payload.create({
      collection: 'translation-overrides',
      data: correction(UI_STRINGS.searchThisSite, 'Buscar en este sitio') as never,
      overrideAccess: true,
    })
    try {
      const [row] = await getSiteSentences('es', UI_STRINGS.searchThisSite)
      expect(row).toMatchObject({
        correction: 'Buscar en este sitio',
        correctionId: String(made.id),
      })
    } finally {
      await payload.delete({
        collection: 'translation-overrides',
        id: made.id,
        overrideAccess: true,
      })
    }
  })
})
