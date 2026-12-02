/**
 * Third-party embed URLs — normalized, then allowlisted (`02` §7, `07` §6).
 *
 * ============================================================================
 * THE ALLOWLIST APPLIES TO WHAT WE RENDER, NOT TO WHAT AN EDITOR TYPED.
 * ============================================================================
 *
 * `02` §7 and `07` §6 both require a domain allowlist and no free-form iframe source. The
 * naive way to satisfy that is a host check on the pasted string, and it is not enough: a
 * string that passes a host check is still a person's string going into a frame source. So
 * this module EXTRACTS an id and REBUILDS the URL from constants below. What reaches the `src`
 * attribute is a string this file constructed, around an id that matched a fixed alphabet.
 *
 * The second reason is plain usability (`04` §2.1). An editor pastes whatever the vendor's
 * share dialog gave them — a short link, a timestamped link, or the whole `<iframe>` element,
 * since "copy embed code" is a button on every one of them. A validator refuses half of those
 * and reads as broken software. A normalizer accepts them and publishes one canonical form.
 *
 * WHAT IS ALLOWED. YouTube (decided 2026-08-28); then Microsoft Forms, Google Forms, Docs,
 * Slides and Maps, and Dorchester County's GIS school lookup (Jason, 2026-12-02). NOT "any
 * iframe" — he asked, and the answer is no: each provider is a named rule here, so adding one
 * is a small tested change and nothing else gets framed inside a district page. `07` §6 asks
 * for each vendor's VPAT/ACR to be on record; Jason chose (2026-12-02) to build these now and
 * record the reports before production — `03` §3.3 holds the list.
 */

/** The provider a target belongs to — it decides the frame's shape and the fallback wording. */
export type EmbedProvider =
  | 'youtube'
  | 'microsoftForms'
  | 'googleForms'
  | 'googleDocs'
  | 'googleSlides'
  | 'googleMaps'
  | 'countyMap'

/**
 * The host every embed renders through: YouTube's privacy-enhanced domain, which sets no
 * tracking cookie unless the visitor actually plays the video.
 *
 * Not an incidental choice. `03` §3.3 records third-party tracking on pages visited by minors
 * as a district policy question rather than a feature decision; taking the privacy-preserving
 * host by default keeps this block out of that conversation entirely.
 */
export const EMBED_HOST = 'www.youtube-nocookie.com'

/** Where the visible fallback link points (`07` §6). Always a watch page, never a frame URL. */
const WATCH_HOST = 'www.youtube.com'

/**
 * Accepted YouTube INPUT hosts. Matched exactly or as a subdomain — never as a substring, which is
 * what `endsWith`/`includes` would do and what makes `youtube.com.evil.test` pass.
 */
const YOUTUBE_HOSTS: readonly string[] = ['youtube.com', 'youtu.be', 'youtube-nocookie.com']

/**
 * Every YouTube video id is eleven characters from this alphabet. Any other length means this
 * module misparsed the URL — and a misparse must fail rather than build a frame source out of
 * whatever it happened to find. `tests/unit/embed-url.test.ts` is where a change would surface.
 */
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/

/** Path prefixes that carry the id in the next segment. `/watch` takes it from `?v=` instead. */
const ID_IN_PATH: readonly string[] = ['embed', 'live', 'shorts', 'v']

/** `1h2m3s`, `90s`, `90` — the forms YouTube's "start at" checkbox produces. */
const TIMESTAMP = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/

/** The `src` of a pasted `<iframe>` element. */
const IFRAME_SRC = /<iframe[^>]*\ssrc=["']([^"']+)["']/i

const SCHEME = /^[a-z][a-z0-9+.-]*:/i

export type EmbedTarget = {
  provider: EmbedProvider
  /** The frame source. Built here from constants, never from the input. */
  src: string
  /** The visible fallback link's destination — the vendor's own page for it (`07` §6). */
  href: string
}

const isYouTubeHost = (hostname: string): boolean => {
  const host = hostname.toLowerCase()
  return YOUTUBE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))
}

/**
 * Parses to a URL, or null.
 *
 * A missing scheme is filled in, because an editor copying from the address bar can lose it.
 * A PROTOCOL-RELATIVE `//host/path` is refused rather than filled in: it is indistinguishable
 * from a path at a glance and is a standard way to smuggle a host past a naive check.
 */
const parse = (input: string): URL | null => {
  if (input.startsWith('//')) return null

  const withScheme = SCHEME.test(input) ? input : `https://${input}`

  try {
    const url = new URL(withScheme)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null
  } catch {
    return null
  }
}

/** Seconds, or null when the value is missing or unreadable. */
const startSeconds = (value: string | null): number | null => {
  if (value === null) return null

  const match = TIMESTAMP.exec(value.trim())
  if (!match) return null

  const [, hours, minutes, seconds] = match
  const total = Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + Number(seconds ?? 0)

  // Zero is "from the beginning", which is what the player does anyway — so it is not a start.
  return total > 0 ? total : null
}

const videoIdFrom = (url: URL): string | null => {
  const segments = url.pathname.split('/').filter((segment) => segment !== '')

  // youtu.be/<id> — the whole path is the id.
  if (url.hostname.toLowerCase().replace(/^www\./, '') === 'youtu.be') {
    return segments[0] ?? null
  }

  if (segments[0] === 'watch') return url.searchParams.get('v')

  return segments[0] !== undefined && ID_IN_PATH.includes(segments[0])
    ? (segments[1] ?? null)
    : null
}

/** The YouTube rule — the original one, unchanged in what it accepts. */
const youtube = (url: URL): EmbedTarget | null => {
  if (!isYouTubeHost(url.hostname)) return null

  const id = videoIdFrom(url)
  if (id === null || !VIDEO_ID.test(id)) return null

  const start = startSeconds(url.searchParams.get('t') ?? url.searchParams.get('start'))

  return {
    provider: 'youtube',
    src: `https://${EMBED_HOST}/embed/${id}${start === null ? '' : `?start=${start}`}`,
    href: `https://${WATCH_HOST}/watch?v=${id}`,
  }
}

/** Path segments, empty ones dropped. */
const segmentsOf = (url: URL): string[] =>
  url.pathname.split('/').filter((segment) => segment !== '')

/**
 * Microsoft Forms. Matched EXACTLY — no subdomains: Microsoft serves Forms from these three
 * hosts and nothing under them. The frame stays on the host the editor used, picked from this
 * list, so it is still a constant.
 */
const MICROSOFT_FORMS_HOSTS: readonly string[] = [
  'forms.office.com',
  'forms.microsoft.com',
  'forms.cloud.microsoft',
]

/** `/r/<id>` — the short link "Collect responses" hands out. */
const MS_SHORT_ID = /^[A-Za-z0-9]{6,20}$/

/** `ResponsePage.aspx?id=<id>` — the long form, also what the embed code carries. */
const MS_LONG_ID = /^[A-Za-z0-9_.-]{20,400}$/

const microsoftForms = (url: URL): EmbedTarget | null => {
  const host = MICROSOFT_FORMS_HOSTS.find((allowed) => allowed === url.hostname.toLowerCase())
  if (host === undefined) return null

  const segments = segmentsOf(url)

  if (segments.length === 2 && segments[0]?.toLowerCase() === 'r') {
    const id = segments[1] ?? ''
    if (!MS_SHORT_ID.test(id)) return null
    const page = `https://${host}/r/${id}`
    return { provider: 'microsoftForms', src: `${page}?embed=true`, href: page }
  }

  // The RESPONSE page only. `DesignPageV2.aspx` is the form's editor — framing it shows a
  // visitor a sign-in wall, so it is refused here and explained by `embedProblem`.
  if (url.pathname.toLowerCase() === '/pages/responsepage.aspx') {
    const id = url.searchParams.get('id') ?? ''
    if (!MS_LONG_ID.test(id)) return null
    const page = `https://${host}/Pages/ResponsePage.aspx?id=${id}`
    return { provider: 'microsoftForms', src: `${page}&embed=true`, href: page }
  }

  return null
}

/** Every Google Drive file id, published (`2PACX-…`, `1FAIpQL…`) or not, is from this alphabet. */
const GOOGLE_ID = /^[A-Za-z0-9_-]{25,200}$/

const GOOGLE_DOCS_HOST = 'docs.google.com'

/** The three Google file types asked for. Sheets and Drive files are not on the list. */
const GOOGLE_KINDS = {
  forms: 'googleForms',
  document: 'googleDocs',
  presentation: 'googleSlides',
} as const

type GoogleKind = keyof typeof GOOGLE_KINDS

const isGoogleKind = (value: string | undefined): value is GoogleKind =>
  value !== undefined && Object.hasOwn(GOOGLE_KINDS, value)

/**
 * Google Forms, Docs and Slides — all on `docs.google.com`, all `/<kind>/d/<id>/…` for a
 * shared file and `/<kind>/d/e/<id>/…` for a published one.
 *
 * WHICH URL IS FRAMED, per kind and state:
 *   - a form → its response page, `viewform?embedded=true` (Google sends a visitor from the
 *     editing id to the response form, so the address bar while editing works too);
 *   - a shared doc or deck → `/preview`, the chrome-less read-only view of a file shared with
 *     "anyone with the link";
 *   - a published doc → `pub?embedded=true`; a published deck → `/embed`, without the timing
 *     options its embed code carries (a deck that advances itself is WCAG 2.2.2 territory).
 */
const google = (url: URL): EmbedTarget | null => {
  if (url.hostname.toLowerCase() !== GOOGLE_DOCS_HOST) return null

  const [kind, ...rest] = segmentsOf(url)
  if (!isGoogleKind(kind)) return null

  // `/u/1/` — a signed-in editor's account slot. Not part of the file's address.
  const path = rest[0] === 'u' && /^\d+$/.test(rest[1] ?? '') ? rest.slice(2) : rest
  if (path[0] !== 'd') return null

  const published = path[1] === 'e'
  const id = published ? path[2] : path[1]
  if (id === undefined || !GOOGLE_ID.test(id)) return null

  const file = `https://${GOOGLE_DOCS_HOST}/${kind}/d/${published ? 'e/' : ''}${id}`
  const provider = GOOGLE_KINDS[kind]

  if (kind === 'forms') {
    return { provider, src: `${file}/viewform?embedded=true`, href: `${file}/viewform` }
  }
  if (!published) return { provider, src: `${file}/preview`, href: `${file}/edit` }

  return kind === 'document'
    ? { provider, src: `${file}/pub?embedded=true`, href: `${file}/pub` }
    : { provider, src: `${file}/embed`, href: `${file}/pub` }
}

const GOOGLE_MAPS_HOSTS: readonly string[] = ['google.com', 'www.google.com']

/** Far past any real map, short enough that a pasted essay is not a map. */
const MAX_PB_LENGTH = 4096

/**
 * Google Maps — "Share → Embed a map" only. That URL carries the whole map in one opaque `pb`
 * value that cannot be parsed into parts, so it is carried as ONE query value on a constant
 * host and path, re-encoded: whatever it contains, it cannot end the parameter or add another.
 *
 * The fallback link is the same URL. Opened as a page it is a full-window map with Google's
 * own "View larger map" link; there is no other address to derive from `pb`.
 */
const googleMaps = (url: URL): EmbedTarget | null => {
  if (!GOOGLE_MAPS_HOSTS.includes(url.hostname.toLowerCase())) return null
  if (url.pathname !== '/maps/embed') return null

  const pb = url.searchParams.get('pb') ?? ''
  if (pb === '' || pb.length > MAX_PB_LENGTH) return null

  const map = `https://www.google.com/maps/embed?pb=${encodeURIComponent(pb)}`
  return { provider: 'googleMaps', src: map, href: map }
}

/**
 * Dorchester County's GIS school lookup — built and run by the county on its own ArcGIS
 * Enterprise portal (Jason, 2026-12-02). Exactly this host and the Instant Apps "lookup" page;
 * any other app on the portal is refused. ArcGIS item ids are 32 hex characters.
 */
const COUNTY_LOOKUP = 'https://maps.dorchestercounty.net/portal/apps/instant/lookup/index.html'
const COUNTY_HOST = 'maps.dorchestercounty.net'
const COUNTY_PATH = '/portal/apps/instant/lookup/index.html'
const ARCGIS_ID = /^[0-9a-f]{32}$/i

const countyMap = (url: URL): EmbedTarget | null => {
  if (url.hostname.toLowerCase() !== COUNTY_HOST || url.pathname !== COUNTY_PATH) return null

  const id = url.searchParams.get('appid') ?? ''
  if (!ARCGIS_ID.test(id)) return null

  const app = `${COUNTY_LOOKUP}?appid=${id}`
  return { provider: 'countyMap', src: app, href: app }
}

/** Every rule, in no particular order — a URL can match at most one host. */
const PROVIDERS: readonly ((url: URL) => EmbedTarget | null)[] = [
  youtube,
  microsoftForms,
  google,
  googleMaps,
  countyMap,
]

/**
 * The URL an editor's paste points at, or null.
 *
 * "Copy embed code" gives an element, not a URL. Its `src` then goes through the same rules —
 * with `&amp;` read back as `&`, which is how some copies of Microsoft's embed code arrive.
 *
 * ONLY WHEN THE INPUT IS ACTUALLY MARKUP — it has to start with `<`. Searching any string for
 * an iframe would make `data:text/html,<iframe src="https://youtube.com/...">` extract a
 * legitimate URL out of a data URL and hand back a target, laundering the scheme check.
 */
const urlOf = (input: string | null | undefined): URL | null => {
  if (typeof input !== 'string') return null

  const trimmed = input.trim()
  if (trimmed === '') return null

  const markup = trimmed.startsWith('<') ? IFRAME_SRC.exec(trimmed) : null
  const candidate = markup?.[1]?.trim().replaceAll('&amp;', '&') ?? trimmed

  return parse(candidate)
}

/**
 * An editor's pasted string -> the pair of URLs the block renders, or null if it is not on the
 * list.
 *
 * Returning null rather than throwing, for the reason `src/content/blocks.ts` gives: this runs
 * over content whose shape nobody can enforce, and the caller's answer to "not allowed" is to
 * drop the block, never to fail a build.
 *
 * EVERYTHING ELSE ON THE URL IS DROPPED — playlists, `si=` and `usp=` share tracking, a deck's
 * timing. None of it is something an editor chose to publish.
 */
export const toEmbedTarget = (input: string | null | undefined): EmbedTarget | null => {
  const url = urlOf(input)
  if (url === null) return null

  for (const rule of PROVIDERS) {
    const target = rule(url)
    if (target !== null) return target
  }
  return null
}

const hostIs = (url: URL, ...hosts: string[]): boolean =>
  hosts.includes(url.hostname.toLowerCase().replace(/^www\./, ''))

/**
 * What to tell an editor about a paste, or null when it is fine. The field validator's words.
 *
 * A refusal that only says "not allowed" reads as broken software (`04` §2.1). Where the
 * editor is one step from a link that works, the message names that step.
 */
export const embedProblem = (input: string | null | undefined): string | null => {
  if (typeof input !== 'string' || input.trim() === '') return 'Paste a link or embed code.'
  if (toEmbedTarget(input) !== null) return null

  const url = urlOf(input)

  if (url !== null) {
    if (
      hostIs(url, 'maps.app.goo.gl') ||
      (hostIs(url, 'goo.gl') && url.pathname.startsWith('/maps')) ||
      (hostIs(url, 'google.com') && url.pathname.startsWith('/maps'))
    ) {
      return 'To add a Google map, open it in Google Maps, choose Share, then Embed a map, then Copy HTML, and paste that here.'
    }
    if (hostIs(url, 'forms.gle', 'goo.gl')) {
      return 'That is a short link, and we need the full address. Open it in your browser and copy the address bar, or paste the embed code instead.'
    }
    if (
      MICROSOFT_FORMS_HOSTS.includes(url.hostname.toLowerCase()) &&
      url.pathname.toLowerCase().includes('designpage')
    ) {
      return 'That is the link for editing the form. In Microsoft Forms, choose Collect responses, copy the link, and paste that here.'
    }
  }

  return 'That is not something the district can add. You can add YouTube videos, Microsoft Forms, Google Forms, Docs, Slides and Maps, and the county’s school lookup map.'
}
