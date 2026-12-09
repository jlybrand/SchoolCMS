# Phase 7 — Localization pipeline

How the platform serves content in other languages without anyone authoring a translation
(`starterDocs/08-localization-pipeline.md`). Built in six PRs:

1. **The engine** — fingerprinting, the `translations` store, the engine interface (this section).
2. Translated rendering, the glossary and `lang` on kept-English words.
3. The district's one-click corrections (`translation_overrides`).
4. The review hold for `requiresTranslationReview` content.
5. Alerts translated as any other words are (Jason, 2026-12-09: no separate template library).
6. Switching languages on (6a, §9), five more Tier 1 languages (6b, §11), and RTL / CJK checks across every template (6c, §10).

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

## 2. Translated pages (PR 2a)

A page at `/{locale}/…` is served in that language: its title, every section's words, its
`<head>`, and a notice. Production still serves English only; the e2e server and a developer's
`.env` turn the preview on.

| File                                            | Does                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/translation/inline.ts`                 | `encodeInline` — a run of inline nodes to one string, formatting and links as numbered tags `<t1>…</t1>` (link first, its formatted children nested; `& < >` escaped). `decodeInline` — back to nodes, or **null** if a tag is missing, invented, repeated, unclosed, crossed, or a link sits inside formatting                                                                                                                               |
| `src/lib/translation/tree.ts`                   | `TextFn`; `mapRichText` (paragraphs, headings and quotes whole via the tags; list items; image alt; a link's `ariaLabel`), `mapPageBlocks` (every resolved section's visitor-facing words — never an href, id or file; data blocks' headings only; staff names never), `mapPageHead` (title, SEO title/description, Text sections). `translateTree(tree, map, translate)` walks once to collect, translates in one call, walks again to apply |
| `src/lib/translation/engine.ts`                 | `engineFromEnv`: `TRANSLATION_ENGINE=fake` → `fakeEngine`, else null                                                                                                                                                                                                                                                                                                                                                                          |
| `src/lib/locales.ts`                            | `servedLocales(env)` — _replaced in PR 6a by the district's Languages switch (§9)_                                                                                                                                                                                                                                                                                                                                                            |
| `src/content/settings.ts`                       | `getSettings` → `enabledLocales: servedLocales(process.env)`                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/content/translate.ts`                      | `translatePage(ctx, page, blocks)` → `{ page, blocks, notice }` (title, sections and the notice's two strings in one `translateAll`; English: unchanged, no notice). `translatePageHead(ctx, page)`. Store: `payloadTranslationStore`; engine: `engineFromEnv(process.env)`                                                                                                                                                                   |
| `src/app/(frontend)/…/[[...segments]]/page.tsx` | `generateMetadata` builds from `translatePageHead`; the page translates after `resolvePageBlocks` and renders `TranslationNotice` above the `h1` with `englishHref = page.path`                                                                                                                                                                                                                                                               |
| `src/components/TranslationNotice/`             | `role="note"`: the translated sentence and a link to the English page (`hrefLang="en"`). Stories: Spanish, Arabic                                                                                                                                                                                                                                                                                                                             |
| `src/components/LanguageSwitcher/`              | Now a drop-down (Jason, 2026-12-08): `<details>`/`<summary>` — a globe, the language being read in its own script (`lang`), a chevron — opening the list of links (`lang`, `hreflang`, `aria-current`) from the end of the line. No `<select>` (3.2.2). Story `Open`                                                                                                                                                                          |
| `playwright.config.ts`                          | webServer env adds `TRANSLATION_ENGINE=fake` (`DD2_PREVIEW_LOCALES` removed in PR 6a, §9)                                                                                                                                                                                                                                                                                                                                                     |

`08` §5 and §6 record the decisions: separate addresses, the full RTL flip, the drop-down.

Still English on a translated page, for PR 2b: menus, footer, the components' own words ("All
news", "Search"), announcements, events and documents. PR 2c: the glossary, `lang="en"` on kept
words, `<bdi>` for English and numbers inside right-to-left text.

### Tests

`tests/unit/translation/inline.test.ts`, `tree.test.ts`, `translate.test.ts` (`engineFromEnv`),
`tests/unit/locales.test.ts` (`servedLocales`), `tests/unit/components/site-chrome.test.tsx` (the
drop-down); `tests/e2e/tenant-routing.spec.ts` "languages — the preview": `/es/about` (lang,
translated `h1`, notice, axe), `/ar/about` (`dir="rtl"`, axe), the English page (no notice, the
drop-down's six links, alternates), the drop-down by keyboard into Spanish (axe while open), the
translated `<head>`; the sitemap now lists every language.

## 3. The site's own words and the menus (PR 2b)

A translated page's frame — skip link, menus, search, language drop-down, alerts' labels, footer —
and the words sections print themselves ("More news", "Find a staff member", the calendar's
buttons) are in the page's language.

| File                                | Does                                                                                                                                                                                                                                                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/ui-strings.ts`             | `UI_STRINGS` — every visitor-facing word the public components print, by name; values as `{placeholders}`. `placeholdersOf`, `fillUi`, `uiStringsFrom(translate)` (a translation whose placeholder set differs from the English keeps the English). Product names and the admin are not in it                    |
| `src/lib/request-ui.ts`             | `setUi(strings)` / `ui()` — one value per request through React `cache` (the next-intl pattern); English when unset (stories, tests, the admin preview)                                                                                                                                                          |
| `src/content/translate.ts`          | `getUiStrings(locale)` — the list through `translateAll` once (request-cached); `translateNavigation(ctx, nav)`; `translatePage` now also translates `page.children` titles                                                                                                                                      |
| `src/lib/translation/tree.ts`       | `mapNavigation` (each menu link's label), `mapPageLinks` (each title)                                                                                                                                                                                                                                            |
| `…/[locale]/layout.tsx`, `site.tsx` | Both `setUi(await getUiStrings(locale))` — the layout and the page render side by side. The skip link reads `strings.skipToContent`; `SiteFrame` translates the menus                                                                                                                                            |
| Components                          | Defaults from `ui()`: `SiteHeader` (Main, Quick links, Site search), `SiteFooter` (Footer, Social media, Fax), `SearchForm` (label, button), `LanguageSwitcher` (landmark), `Link` (new-window notice), `AlertBar` (region, Close, severity words via `severityWord`; the close button's whole label built here) |
| Blocks                              | `NewsFeed` (More news), `ChildPageNav` (landmark), `Embed` (provider link templates by key), `StaffList` → `StaffDirectory` props (count templates filled client-side), `Calendar` (empty states, Close, month buttons) → `CalendarFilterRoot words` → toolbar and Subscribe dialog via context                  |
| `src/lib/event-format.ts`           | `allDayLabel` option; `src/content/events.ts` passes the translated one                                                                                                                                                                                                                                          |
| `src/lib/calendar-filter.ts`        | `subscribeTarget(…, labels)` — one/many templates                                                                                                                                                                                                                                                                |
| `src/content/alerts.ts`, `types.ts` | An alert link with no label is `label: null`; the bar says "More information" in the page's language                                                                                                                                                                                                             |

Still English, for PR 2c: the news list and post pages, the search page and its results,
announcements', events' and documents' own words. PR 2d: glossary, `lang="en"`, `<bdi>`.

### Tests

`tests/unit/translation/ui-strings.test.ts`; `tree.test.ts` (`mapNavigation`, `mapPageLinks`);
`tests/unit/lib/event-format.test.ts` (`allDayLabel`); `calendar-filter.test.ts` (subscribe labels);
the component unit tests unchanged (English through `ui()` unset). `tests/e2e/tenant-routing.spec.ts`
"the frame is translated too": skip link, the main menu's landmark and link (address kept), the
search landmark and button, the footer landmark, axe.

## 4. Announcements, events, documents, news and search (PR 2c)

| File                            | Does                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/translation/tree.ts`   | `mapPageBlocks` now walks the data blocks' items: feed items (`mapNewsItems`: headline, summary, thumbnail alt), calendar events (title, location, notes — not calendar names, dates or times), documents (title, description — not file type or size). `mapPost` (headline, summary, body, image alt). `mapSearchResults` (title, an event's location; the snippet stays English) |
| `src/content/translate.ts`      | `translatePost` → `{ post, notice }`; `translateNewsItems`; `translateSearchResults`; `getTranslationNotice` (the notice alone, for the news and search pages); a shared `translated(ctx, value, map)`                                                                                                                                                                             |
| `src/lib/ui-strings.ts`         | Adds the document note (`{contact}`), the news pages' words, the search page's words — each count sentence whole per case (`noResultsAll`, `resultsSiteOne`, …), chosen with `Intl.PluralRules` — the result kinds, and `searchInEnglish`                                                                                                                                          |
| `…/news/page.tsx`               | Items through `translateNewsItems`; title, empty text, metadata title from the list; the notice                                                                                                                                                                                                                                                                                    |
| `…/news/[...slug]/page.tsx`     | `translatePost` for the body and `generateMetadata`; the notice above the headline (English link: the post's own address); "All news" from `ui()`. The send-readers-to-a-page redirect reads the untranslated post                                                                                                                                                                 |
| `…/search/page.tsx`             | Search still runs over the English index (Jason, 2026-12-08, option 1): a translated page says so (`searchInEnglish`), translates the page's words and each result's title, and passes `snippetLang="en"`                                                                                                                                                                          |
| `src/components/SearchResults/` | Kinds from `ui()`; `snippetLang` sets `lang` on each snippet (WCAG 3.1.2)                                                                                                                                                                                                                                                                                                          |
| `src/blocks/DocumentList/`      | The not-checked note from `ui()`                                                                                                                                                                                                                                                                                                                                                   |

Not translated: calendar subscription feeds (`.ics`), the files themselves (`08` §10), calendar,
school and staff names. PR 2d: glossary, `lang="en"` on kept words, `<bdi>`.

### Tests

`tests/unit/translation/tree.test.ts` (data blocks, `mapPost`, `mapSearchResults`);
`tests/e2e/tenant-routing.spec.ts`: `/es/news` (title, notice, a post's translated link) and the
post page (headline, body, "All news", the notice's English link, axe); `/es/search` (the English
note, the whole count sentence, a translated title, `lang="en"` snippet, axe).

## 5. Words kept in English (PR 2d)

Jason, 2026-12-08: school and site names and staff names are kept automatically; the district keeps
its own list ("Words to keep in English"); kept words are **not** marked `lang="en"` for now (WCAG
3.1.2 exempts proper names).

| File                               | Does                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/translation/glossary.ts`  | `glossaryMatcher(terms)` — one case-sensitive, whole-word pattern, longest term first, each term also in its HTML-escaped form (a paragraph travels escaped). `protectTerms(text)` → `<k1/>`… markers and the kept words; `restoreTerms(translated, kept)` → the words back, or null if a marker is lost, repeated or invented                                           |
| `src/lib/translation/translate.ts` | `translateAll({ …, glossary })`: the engine is sent the guarded text; each answer is restored on its own (a failure is that string's alone); a string with kept words is fingerprinted with them (`source ␀ kept`), so adding a word re-translates the strings that hold it; tags and markers do not count as words when deciding whether there is anything to translate |
| `src/collections/GlossaryTerms.ts` | `glossary-terms` — "Words to keep in English": `term` (unique, exactly as written), `note`. District-wide; district-only to read and change; listed under "Everything else"                                                                                                                                                                                              |
| `src/content/translate.ts`         | `getGlossary` (request-cached): every tenant's `name`, every `settings.siteTitle`, every `people.name`, and the list — one matcher handed to `translateAll`                                                                                                                                                                                                              |
| `src/components/SiteFooter/`       | Each address line in a `<bdi>`, so "123 Main Street" keeps its order on an Arabic page (`08` §7)                                                                                                                                                                                                                                                                         |

A page cached before a word was added keeps its old wording until it revalidates (at most an hour).

### Tests

`tests/unit/translation/glossary.test.ts`; `translate.test.ts` "words kept in English" (the engine
sees markers; restored; re-keyed; a lone name costs nothing; a lost marker stays English);
`tests/unit/components/site-chrome.test.tsx` (address lines in `<bdi>`);
`tests/integration/glossary-terms.test.ts` (district CRUD, unique, others refused — checked to fail
when opened); `tests/e2e/glossary-terms.spec.ts` (add on the form, listed; a school manager refused);
`admin-planes-axe.spec.ts` "words to keep in English" (list and form).

## 6. The district's corrections (PR 3)

Jason, 2026-12-08/09: corrected from a page's or post's own screen, "Translations"; a sentence with
formatting or a link is corrected in the usual text editor; the notice is not listed there.

| File                                          | Does                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/translation/translate.ts`            | `translationKey(text, glossary)` — the key a translation and its correction are filed under (one `prepare()` with `translateAll`, so they cannot drift). `translateAll({ corrections })` answers corrected strings FIRST — no store, no engine — and counts them (`stats.corrected`); corrections that cannot be read leave the machine's answers |
| `src/lib/translation/tagged.ts`               | `parseTagged` / `serializeTagged` (tags ↔ parts, lossless, escaping); `tagsMatch(source, edited)` — the same parts, once each, nested as they were                                                                                                                                                                                                |
| `src/lib/translation/readable.ts`             | `readableParts` — a sentence for display: formatted/linked words marked, no tags                                                                                                                                                                                                                                                                  |
| `src/collections/TranslationOverrides.ts`     | `translation-overrides`: `sourceHash`, `locale`, `source`, `text`, `correctedBy`, `correctedAt`; unique (`sourceHash`, `locale`); district-only; `correctionKeepsParts` (tagsMatch, any route) and `stampCorrection` (who/when are the server's); after change and delete, `revalidateAllSites`; hidden from Payload's list                       |
| `src/content/translation-store.ts`            | `payloadCorrections` — the corrections lookup (shares `findIn` with the store)                                                                                                                                                                                                                                                                    |
| `src/content/translate.ts`                    | `translatorFor` passes `corrections`; exports `getGlossary`, `NOTICE`, `mapPageView`, `mapPostView` for the screen                                                                                                                                                                                                                                |
| `src/content/translation-screen.ts`           | `getDocumentSentences({ collection, id }, locale)` — the PUBLISHED page (by path) or post (by slug) loaded as the public route does, its sentences collected by the same walk (the notice left out), once each by key, each with its correction (and id) and machine translation. Its own module: the page loaders reach `translate.ts`           |
| `src/admin/Translations/TranslationsView.tsx` | `/admin/translations?collection=&id=&locale=` (Tier 1 languages; district only, others sent home): language links, a table English / language / From / Correct                                                                                                                                                                                    |
| `src/admin/Translations/SentenceRow.tsx`      | Correct → the editor; Save correction (empty or a lost part refused in words before saving) → POST or PATCH `/api/translation-overrides`, then `router.refresh()`; Remove correction → DELETE                                                                                                                                                     |
| `src/admin/Translations/CorrectionEditor.tsx` | Lexical (through `@payloadcms/richtext-lexical/lexical`), one paragraph, Enter does nothing; each tag a `PartNode` (inline `ElementNode`, `n`); reports `serializeTagged` of its content                                                                                                                                                          |
| `PageToolbar`, `PostToolbar`                  | "Translations" link once the document is live (the post's, district only)                                                                                                                                                                                                                                                                         |

### Tests

`tests/unit/translation/translate.test.ts` (corrections win — over the store, without an engine,
one string only, unreadable corrections ignored; `translationKey` equals the store's, with kept
words); `tagged.test.ts`; `readable.test.ts`; `tests/integration/translation-overrides.test.ts`
(district only — checked to fail when opened; who/when stamped, not forged; one per sentence and
language; a correction reaches the site with no engine; a lost part refused by any route);
`tests/e2e/translations-screen.spec.ts` (from the toolbar; correct a sentence, axe with the editor
open, shown on the Spanish page; a linked sentence retyped wholesale refused in words; removed;
a school manager sent home).

### Site words and menus (PR 3b)

Jason, 2026-12-09: a follow-up to PR 3, for what no single page owns.

- `src/content/translation-screen.ts` `getSiteSentences(locale, query)` — `UI_STRINGS`, the
  notice's two sentences, and every site's menu labels (`navigation` primary, utility, footer),
  once each by key, A to Z by the English (Jason, 2026-12-09); `query` keeps those whose English holds it, case ignored. Rows come from the
  same `rowsFor` as a page's.
- `TranslationsView` with no `id`: heading "Site words and menus", a GET search ("Find English
  words", `q`), language links keeping `q`, the same `SentenceRow`s. A page's screen links to it.
  It links to "Words to keep in English".
- `src/admin/Nav/action-menu.ts`: a district-only "Translations" item (`nav-menu-translations`,
  after Users) opening it, current on any Translations screen; it covers `translation-overrides`
  in "Everything else" (Jason, 2026-12-09). "Words to keep in English" stays under "Everything
  else".

Tests: `tests/unit/admin/action-menu.test.ts` (the item, its place, current on the screen);
`tests/e2e/side-nav.spec.ts` (the menu's items and the link);
`tests/integration/translation-overrides.test.ts` "the site-wide list" (contents, search, a
correction shown); `tests/e2e/translations-screen.spec.ts` "site words and menus" (found by
search, axe, corrected, shown on the Spanish page's skip link, removed).

## 7. The review hold (PR 4)

Jason, 2026-12-09: the flag is on pages and posts (`08` §8.1 corrected); no language-assistance
contact yet; checked with "Mark as checked" on the Translations screen.

| File                                          | Does                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/translation/verification.ts`         | `contentKey(keys)` (SHA-256 of the sorted, distinct sentence keys); `isHeld({ flagged, locale, checked, current })` — flagged, Tier 1, and no check of exactly the current content                                                                                                                            |
| `src/collections/TranslationVerifications.ts` | `translation-verifications`: `docCollection`, `docId`, `locale` (unique together), and — stamped by `stampVerification`, never the request — `docTitle`, `tenant`, `contentKey`, `verifiedBy`, `verifiedAt`; only a document on the website; district-only; audit + `revalidateAllSites` on change and delete |
| `src/lib/audit.ts`                            | `verify-translation` — "Checked the Español translation" / "Took back the check …", filed under the page or post                                                                                                                                                                                              |
| `src/content/translate.ts`                    | `viewContentKey(view, map)` — the ONE key both the hold and the check use; `isPageHeld` / `isPostHeld`; `translatePage` / `translatePost` return `held` and, when held, the English with `HELD_NOTICE` (translated, no link); `translatorFor` exported                                                        |
| `src/content/translation-screen.ts`           | `getDocumentSentences` returns `contentKey` and `review: { flagged, check }` (`ReviewCheck`: who, when, `current`); sentences not translated yet are translated on opening (a held page never is otherwise)                                                                                                   |
| `src/content/post-mapper.ts`, `types.ts`      | `Post.requiresTranslationReview?: true`                                                                                                                                                                                                                                                                       |
| Page and post routes                          | Held: the `<head>` stays English (`headHeld` resolves the sections only for a flagged page in another language); the heading and body in a `lang="en"` element                                                                                                                                                |
| `src/components/TranslationNotice/`           | The link is optional — a held page is the English already                                                                                                                                                                                                                                                     |
| `src/admin/Translations/ReviewControls.tsx`   | For a flagged document: held / checked by … on … / the English changed after it was checked; Mark as checked (POST, or PATCH a stale one) / Take back the check (DELETE)                                                                                                                                      |

Not held: Tier 2 languages (machine only, labelled), and lists of announcements (a held post's
headline and summary are translated where it is listed).

### Tests

`tests/unit/translation/verification.test.ts`; `tests/unit/lib/audit.test.ts` "translations
checked"; `tests/integration/translation-review-hold.test.ts` (held until checked, lapses when the
English changes, unflagged never held; stamped not forged, in the activity log; only a page on the
website; others refused — checked to fail when opened); `tests/e2e/translations-screen.spec.ts`
"the review hold" (held page English with the notice and `lang="en"`, axe; screen held, sentences
translated on opening, axe; Mark as checked → translated on the site; English changed → lapsed).

## 8. Alerts (PR 5)

Jason, 2026-12-09: an alert is translated as any other words are — no pre-translated template
library (`08` §7.2 as built).

| File                                 | Does                                                                                                                                                    |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/translation/tree.ts`        | `mapAlerts` — each alert's message and link label; never its address, id, severity or version. A missing label stays missing ("More information")       |
| `src/content/translate.ts`           | `translateAlerts(ctx, alerts)` — through `translatorFor`, so the district's corrections win; English as it is                                           |
| `sites/[hostname]/[locale]/site.tsx` | `getAlerts(…).then(translateAlerts)`, alongside the menus                                                                                               |
| `src/content/translation-screen.ts`  | `getSiteSentences` adds every alert not yet ended — showing or still to come — to "Site words and menus", so one scheduled ahead can be corrected first |

A dismissed banner stays dismissed across languages: `version` is the alert's, not its words'.

### Tests

`tests/unit/translation/tree.test.ts` "mapAlerts"; `tests/integration/translation-overrides.test.ts`
"the site-wide list" (alerts showing and to come listed, ended ones not); `tests/e2e/alerts.spec.ts`
"in another language, the banner is translated" (message, severity word and link label; address
kept; axe; English unchanged).

## 9. Switching languages on (PR 6a)

Jason, 2026-12-09, option A: one district-wide list on a "Languages" screen, for every site;
locked until a translation engine is connected; a language turned off redirects to the English.
Replaces `DD2_PREVIEW_LOCALES` (§2 above — removed).

| File                                 | Does                                                                                                                                                                                                                                            |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/languages.ts`               | `turnedOnFrom(doc)` (Tier 1 boxes ticked, platform order); `servedLocales({ turnedOn, engineReady })` — English first, the rest only with an engine; `languagesRefusal` + `LANGUAGES_LOCKED`; `languagesChangeSummary` (English names)          |
| `src/lib/locales.ts`                 | `ENGLISH_LOCALE_NAMES` — the admin's names for each language (`servedLocales` moved out)                                                                                                                                                        |
| `src/globals/Languages.ts`           | the `languages` global — one checkbox per Tier 1 language, default off; district-only read and update; `lock` (beforeChange) refuses turning any on with no engine, under each box ticked; read-only boxes with no engine; group Administration |
|                                      | afterChange: `auditGlobalChange('languages')` first (fails closed), then `revalidateAllSites`                                                                                                                                                   |
| `src/collections/hooks/audit.ts`     | `auditGlobalChange(slug)` — a global's change through the same `write`                                                                                                                                                                          |
| `src/lib/audit.ts`                   | `languages-change` — "Turned on Korean. Turned off Portuguese.", no site                                                                                                                                                                        |
| `src/content/settings.ts`            | `getServedLocales()` (request-cached) reads the global as the platform; `getSettings` → `enabledLocales`                                                                                                                                        |
| `src/content/translate.ts`           | `getUiStrings` translates nothing for a language not served                                                                                                                                                                                     |
| `sites/[hostname]/[locale]/site.tsx` | `resolveSite(params, englishPath)` — a language not served `redirect`s to `englishPath` (307); without one, null (404). Each route passes its path: the page's, `/news`, `/news/…`, `/search?…` (query kept), `/dd2/pages/:id`                  |
| `src/admin/Nav/action-menu.ts`       | `nav-menu-languages` → `/admin/globals/languages`, district only, after Translations                                                                                                                                                            |
| `scripts/seed.ts`                    | turns every Tier 1 language on — only when an engine is configured                                                                                                                                                                              |
| `playwright.config.ts`, CI seed step | the e2e server and the CI seed run the fake engine; `DD2_PREVIEW_LOCALES` is gone                                                                                                                                                               |

### Tests

`tests/unit/languages.test.ts`; `tests/unit/lib/audit.test.ts` "languages turned on and off";
`tests/unit/admin/action-menu.test.ts` (the item, its place, not in "Everything else", not a
school's); `tests/integration/languages.test.ts` (district only — others neither read nor change;
the lock, under the box; the engine gone → English; off always allowed; the activity log — lock
and access checked to fail when removed); `tests/e2e/languages.spec.ts` (the screen, axe, under
Administration on the Dashboard; Korean off → `/ko/about` lands on `/about` and the switcher drops
it; on again → served; a school manager has none).

## 10. Every template in every language (PR 6c)

`06` §2.5 and `08` §7, checked in the browser. No decision needed.

| File                                        | Does                                                                                                                                                                                                                                               |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/styles/tokens.css`                     | a font stack per CJK language, each led by its own script's system faces (`zh-Hans`: PingFang SC, Noto Sans CJK SC…; `ko`: Apple SD Gothic Neo, Noto Sans CJK KR…); line height 1.8. System fonts only — no web font is downloaded in any language |
| `src/styles/globals.css`                    | `html:lang(zh-Hans)`, `html:lang(ko)`: `line-break: strict; word-break: normal`                                                                                                                                                                    |
| `src/components/SearchForm/`, `SiteHeader/` | found by the new spec: on a phone, with longer words, the header's search row could not shrink and scrolled the page sideways (every language, English too). The field is `inline-size: 100%`; the tools column `min-inline-size: 0`               |
| `playwright.config.ts`                      | project `languages-switch` runs `languages.spec.ts` alone, after everything else (it turns Korean off for every site for a moment); `chromium` ignores it. `--no-deps` runs it by itself                                                           |

Directional icons: none on the public side (the calendar's month buttons are words; the filter,
print, subscribe and drop-down icons have no direction), so nothing mirrors. Dates follow the page's
language already (`formatPostDate`, `toEventOccurrences`, `weekdayNames`, `toGridMonths` take
`ctx.locale`). Kept-English words are not marked `lang="en"` (Jason, 2026-12-08: WCAG 3.1.2's
proper-name exception). Screen-reader passes in `es` and `ar` (`05` Phase 7) are manual.

### Tests

`tests/e2e/localized-templates.spec.ts` — six templates (front page, page, staff page, news list,
an announcement, search results) × English and the five Tier 1 languages: `lang`/`dir`; no sideways
scroll on a desktop, on a phone, and on a phone with every text 30% longer and 30% shorter; axe; no
web font downloaded. CJK: computed `line-break`, `word-break`, line height and the leading face.

## 11. Five more Tier 1 languages (PR 6b)

Jason, 2026-12-09: French, Italian, Russian, Tagalog and Japanese — the languages DD2 already
translates for — are Tier 1, like the first five, not Tier 2. Ten Tier 1; no Tier 2 offered. Each
starts off on the Languages screen.

| File                          | Does                                                                                                                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/lib/locales.ts`          | `TIER_1_LOCALES` + `fr`, `it`, `ru`, `tl`, `ja`; `LOCALE_NAMES` (Français, Italiano, Русский, Tagalog, 日本語) and `ENGLISH_LOCALE_NAMES`. Tagalog is `tl`; an engine's own code (Azure: `fil`) belongs in its client |
| `src/globals/Languages.ts`    | a box per language, from the list — five new `languages` columns, default off                                                                                                                                         |
| `src/collections/Settings.ts` | the withdrawn, hidden per-site `enabledLocales` group frozen at its original five, so it gains no columns                                                                                                             |
| `src/styles/`                 | Japanese: its own system font stack (Hiragino Sans, Noto Sans CJK JP, Yu Gothic…), line height 1.8, strict line breaking                                                                                              |

Everything else follows the list: the switcher, `hreflang`, the sitemap, the Translations screen's
languages, the review hold, the seed.

### Tests

`tests/unit/locales.test.ts` (the ten, their names, only Arabic RTL);
`tests/e2e/localized-templates.spec.ts` now covers all eleven languages (Japanese with the CJK
checks); `tenant-routing.spec.ts` counts eleven in the switcher and the sitemap;
`languages.spec.ts` checks all ten boxes; stories list all eleven for the component axe gate.

## 12. Phase 7 exit check and close-out (2026-12-09)

### Files

| File                             | Holds                                                                                                                                                                                                                                                  |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `tests/e2e/phase-7-exit.spec.ts` | An emergency closure posted from its template through the district's form is on a school's page in **every Tier 1 language** — translated, with the right `lang` and `dir` — timed from Save to the last language. Logged as `alert-to-every-language` |

Measured locally, fake engine: **alert-to-every-language 1.3–5.5 s** over three runs (the first
includes translating it once into ten languages). A real engine adds its own latency per new
sentence; the 60-second budget is what it has to fit.

### Exit criterion (`05`)

| Clause                                                                                        | Where it is proven                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Every template renders correctly in all Tier 1 locales with correct `lang` and `dir`**      | `localized-templates.spec.ts` (§10): six templates × English and the **ten** Tier 1 languages (§11) — `lang`/`dir`, no sideways scroll on a desktop and a phone and with text at 130% and 70%, axe, no web fonts, CJK line breaking and faces. The Storybook gate, LTR and RTL, for every component |
| **An emergency alert publishes in every Tier 1 language from a template in under 60 seconds** | `phase-7-exit.spec.ts`. **As built:** translated like any other words, corrections first — no pre-translated library (Jason, 2026-12-09; `08` §7.2)                                                                                                                                                 |
| **A Tier 2 locale can be enabled by configuration alone**                                     | **As built:** no Tier 2 is offered (Jason, 2026-12-09: the languages DD2 uses are Tier 1). The equivalent holds for every language: turned on and off on the Languages screen, no deploy — `languages.spec.ts`, `languages.test.ts` (§9)                                                            |

The roadmap's other Phase 7 bullets:

| Item                                                        | As built                                                                                                                                                                                         |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Extraction, normalization, hashing; the cache; the engine   | §1–§2. The engine is an **interface with a fake**; no real client yet (carried forward)                                                                                                          |
| Overrides with one-click correction; glossary               | Corrections from each page's and post's Translations screen and "Site words and menus" (§6, §8). Words kept in English: automatic names plus the district's list — one list, not per locale (§5) |
| Tier 1 pre-render; Tier 2 on demand                         | Translated at render and revalidate, stored once per sentence and language; **no warm-up job** (carried forward, with the real engine)                                                           |
| Payload localization on alert templates and flagged content | **Not used.** Flagged content is held per language and checked on its Translations screen (§7); alerts translate as any words (§8)                                                               |
| Verification workflow on the district dashboard             | "Mark as checked" on the Translations screen, in the activity log (§7). **No dashboard queue** of pages waiting for a check (carried forward)                                                    |
| Accessible switcher; RTL and CJK verified                   | The drop-down switcher, each language in its own script (§3); §10                                                                                                                                |

### Definition of done (`05`)

| Item                                        | State                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Types; unit, integration, e2e               | Green on 2026-12-09: typecheck and lint clean; unit 2525, integration 675, e2e **444/445** on a fresh database, plus `languages.spec.ts` 2/2 (it runs after the rest, so the one failure held it back; run with `--no-deps`). The failure is a flake, below; Storybook gate green; `pnpm audit --audit-level high` clean |
| Zero critical/serious axe, public and admin | **Public:** every template in every language (§10). **Admin:** the Translations screens, Languages, "Which site?", whole-screen specs. **Component gate**, LTR and RTL: the switcher with all eleven names, the notice, the alert bar                                                                                    |
| RTL for new layout                          | Arabic on every template (§10); the component gate's RTL pass; logical properties only (stylelint)                                                                                                                                                                                                                       |
| Isolation tests                             | Green. New collections are district-only and refuse school managers, the sync account and anonymous (`translation-overrides`, `translation-verifications`, `glossary-terms`, the `languages` global)                                                                                                                     |
| New surfaces against `07`                   | Automated axe; native controls; each language's name in its own script with `lang`; `lang="en"` on held content; `<bdi>` for mixed direction. **Screen-reader passes in `es` and `ar` not yet run** (manual, Phase 8)                                                                                                    |
| Content-access boundary lint                | Green. Everything translated is read through `src/content/translate.ts`                                                                                                                                                                                                                                                  |
| ADRs and docs                               | `08` updated throughout as built (§2 tiers, §3, §5 URLs, §6, §7.2 alerts, §8.1 the hold); `02`, `03`, `05`, `06` notes where Phase 7 changed them; this document §1–§12; CLAUDE.md status                                                                                                                                |
| Add-on register (`01` §4.4)                 | Reviewed 2026-12-09: none requested, none dead                                                                                                                                                                                                                                                                           |
| Migration mapper stub per slice             | None needed: translations are derived, never migrated                                                                                                                                                                                                                                                                    |
| Behind preview until acceptance             | Production is English until a real engine is connected — the Languages switch is locked without one                                                                                                                                                                                                                      |
| Dependency audit                            | Green at `--audit-level high` after #153                                                                                                                                                                                                                                                                                 |

### Carried forward

| Item                                                                                                                                                                                       | Where it lands / who decides                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| **A real translation engine**: an account (Azure, or Claude via Microsoft Foundry), a first-contact spike, a client behind `TranslationEngine`, and the bake-off judged by native speakers | District IT for the account; then a PR. Tagalog's engine code (`fil` on Azure) is mapped there. Until then production is English |
| **A warm-up job** translating high-traffic pages ahead of visitors (`08` §11)                                                                                                              | With the real engine                                                                                                             |
| **Which languages DD2 must serve** (Title VI)                                                                                                                                              | Counsel and the Title VI coordinator (`08` §10); the switch is ready                                                             |
| **The machine-translation notice** — "not needed", then left as is (Jason, 2026-12-09)                                                                                                     | Jason; options recorded (remove, keep the held notice, or a footer line)                                                         |
| **A language-assistance contact** on held pages                                                                                                                                            | When DD2 has one (Jason, 2026-12-09)                                                                                             |
| **A dashboard queue** of flagged pages waiting for a check                                                                                                                                 | Not built; `04` §3.1 item 5                                                                                                      |
| **Held posts in lists**: a held post's headline and summary are still translated where it is listed                                                                                        | As built (§7); revisit if it matters                                                                                             |
| **Corrections per finished sentence**: a template alert's correction for Monday does not carry to Tuesday                                                                                  | As built (§8); possible follow-up: translate a template's wording with its blanks as placeholders                                |
| **Search beyond English**: the translated search page searches the English index (Jason, 2026-12-08)                                                                                       | As built                                                                                                                         |
| **Screen-reader passes** in `es` and `ar`                                                                                                                                                  | Phase 8 AT audit                                                                                                                 |
| **`paste-normalizer.spec.ts:133`** flakes under heavy local load (the editor mounts after 20 s)                                                                                            | Test fix, separately; CI green                                                                                                   |
| **`doc-site-name.spec.ts:131`** failed once in the full run (the school's first listed page never opened); passes 6/6 alone and in parallel                                                | Test fix, separately — likely another spec changing that first page mid-click                                                    |
| **One failure holds back `languages.spec.ts`**: it runs after the rest (§10), so any failure there skips it                                                                                | As built; CI's retries usually absorb a flake                                                                                    |
| Earlier phases' open items (`06` §10, `05` §41)                                                                                                                                            | Unchanged unless noted above                                                                                                     |
