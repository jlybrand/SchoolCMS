# Phase documentation

One document per build phase, describing **how that phase works mechanically** — what each
file does, which functions call which, what data flows where, and how the phase connects to
the ones before it.

These are functional maps, not design documents. The reasoning behind every decision lives
in `starterDocs/` and `CLAUDE.md`; it is deliberately not repeated here.

| Doc                               | Phase                                   | Modules covered                                                                                                                                                                                                                                                                                                                       |
| --------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `00-setup-and-guardrails.md`      | Phase 0 — scaffold + guards             | build config, both lint guardrails, CI, styles, Payload mount                                                                                                                                                                                                                                                                         |
| `01-tenancy-auth-access.md`       | Phase 1 — tenancy, auth, access control | `src/access/`, `src/auth/`, `tenants`/`users`, isolation suite                                                                                                                                                                                                                                                                        |
| `02-delivery-content-layer.md`    | Phase 2 — delivery + content layer      | proxy routing, `src/content/`, cache tags, locales, public route                                                                                                                                                                                                                                                                      |
| `03-components-and-pages.md`      | Phase 3 — components + pages            | heading ownership, layout primitives, token contrast, the component axe gate, `pages`, constrained rich text, the admin e2e session                                                                                                                                                                                                   |
| `04-approval-and-admin-planes.md` | Phase 4 — approval + admin planes       | review state, school plane, approval queue + diff, auto-approval grants, page history, emails + digest, GraphQL gates, whole-screen admin axe, close-out                                                                                                                                                                              |
| `05-content-modules.md`           | Phase 5 — core content modules          | the audit trail                                                                                                                                                                                                                                                                                                                       |
| `06-media-documents-search.md`    | Phase 6 — media, documents, search      | the Resources library, image and document blocks, site search                                                                                                                                                                                                                                                                         |
| `07-localization.md`              | Phase 7 — localization pipeline         | the translation engine and store (PR 1), translated pages + the language drop-down (PR 2a), the site's own words and menus (PR 2b), announcements/events/documents + news and search (PR 2c), words kept in English (PR 2d), the district's corrections (PR 3), the review hold (PR 4), alerts (PR 5), switching languages on (PR 6a) |

A phase's document is written or updated as part of that phase's PR.

Not a phase: `docs/site-task-forms.md` is the plain-language overview of **structured content editing
with site task forms** — what the forms are, where each one's information shows, and what needs approval.
