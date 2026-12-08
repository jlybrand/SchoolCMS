# Phase 7 — Localization pipeline

How the platform serves content in other languages without anyone authoring a translation
(`starterDocs/08-localization-pipeline.md`). Built in six PRs:

1. **The engine** — fingerprinting, the `translations` store, the engine interface (this section).
2. Translated rendering, the glossary and `lang` on kept-English words.
3. The district's one-click corrections (`translation_overrides`).
4. The review hold for `requiresTranslationReview` content.
5. The emergency alert templates in every Tier 1 language.
6. Switching languages on, and RTL / CJK checks across every template.

## 1. The engine (PR 1)

Nothing renders a translation yet: this is the machinery PR 2 calls.

| File                               | Does                                                                                                                                                                                                                                                                                |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/translation/source.ts`    | `normalizeSource` (NFC, whitespace runs → one space, trim; case and punctuation kept); `isTranslatable` (at least one letter, any script); `sourceHash` — SHA-256 hex of `dd2-translation-v1\n` + the normalized text (the version string re-keys the store if normalizing changes) |
| `src/lib/translation/engine.ts`    | `TranslationEngine { id, maxBatch, translate(texts, locale) }` — one answer per string, in order. `fakeEngine` answers `[es] Menu`. No real engine: its client follows a first-contact spike (CLAUDE.md TDD table)                                                                  |
| `src/lib/translation/store.ts`     | `TranslationStore { find(hashes, locale), save(rows) }`, `StoredTranslation { sourceHash, locale, source, text, engine }`; `memoryStore` for tests                                                                                                                                  |
| `src/lib/translation/translate.ts` | `translateAll({ texts, locale, store, engine, maxNew })` → `{ translations, stats }`, see below                                                                                                                                                                                     |
| `src/collections/Translations.ts`  | `translations`: `sourceHash` (indexed), `locale`, `source`, `text`, `engine`; unique on (`sourceHash`, `locale`). No `tenant` — shared by every site. Read: district only; create/update/delete: nobody through any API. `admin.hidden`                                             |
| `src/content/translation-store.ts` | `payloadTranslationStore(payload)`: `find` in chunks of 500 fingerprints (`in` + `locale`), as the platform; `save` skips rows already held and treats a unique-index refusal from a racing request as success (re-checks, rethrows anything else)                                  |

### `translateAll`

1. Every input maps to itself first; `locale === 'en'` returns there.
2. Each input is normalized; untranslatable ones stay as given. The rest are grouped by
   fingerprint — each distinct string is handled once, every input that normalizes to it gets the
   answer.
3. `store.find`. A store that cannot be read: all English, the engine not called (`stats.failed`
   = all).
4. Missing fingerprints, at most `maxNew` (default 2,000; the rest `stats.deferred`), go to the
   engine in batches of `maxBatch`. A batch that throws, returns the wrong number of strings, or
   returns a blank one is `stats.failed` and stays English, unstored. Good answers are saved
   (a failed save is ignored — shown anyway, asked again next time) and applied.
5. No engine (`null`): everything not stored is English.

`stats` = `{ stored, translated, failed, deferred }`, counted in distinct strings, for monitoring
(`08` §11).

### Tests

`tests/unit/translation/source.test.ts`, `tests/unit/translation/translate.test.ts` (the rules,
including every failure path); `tests/integration/translations.test.ts` (store round trip, one row
per string and language, the unique index, no tenant, read by the district only, no API writes by
anyone — checked to fail when the access is opened).
