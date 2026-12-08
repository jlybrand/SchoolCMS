import { describe, expect, it, vi } from 'vitest'

import { engineFromEnv, fakeEngine, type TranslationEngine } from '@/lib/translation/engine'
import { glossaryMatcher } from '@/lib/translation/glossary'
import { sourceHash } from '@/lib/translation/source'
import { memoryStore } from '@/lib/translation/store'
import { translateAll, translationKey } from '@/lib/translation/translate'

/**
 * Resolving translations (`08` §3–§4, §11): the store first, the engine only for what it does not
 * hold, each distinct string once; and a translation outage is never a public outage — whatever
 * the engine cannot give back is shown in English and tried again next time, never stored.
 */

/** An engine that records each call and translates as the fake one does. */
const spyEngine = (maxBatch = 50): TranslationEngine & { calls: string[][] } => {
  const calls: string[][] = []
  return {
    id: 'spy',
    maxBatch,
    calls,
    translate: async (texts, locale) => {
      calls.push([...texts])
      return fakeEngine.translate(texts, locale)
    },
  }
}

describe('translateAll', () => {
  it('translates, keyed by the text as the caller gave it', async () => {
    const result = await translateAll({
      texts: ['Upcoming events', '  Staff   directory '],
      locale: 'es',
      store: memoryStore(),
      engine: fakeEngine,
    })
    expect(result.translations.get('Upcoming events')).toBe('[es] Upcoming events')
    expect(result.translations.get('  Staff   directory ')).toBe('[es] Staff directory')
  })

  it('English is the source: nothing is looked up or translated', async () => {
    const engine = spyEngine()
    const result = await translateAll({
      texts: ['Upcoming events'],
      locale: 'en',
      store: memoryStore(),
      engine,
    })
    expect(result.translations.get('Upcoming events')).toBe('Upcoming events')
    expect(engine.calls).toEqual([])
  })

  it('text with nothing to translate passes through untouched, and costs nothing', async () => {
    const engine = spyEngine()
    const result = await translateAll({
      texts: ['(843) 555-0100', '2026', ''],
      locale: 'es',
      store: memoryStore(),
      engine,
    })
    expect([...result.translations.values()]).toEqual(['(843) 555-0100', '2026', ''])
    expect(engine.calls).toEqual([])
  })

  it('each distinct string is translated once, however often it appears', async () => {
    const engine = spyEngine()
    await translateAll({
      texts: ['Menu', 'Menu', ' Menu ', 'News'],
      locale: 'es',
      store: memoryStore(),
      engine,
    })
    expect(engine.calls).toEqual([['Menu', 'News']])
  })

  it('a stored translation is used, and the engine is not asked again', async () => {
    const store = memoryStore()
    const engine = spyEngine()
    await translateAll({ texts: ['Menu'], locale: 'es', store, engine })
    await translateAll({ texts: ['Menu'], locale: 'es', store, engine })
    expect(engine.calls).toEqual([['Menu']])
    expect(await store.find([sourceHash('Menu')], 'es')).toEqual(
      new Map([[sourceHash('Menu'), '[es] Menu']]),
    )
  })

  it('stores per language: Spanish does not answer for Korean', async () => {
    const store = memoryStore()
    const engine = spyEngine()
    await translateAll({ texts: ['Menu'], locale: 'es', store, engine })
    const ko = await translateAll({ texts: ['Menu'], locale: 'ko', store, engine })
    expect(ko.translations.get('Menu')).toBe('[ko] Menu')
    expect(engine.calls).toEqual([['Menu'], ['Menu']])
  })

  it('records what it stored: source, language, engine', async () => {
    const store = memoryStore()
    await translateAll({ texts: ['Menu'], locale: 'es', store, engine: fakeEngine })
    expect(store.rows()).toEqual([
      {
        sourceHash: sourceHash('Menu'),
        locale: 'es',
        source: 'Menu',
        text: '[es] Menu',
        engine: 'fake',
      },
    ])
  })

  it('asks the engine in batches no larger than it takes', async () => {
    const engine = spyEngine(2)
    await translateAll({
      texts: ['One', 'Two', 'Three', 'Four', 'Five'],
      locale: 'es',
      store: memoryStore(),
      engine,
    })
    expect(engine.calls).toEqual([['One', 'Two'], ['Three', 'Four'], ['Five']])
  })

  describe('a translation outage is never a public outage (`08` §11)', () => {
    it('an engine that fails: the English is shown, nothing is stored, and it is tried again', async () => {
      const store = memoryStore()
      const broken: TranslationEngine = {
        id: 'broken',
        maxBatch: 50,
        translate: vi.fn(async () => {
          throw new Error('503')
        }),
      }
      const first = await translateAll({ texts: ['Menu'], locale: 'es', store, engine: broken })
      expect(first.translations.get('Menu')).toBe('Menu')
      expect(store.rows()).toEqual([])

      const again = await translateAll({ texts: ['Menu'], locale: 'es', store, engine: fakeEngine })
      expect(again.translations.get('Menu')).toBe('[es] Menu')
    })

    it('one failed batch does not lose the others', async () => {
      const store = memoryStore()
      let call = 0
      const flaky: TranslationEngine = {
        id: 'flaky',
        maxBatch: 1,
        translate: async (texts, locale) => {
          call += 1
          if (call === 1) throw new Error('timeout')
          return fakeEngine.translate(texts, locale)
        },
      }
      const result = await translateAll({
        texts: ['One', 'Two'],
        locale: 'es',
        store,
        engine: flaky,
      })
      expect(result.translations.get('One')).toBe('One')
      expect(result.translations.get('Two')).toBe('[es] Two')
      expect(store.rows().map((r) => r.source)).toEqual(['Two'])
    })

    it('an answer of the wrong length is not trusted: English, nothing stored', async () => {
      const store = memoryStore()
      const short: TranslationEngine = {
        id: 'short',
        maxBatch: 50,
        translate: async () => ['[es] One'],
      }
      const result = await translateAll({
        texts: ['One', 'Two'],
        locale: 'es',
        store,
        engine: short,
      })
      expect(result.translations.get('One')).toBe('One')
      expect(result.translations.get('Two')).toBe('Two')
      expect(store.rows()).toEqual([])
    })

    it('an empty translation is not trusted either', async () => {
      const store = memoryStore()
      const blank: TranslationEngine = { id: 'blank', maxBatch: 50, translate: async () => ['  '] }
      const result = await translateAll({ texts: ['One'], locale: 'es', store, engine: blank })
      expect(result.translations.get('One')).toBe('One')
      expect(store.rows()).toEqual([])
    })

    it('a store that cannot be read: English, and the engine is not asked for everything', async () => {
      const engine = spyEngine()
      const down = {
        find: async () => {
          throw new Error('database down')
        },
        save: async () => undefined,
      }
      const result = await translateAll({ texts: ['Menu'], locale: 'es', store: down, engine })
      expect(result.translations.get('Menu')).toBe('Menu')
      expect(engine.calls).toEqual([])
    })

    it('a store that cannot save: the fresh translation is still shown', async () => {
      const readOnly = {
        find: async () => new Map<string, string>(),
        save: async () => {
          throw new Error('read-only')
        },
      }
      const result = await translateAll({
        texts: ['Menu'],
        locale: 'es',
        store: readOnly,
        engine: fakeEngine,
      })
      expect(result.translations.get('Menu')).toBe('[es] Menu')
    })

    it('no engine configured: English, nothing stored', async () => {
      const store = memoryStore()
      const result = await translateAll({ texts: ['Menu'], locale: 'es', store, engine: null })
      expect(result.translations.get('Menu')).toBe('Menu')
      expect(store.rows()).toEqual([])
    })
  })

  it('caps the new strings one run may send (`08` §11): the rest stay English until next time', async () => {
    const store = memoryStore()
    const engine = spyEngine()
    const result = await translateAll({
      texts: ['One', 'Two', 'Three'],
      locale: 'es',
      store,
      engine,
      maxNew: 2,
    })
    expect(engine.calls).toEqual([['One', 'Two']])
    expect(result.translations.get('Three')).toBe('Three')
  })

  it('reports what it did, for monitoring (`08` §11)', async () => {
    const store = memoryStore()
    await translateAll({ texts: ['One'], locale: 'es', store, engine: fakeEngine })
    const outcome = await translateAll({
      texts: ['One', 'Two', 'Three'],
      locale: 'es',
      store,
      engine: fakeEngine,
      maxNew: 1,
    })
    expect(outcome.stats).toEqual({
      corrected: 0,
      stored: 1,
      translated: 1,
      failed: 0,
      deferred: 1,
    })
  })
})

describe('fakeEngine', () => {
  it('marks each string with its language, in order — visibly not a real translation', async () => {
    expect(await fakeEngine.translate(['One', 'Two'], 'zh-Hans')).toEqual([
      '[zh-Hans] One',
      '[zh-Hans] Two',
    ])
  })
})

describe('engineFromEnv', () => {
  it('the fake engine only when asked for by name', () => {
    expect(engineFromEnv({ TRANSLATION_ENGINE: 'fake' })).toBe(fakeEngine)
  })

  it.each([[{}], [{ TRANSLATION_ENGINE: '' }], [{ TRANSLATION_ENGINE: 'azure' }]])(
    'otherwise none — pages stay English, nothing is stored (%o)',
    (env) => {
      expect(engineFromEnv(env)).toBeNull()
    },
  )
})

describe('translateAll — words kept in English (Phase 7 PR 2d)', () => {
  const glossary = glossaryMatcher(['Summerville High School', 'AVID'])
  /** Upper-cases the words around the markers, as an engine translates around them. */
  const upper: TranslationEngine & { seen: string[] } = {
    id: 'upper',
    maxBatch: 50,
    seen: [],
    translate: async (texts) => {
      upper.seen.push(...texts)
      return texts.map((t) =>
        t.replace(/(^|>)([^<]*)/g, (_m, a: string, b: string) => a + b.toUpperCase()),
      )
    },
  }

  it('the engine sees markers, never the words; the translation has the words back', async () => {
    upper.seen.length = 0
    const store = memoryStore()
    const result = await translateAll({
      texts: ['AVID meets at Summerville High School.'],
      locale: 'es',
      store,
      engine: upper,
      glossary,
    })
    expect(upper.seen).toEqual(['<k1/> meets at <k2/>.'])
    expect(result.translations.get('AVID meets at Summerville High School.')).toBe(
      'AVID MEETS AT Summerville High School.',
    )
    expect(store.rows()[0]!.text).toBe('AVID MEETS AT Summerville High School.')
  })

  it('a word added to the list re-keys the strings that hold it, so they are translated afresh', async () => {
    const store = memoryStore()
    await translateAll({ texts: ['Join AVID today.'], locale: 'es', store, engine: fakeEngine })
    const again = await translateAll({
      texts: ['Join AVID today.'],
      locale: 'es',
      store,
      engine: upper,
      glossary,
    })
    expect(again.stats).toMatchObject({ stored: 0, translated: 1 })
    expect(again.translations.get('Join AVID today.')).toBe('JOIN AVID TODAY.')
  })

  it('a string that is only kept words costs nothing and stays as it is', async () => {
    upper.seen.length = 0
    const result = await translateAll({
      texts: ['Summerville High School'],
      locale: 'es',
      store: memoryStore(),
      engine: upper,
      glossary,
    })
    expect(result.translations.get('Summerville High School')).toBe('Summerville High School')
    expect(upper.seen).toEqual([])
  })

  it('a translation that lost a marker: English, nothing stored', async () => {
    const store = memoryStore()
    const lossy: TranslationEngine = {
      id: 'lossy',
      maxBatch: 50,
      translate: async () => ['Se reúne el lunes.'],
    }
    const result = await translateAll({
      texts: ['AVID meets Monday.'],
      locale: 'es',
      store,
      engine: lossy,
      glossary,
    })
    expect(result.translations.get('AVID meets Monday.')).toBe('AVID meets Monday.')
    expect(store.rows()).toEqual([])
  })
})

/**
 * The district's corrections (Phase 7 PR 3, `08` §3 and §9): a correction always wins over the
 * machine — over a stored translation and over the engine — and needs no engine at all. `06` §2:
 * "override precedence over machine output".
 */
describe('translateAll — corrections win', () => {
  const corrections = (rows: Record<string, string>) => ({
    find: async (hashes: readonly string[]) =>
      new Map(hashes.filter((h) => h in rows).map((h) => [h, rows[h]!])),
  })

  it('a correction beats the stored machine translation, and the engine is not asked', async () => {
    const store = memoryStore()
    await translateAll({ texts: ['Menu'], locale: 'es', store, engine: fakeEngine })
    const engine = spyEngine()
    const result = await translateAll({
      texts: ['Menu'],
      locale: 'es',
      store,
      engine,
      corrections: corrections({ [translationKey('Menu')]: 'Menú del almuerzo' }),
    })
    expect(result.translations.get('Menu')).toBe('Menú del almuerzo')
    expect(result.stats.corrected).toBe(1)
    expect(engine.calls).toEqual([])
  })

  it('needs no engine — a correction stands when none is configured', async () => {
    const result = await translateAll({
      texts: ['Menu'],
      locale: 'es',
      store: memoryStore(),
      engine: null,
      corrections: corrections({ [translationKey('Menu')]: 'Menú' }),
    })
    expect(result.translations.get('Menu')).toBe('Menú')
  })

  it('a correction for one string leaves the others to the machine', async () => {
    const result = await translateAll({
      texts: ['Menu', 'News'],
      locale: 'es',
      store: memoryStore(),
      engine: fakeEngine,
      corrections: corrections({ [translationKey('Menu')]: 'Menú' }),
    })
    expect(result.translations.get('News')).toBe('[es] News')
  })

  it('corrections that cannot be read: the machine’s translations, as before', async () => {
    const result = await translateAll({
      texts: ['Menu'],
      locale: 'es',
      store: memoryStore(),
      engine: fakeEngine,
      corrections: {
        find: async () => {
          throw new Error('down')
        },
      },
    })
    expect(result.translations.get('Menu')).toBe('[es] Menu')
  })
})

describe('translationKey — what a correction is filed under', () => {
  it('is the key the store files the machine translation under', async () => {
    const store = memoryStore()
    await translateAll({ texts: ['  Lunch   menu '], locale: 'es', store, engine: fakeEngine })
    expect(store.rows()[0]!.sourceHash).toBe(translationKey('  Lunch   menu '))
  })

  it('with kept words, it is the key the store uses with them', async () => {
    const glossary = glossaryMatcher(['AVID'])
    const store = memoryStore()
    await translateAll({ texts: ['Join AVID.'], locale: 'es', store, engine: fakeEngine, glossary })
    expect(store.rows()[0]!.sourceHash).toBe(translationKey('Join AVID.', glossary))
    expect(translationKey('Join AVID.', glossary)).not.toBe(translationKey('Join AVID.'))
  })
})
