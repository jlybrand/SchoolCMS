import type { Locale } from '@/content/types'

/**
 * THE TRANSLATION ENGINE, as the pipeline sees it (`08` §4: "the engine is swappable").
 *
 * Azure AI Translator is the spec's default; a Claude model or another engine may win the
 * bake-off. Whichever it is sits behind this interface, so changing engines changes one client and
 * nothing else — stored translations and the district's corrections stay.
 *
 * NO REAL ENGINE YET. CLAUDE.md's TDD table: first contact with an external API is a spike whose
 * captured response becomes a fixture; the client is then written test-first against it. That
 * needs an engine account, which waits on district IT.
 */
export type TranslationEngine = {
  /** Recorded with each translation, so a later engine change can be told apart in the store. */
  id: string
  /** The most strings one call takes. */
  maxBatch: number
  /**
   * English strings to `locale`: one answer per string, in the same order. Throwing, or an answer
   * of the wrong length, is a failure the pipeline survives (`translateAll`).
   */
  translate: (texts: readonly string[], locale: Locale) => Promise<string[]>
}

/**
 * A stand-in for development and tests: each string marked with its language, `[es] Menu` —
 * visibly not a translation, so a fake one can never pass for real on a page.
 */
export const fakeEngine: TranslationEngine = {
  id: 'fake',
  maxBatch: 100,
  translate: async (texts, locale) => texts.map((text) => `[${locale}] ${text}`),
}

/**
 * The engine this server uses, from its environment: `TRANSLATION_ENGINE=fake` in development and
 * tests; nothing otherwise until a real engine's client exists — then pages stay English and
 * nothing is stored (`translateAll` with no engine).
 */
export const engineFromEnv = (
  env: Readonly<Record<string, string | undefined>>,
): TranslationEngine | null => (env.TRANSLATION_ENGINE === 'fake' ? fakeEngine : null)
