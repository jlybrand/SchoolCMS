import { defineConfig, devices } from '@playwright/test'

const PORT = Number(process.env.PORT ?? 3000)
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  /**
   * CI runs serially. Locally, 4 — not Playwright's default of half the cores: every worker
   * shares one `next start`, and at 16 workers it drops connections (ECONNRESET) and lets clicks
   * land before hydration, failing a different spec on most full runs. At 4 a full run takes
   * ~2m instead of ~1.5m.
   */
  workers: process.env.CI ? 1 : 4,
  reporter: process.env.CI
    ? ([['github'], ['html', { open: 'never' }]] as const)
    : ([['list']] as const),

  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    /**
     * Signs in once, before any worker starts, and caches the session for the admin-plane
     * specs (`tests/e2e/admin-session.setup.ts`).
     *
     * A project rather than a fixture because it has to be a barrier. Payload 3 tracks live
     * sessions on the user document, so concurrent logins as the same user invalidate each
     * other — authenticating per worker looked correct and logged six of seven workers out.
     */
    { name: 'admin-setup', testMatch: /.*\.setup\.ts/ },

    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['admin-setup'],
    },
    // `08` §7 — RTL is tested from the first component, not at localization time.
    // The locale renders untranslated until Phase 7; the direction plumbing is what
    // is under test here.
    {
      name: 'chromium-rtl',
      use: {
        ...devices['Desktop Chrome'],
        locale: 'ar',
        extraHTTPHeaders: { 'Accept-Language': 'ar' },
      },
      grep: /@rtl/,
      dependencies: ['admin-setup'],
    },
  ],

  webServer: {
    command: 'pnpm run start',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    /**
     * Indexing is OFF unless an environment says `allow` (`src/lib/seo.ts`), which would leave
     * the sitemap route a 404 here and its wiring — `listPagePaths` into XML, per tenant —
     * unexercised. The closed state is three one-line branches on a pure predicate and is
     * covered in tests/unit/seo.test.ts; the open state is the one with moving parts.
     */
    /**
     * RESEND_API_KEY is forced EMPTY: approvals in the suite would otherwise email the test
     * accounts' `example.invalid` addresses for real whenever a developer's `.env` holds a key,
     * and bounces count against the sending domain. Empty means Payload logs the messages
     * (`src/payload.config.ts`). Next does not override a variable already in the environment.
     * A reused local server (`reuseExistingServer`) keeps whatever it was started with.
     */
    /**
     * Every platform language served, through the FAKE engine (Phase 7 PR 2): translated pages,
     * the language switcher, `dir="rtl"` on Arabic and the translation notice are exercised —
     * and the public-page axe checks run with the switcher on every page. Production serves English
     * only until switching languages on is decided (`servedLocales`, unit-tested).
     */
    env: {
      SITE_INDEXING: 'allow',
      RESEND_API_KEY: '',
      DD2_PREVIEW_LOCALES: '1',
      TRANSLATION_ENGINE: 'fake',
    },
  },
})
