import { getTenantByHostname } from '@/content/tenants'
import { getTheme } from '@/content/theme'
import { toThemeStylesheet } from '@/content/theme-tokens'

/**
 * `/theme.css`, per site (Jason, 2026-12-10): the site's colors as a small stylesheet, in place of
 * an inline `style` on `<html>` — so a strict Content-Security-Policy needs no exception for
 * inline styles, and the CDN caches it like any file. The shared design never varies by site;
 * only these few color values do.
 *
 * Reached only through the proxy's rewrite (src/proxy.ts), so `hostname` is the normalized request
 * Host. Cached like a page; a save to the site's settings refreshes it in seconds
 * (`revalidateOwnSite`). No Payload import — the boundary holds for route handlers too.
 */
export const revalidate = 3600

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ hostname: string }> },
) {
  const tenant = await getTenantByHostname(decodeURIComponent((await params).hostname))

  // An unknown host has no site. Never a default tenant's colors (`02` §4.1).
  if (!tenant) return new Response('Not found', { status: 404 })

  return new Response(toThemeStylesheet(await getTheme({ tenant })), {
    headers: { 'content-type': 'text/css; charset=utf-8' },
  })
}
