import type React from 'react'

import { SkipLink } from '@/components/SkipLink'
import { getTenantByHostname } from '@/content/tenants'
import { getUiStrings } from '@/content/translate'
import { dirFor } from '@/lib/locales'
import { setUi } from '@/lib/request-ui'

import '@/styles/globals.css'

/**
 * Root layout for the public site.
 *
 * `lang` and `dir` come from the route, so they are correct by construction on every page
 * rather than set by a component that might be forgotten:
 *
 *   - `lang` on `<html>` is WCAG 3.1.1 Language of Page
 *   - `dir="rtl"` for Arabic is release-blocking (`08` §6)
 *
 * Both are part of the routing shape scaffolded in Phase 2, before any translation exists,
 * precisely so nothing built later has to be re-plumbed (`05` Phase 2, `08` §12).
 *
 * This file does NOT import Payload — it is on the public side of the content-access
 * boundary and CI enforces that (`02` §11).
 */
export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode
  params: Promise<{ hostname: string; locale: string }>
}) {
  const { hostname, locale } = await params

  /**
   * The site's own words in this language, for every component below (`ui()`, Phase 7 PR 2b). Set
   * here and in `resolveSite`: the layout and the page render side by side, and either may read
   * first.
   */
  const strings = await getUiStrings(locale)
  setUi(strings)

  /**
   * The site's colors (`02` §4.4): its own small stylesheet, `/theme.css` (Jason, 2026-12-10),
   * linked in the head — not an inline `style`, so a strict Content-Security-Policy needs no
   * exception. Every stylesheet already reads `var(--color-brand)`; this changes what that resolves
   * to, for this site only, and touches no component. Served outside the cascade layers, so it
   * beats the layered defaults in `tokens.css` whatever order the two load in.
   *
   * An unknown host links none; the page below 404s it
   * (`02` §4.1).
   */
  const tenant = await getTenantByHostname(decodeURIComponent(hostname))

  return (
    <html lang={locale} dir={dirFor(locale)}>
      <head>
        {/* The site's own colors, per host: not a stylesheet Next can bundle, by design. */}
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        {tenant && <link rel="stylesheet" href="/theme.css" precedence="theme" />}
      </head>
      <body>
        {/*
          First element in the body so it is the first thing focus reaches — WCAG 2.4.1
          (`07` §3). Its target id comes from the component, so the link and the `<main>` it
          points at cannot drift apart. In the page's language (Phase 7 PR 2b).
        */}
        <SkipLink>{strings.skipToContent}</SkipLink>
        {children}
      </body>
    </html>
  )
}
