import { describe, expect, it } from 'vitest'

import { EMBED_HOST, embedProblem, toEmbedTarget } from '@/lib/embed-url'

/**
 * The embed URL normalizer (`02` §7, `07` §6, `03` §3.1).
 *
 * ============================================================================
 * THE ALLOWLIST APPLIES TO WHAT WE RENDER, NOT TO WHAT AN EDITOR TYPED.
 * ============================================================================
 *
 * `02` §7 and `07` §6 both say the same thing — domain allowlist, no free-form iframe source —
 * and the naive reading of that is a host check on the pasted string. This function does not
 * do that. It EXTRACTS the video id and REBUILDS the URL, so the rendered `src` is a string
 * this file constructed rather than one a person supplied. A host check alone would still be
 * putting attacker-influenced text into a frame source.
 *
 * The second reason is plain usability (`04` §2.1): a school manager pastes whatever the share
 * dialog gave them — a short link, a timestamped link, a whole `<iframe>` element. A validator
 * rejects all three and reads as broken software. A normalizer accepts them.
 *
 * Test-first per CLAUDE.md: this is a mapper, and it is the security boundary for the block.
 */

const ID = 'dQw4w9WgXcQ'
const embed = (id: string, params = '') => `https://${EMBED_HOST}/embed/${id}${params}`
const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`

describe('toEmbedTarget — the shapes an editor actually pastes', () => {
  it('accepts a standard watch URL', () => {
    expect(toEmbedTarget(watch(ID))).toEqual({
      provider: 'youtube',
      src: embed(ID),
      href: watch(ID),
    })
  })

  it('accepts a youtu.be short link', () => {
    expect(toEmbedTarget(`https://youtu.be/${ID}`)?.src).toBe(embed(ID))
  })

  it('accepts an embed URL, including one already on the privacy host', () => {
    expect(toEmbedTarget(`https://www.youtube.com/embed/${ID}`)?.src).toBe(embed(ID))
    expect(toEmbedTarget(embed(ID))?.src).toBe(embed(ID))
  })

  /** Board meetings and graduations are streamed; the link YouTube gives afterwards is /live/. */
  it('accepts a live URL', () => {
    expect(toEmbedTarget(`https://www.youtube.com/live/${ID}`)?.src).toBe(embed(ID))
  })

  it('accepts a shorts URL', () => {
    expect(toEmbedTarget(`https://www.youtube.com/shorts/${ID}`)?.src).toBe(embed(ID))
  })

  it('accepts the mobile and bare-domain hosts', () => {
    expect(toEmbedTarget(`https://m.youtube.com/watch?v=${ID}`)?.src).toBe(embed(ID))
    expect(toEmbedTarget(`https://youtube.com/watch?v=${ID}`)?.src).toBe(embed(ID))
  })

  /**
   * "Copy embed code" is one of the two buttons in YouTube's share dialog, so half the people
   * who reach for it arrive with an element rather than a URL. Rejecting that is a support
   * ticket, and the `src` inside it is parsed by exactly the same rules as anything else.
   */
  it('accepts a whole iframe element pasted from the share dialog', () => {
    const markup = `<iframe width="560" height="315" src="https://www.youtube.com/embed/${ID}?si=xyz" title="YouTube video player" allowfullscreen></iframe>`
    expect(toEmbedTarget(markup)?.src).toBe(embed(ID))
  })

  it('tolerates surrounding whitespace and a missing scheme', () => {
    expect(toEmbedTarget(`  ${watch(ID)}  `)?.src).toBe(embed(ID))
    expect(toEmbedTarget(`www.youtube.com/watch?v=${ID}`)?.src).toBe(embed(ID))
  })
})

describe('toEmbedTarget — the start time', () => {
  /** "Start at" is a checkbox in the share dialog, so the timestamp arrives on the URL. */
  it('carries a start time through as seconds', () => {
    expect(toEmbedTarget(`${watch(ID)}&t=90`)?.src).toBe(embed(ID, '?start=90'))
    expect(toEmbedTarget(`https://youtu.be/${ID}?t=90s`)?.src).toBe(embed(ID, '?start=90'))
  })

  it('understands the minutes-and-seconds form', () => {
    expect(toEmbedTarget(`${watch(ID)}&t=1m30s`)?.src).toBe(embed(ID, '?start=90'))
    expect(toEmbedTarget(`${watch(ID)}&t=1h2m3s`)?.src).toBe(embed(ID, '?start=3723'))
  })

  it('ignores a start time it cannot read rather than refusing the video', () => {
    expect(toEmbedTarget(`${watch(ID)}&t=soon`)?.src).toBe(embed(ID))
    expect(toEmbedTarget(`${watch(ID)}&t=-5`)?.src).toBe(embed(ID))
  })

  /**
   * Everything else on the URL is dropped. A playlist is a different affordance from a video
   * and `si=` is a share-tracking parameter — neither is something an editor chose to publish.
   */
  it('drops every other parameter, including playlists and share tracking', () => {
    expect(toEmbedTarget(`${watch(ID)}&list=PLabc&si=xyz&feature=share`)?.src).toBe(embed(ID))
  })
})

describe('toEmbedTarget — what it refuses', () => {
  it('refuses a host that is not on the list', () => {
    for (const url of [
      'https://vimeo.com/123456789',
      'https://www.dailymotion.com/video/x8abcd',
      'https://example.test/embed/dQw4w9WgXcQ',
    ]) {
      expect(toEmbedTarget(url), url).toBeNull()
    }
  })

  /**
   * THE SUFFIX ATTACK. `endsWith('youtube.com')` and `includes('youtube.com')` both pass these,
   * which is why the host is matched exactly or as a subdomain and never as a substring.
   */
  it('refuses a host that merely contains the allowed one', () => {
    for (const host of [
      'youtube.com.evil.test',
      'notyoutube.com',
      'youtube.com.evil.test:443',
      'evil.test/www.youtube.com',
    ]) {
      expect(toEmbedTarget(`https://${host}/watch?v=${ID}`), host).toBeNull()
    }
  })

  it('refuses a non-http scheme', () => {
    for (const url of [
      `javascript:alert(1)//www.youtube.com/watch?v=${ID}`,
      `data:text/html,<iframe src="${watch(ID)}">`,
      `//www.youtube.com/watch?v=${ID}`,
    ]) {
      expect(toEmbedTarget(url), url).toBeNull()
    }
  })

  /**
   * Every YouTube id is eleven characters from a fixed alphabet. Any other length means this
   * function misparsed the URL, and a misparse must fail rather than build a frame source out
   * of whatever it found. If YouTube ever changes that, this test is where it surfaces.
   */
  it('refuses anything that is not a well-formed video id', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=',
      'https://www.youtube.com/watch?v=tooshort',
      'https://www.youtube.com/watch?v=dQw4w9WgXcQextra',
      'https://www.youtube.com/watch?v=dQw4w9WgXc%2F',
      'https://www.youtube.com/',
      'https://youtu.be/',
    ]) {
      expect(toEmbedTarget(url), url).toBeNull()
    }
  })

  it('never throws, whatever it is handed', () => {
    for (const value of [null, undefined, '', '   ', 'not a url', '<iframe>', 'https://']) {
      expect(() => toEmbedTarget(value as string), String(value)).not.toThrow()
      expect(toEmbedTarget(value as string), String(value)).toBeNull()
    }
  })
})

describe('toEmbedTarget — the two URLs it returns', () => {
  /**
   * `src` is always the privacy host: no tracking cookie is set unless the visitor plays the
   * video. `03` §3.3 flags third-party tracking on pages visited by minors as a district
   * policy question — taking the privacy-preserving host by default keeps `Embed` out of it.
   */
  it('always renders through the no-cookie host', () => {
    expect(EMBED_HOST).toBe('www.youtube-nocookie.com')
    expect(toEmbedTarget(watch(ID))?.src.startsWith(`https://${EMBED_HOST}/`)).toBe(true)
  })

  /**
   * `href` is the canonical watch page, not the embed URL. It is the visible fallback `07` §6
   * requires: somewhere to go when the frame is blocked, fails, or is unusable — and an embed
   * URL opened as a page is a bare player with no title, description or captions menu.
   */
  it('points the fallback link at the watch page', () => {
    expect(toEmbedTarget(`https://youtu.be/${ID}?t=90`)?.href).toBe(watch(ID))
  })
})

/**
 * ============================================================================
 * THE PROVIDERS BEYOND YOUTUBE (Jason, 2026-12-02).
 * ============================================================================
 *
 * Microsoft Forms, Google Forms, Docs, Slides and Maps, and the county's GIS school lookup.
 * Every one follows YouTube's rule: the id is EXTRACTED and the frame URL REBUILT from
 * constants, so nothing an editor typed reaches `src` except an id that matched a fixed
 * alphabet. The shapes below are the ones each vendor's Share / Embed dialog hands out.
 */

const MS_SHORT = 'A1b2C3d4E5'
const MS_LONG = 'DQSIkWdsW0yxEjajBLZtrQAAAAAAAAAAAAa__abcdUNEhUMlhaNTdDN1ZRWTRBRTlKMU5HRUdQUi4u'

describe('toEmbedTarget — Microsoft Forms', () => {
  it('accepts the short link from "Collect responses"', () => {
    expect(toEmbedTarget(`https://forms.office.com/r/${MS_SHORT}`)).toEqual({
      provider: 'microsoftForms',
      src: `https://forms.office.com/r/${MS_SHORT}?embed=true`,
      href: `https://forms.office.com/r/${MS_SHORT}`,
    })
  })

  it('accepts the long response-page link', () => {
    expect(
      toEmbedTarget(
        `https://forms.office.com/Pages/ResponsePage.aspx?id=${MS_LONG}&origin=lprLink`,
      ),
    ).toEqual({
      provider: 'microsoftForms',
      src: `https://forms.office.com/Pages/ResponsePage.aspx?id=${MS_LONG}&embed=true`,
      href: `https://forms.office.com/Pages/ResponsePage.aspx?id=${MS_LONG}`,
    })
  })

  /** The embed code Forms hands out, including the `&amp;` some copies of it carry. */
  it('accepts the embed code', () => {
    const markup = `<iframe width="640px" height="480px" src="https://forms.office.com/Pages/ResponsePage.aspx?id=${MS_LONG}&amp;embed=true" frameborder="0" marginwidth="0" marginheight="0" style="border: none; max-width:100%; max-height:100vh" allowfullscreen webkitallowfullscreen mozallowfullscreen msallowfullscreen> </iframe>`
    expect(toEmbedTarget(markup)?.src).toBe(
      `https://forms.office.com/Pages/ResponsePage.aspx?id=${MS_LONG}&embed=true`,
    )
  })

  /** Microsoft serves Forms from three hosts; the frame stays on the one the editor used. */
  it('keeps the Microsoft host it was given', () => {
    expect(toEmbedTarget(`https://forms.microsoft.com/r/${MS_SHORT}`)?.src).toBe(
      `https://forms.microsoft.com/r/${MS_SHORT}?embed=true`,
    )
    expect(toEmbedTarget(`https://forms.cloud.microsoft/r/${MS_SHORT}`)?.src).toBe(
      `https://forms.cloud.microsoft/r/${MS_SHORT}?embed=true`,
    )
  })

  it('refuses a form id with characters an id never has, and an editing link', () => {
    for (const url of [
      'https://forms.office.com/r/abc<script>',
      'https://forms.office.com/r/',
      'https://forms.office.com/Pages/ResponsePage.aspx?id=',
      `https://forms.office.com/Pages/ResponsePage.aspx?id=${MS_LONG}%22onload%3D`,
      `https://forms.office.com/Pages/DesignPageV2.aspx?subpage=design&id=${MS_LONG}`,
      `https://office.com.evil.test/r/${MS_SHORT}`,
      `https://evil.forms.office.com/r/${MS_SHORT}`,
    ]) {
      expect(toEmbedTarget(url), url).toBeNull()
    }
  })
})

const GFORM = '1FAIpQLSfD3x_abcdefghijklmnopqrstuvwxyz0123456789-ABCDEFG'
const GDOC = '1aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789_-abcd'
const GPUB =
  '2PACX-1vT_abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-abcdefghijklmn'

describe('toEmbedTarget — Google Forms', () => {
  it('accepts the "Send" link', () => {
    expect(
      toEmbedTarget(`https://docs.google.com/forms/d/e/${GFORM}/viewform?usp=sf_link`),
    ).toEqual({
      provider: 'googleForms',
      src: `https://docs.google.com/forms/d/e/${GFORM}/viewform?embedded=true`,
      href: `https://docs.google.com/forms/d/e/${GFORM}/viewform`,
    })
  })

  it('accepts the embed code', () => {
    const markup = `<iframe src="https://docs.google.com/forms/d/e/${GFORM}/viewform?embedded=true" width="640" height="1200" frameborder="0" marginheight="0" marginwidth="0">Loading…</iframe>`
    expect(toEmbedTarget(markup)?.provider).toBe('googleForms')
  })

  /** A signed-in editor's link carries the account slot: `/forms/u/1/d/...`. */
  it('ignores the account slot in the path', () => {
    expect(toEmbedTarget(`https://docs.google.com/forms/u/1/d/e/${GFORM}/viewform`)?.src).toBe(
      `https://docs.google.com/forms/d/e/${GFORM}/viewform?embedded=true`,
    )
  })

  /** The address bar while editing. Google sends a visitor to the response form from it. */
  it('accepts the editing link and renders the response form', () => {
    expect(toEmbedTarget(`https://docs.google.com/forms/d/${GDOC}/edit`)).toEqual({
      provider: 'googleForms',
      src: `https://docs.google.com/forms/d/${GDOC}/viewform?embedded=true`,
      href: `https://docs.google.com/forms/d/${GDOC}/viewform`,
    })
  })
})

describe('toEmbedTarget — Google Docs', () => {
  it('accepts a sharing link and renders the preview', () => {
    expect(toEmbedTarget(`https://docs.google.com/document/d/${GDOC}/edit?usp=sharing`)).toEqual({
      provider: 'googleDocs',
      src: `https://docs.google.com/document/d/${GDOC}/preview`,
      href: `https://docs.google.com/document/d/${GDOC}/edit`,
    })
  })

  it('accepts a "Publish to the web" link', () => {
    expect(toEmbedTarget(`https://docs.google.com/document/d/e/${GPUB}/pub`)).toEqual({
      provider: 'googleDocs',
      src: `https://docs.google.com/document/d/e/${GPUB}/pub?embedded=true`,
      href: `https://docs.google.com/document/d/e/${GPUB}/pub`,
    })
  })
})

describe('toEmbedTarget — Google Slides', () => {
  it('accepts a sharing link and renders the preview', () => {
    expect(toEmbedTarget(`https://docs.google.com/presentation/d/${GDOC}/edit#slide=id.p`)).toEqual(
      {
        provider: 'googleSlides',
        src: `https://docs.google.com/presentation/d/${GDOC}/preview`,
        href: `https://docs.google.com/presentation/d/${GDOC}/edit`,
      },
    )
  })

  it('accepts the published embed code, dropping its timing options', () => {
    const markup = `<iframe src="https://docs.google.com/presentation/d/e/${GPUB}/embed?start=true&loop=true&delayms=3000" frameborder="0" width="960" height="569" allowfullscreen="true"></iframe>`
    expect(toEmbedTarget(markup)).toEqual({
      provider: 'googleSlides',
      src: `https://docs.google.com/presentation/d/e/${GPUB}/embed`,
      href: `https://docs.google.com/presentation/d/e/${GPUB}/pub`,
    })
  })
})

describe('toEmbedTarget — what Google links it refuses', () => {
  it('refuses Google file types nobody asked for, and malformed ids', () => {
    for (const url of [
      `https://docs.google.com/spreadsheets/d/${GDOC}/edit`,
      `https://docs.google.com/document/d/short/edit`,
      `https://docs.google.com/document/d/${GDOC}%2F..%2F/edit`,
      `https://docs.google.com/document/`,
      `https://drive.google.com/file/d/${GDOC}/view`,
      `https://docs.google.com.evil.test/document/d/${GDOC}/edit`,
    ]) {
      expect(toEmbedTarget(url), url).toBeNull()
    }
  })
})

const PB =
  '!1m18!1m12!1m3!1d3341.2!2d-80.2!3d33.0!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x88fe8f%3A0x1234!2sSummerville%20High%20School!5e0!3m2!1sen!2sus!4v1700000000000!5m2!1sen!2sus'
const MAP = `https://www.google.com/maps/embed?pb=${PB}`

describe('toEmbedTarget — Google Maps', () => {
  /**
   * Google Maps embeds only through "Share → Embed a map", whose URL carries the whole map in an
   * opaque `pb` value. It cannot be parsed into parts, so it is carried as ONE query value on a
   * constant host and path — re-encoded, so it cannot end the parameter or the attribute.
   */
  it('accepts the "Embed a map" code', () => {
    const markup = `<iframe src="${MAP}" width="600" height="450" style="border:0;" allowfullscreen="" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`
    expect(toEmbedTarget(markup)).toEqual({ provider: 'googleMaps', src: MAP, href: MAP })
  })

  it('cannot be made to carry a second parameter or leave the attribute', () => {
    const target = toEmbedTarget(`https://www.google.com/maps/embed?pb=!1m2%26q%3Devil%22x`)
    expect(target?.src).toBe('https://www.google.com/maps/embed?pb=!1m2%26q%3Devil%22x')
    expect(new URL(target?.src ?? '').searchParams.get('q')).toBeNull()
  })

  it('refuses a map link that is not the embed, and an empty map', () => {
    for (const url of [
      'https://www.google.com/maps/place/Summerville+High+School/@33.0,-80.2,17z',
      'https://maps.app.goo.gl/AbCdEf123',
      'https://www.google.com/maps/embed',
      'https://www.google.com/maps/embed?pb=',
      `https://www.google.com.evil.test/maps/embed?pb=${PB}`,
      `https://www.google.com/maps/embed/v1/place?key=x&q=y`,
    ]) {
      expect(toEmbedTarget(url), url).toBeNull()
    }
  })
})

const APP = '0123456789abcdef0123456789abcdef'
const LOOKUP = 'https://maps.dorchestercounty.net/portal/apps/instant/lookup/index.html'

describe('toEmbedTarget — the county school lookup', () => {
  /** Built and run by Dorchester County on its own ArcGIS portal (Jason, 2026-12-02). */
  it('accepts the county lookup app', () => {
    expect(toEmbedTarget(`${LOOKUP}?appid=${APP}`)).toEqual({
      provider: 'countyMap',
      src: `${LOOKUP}?appid=${APP}`,
      href: `${LOOKUP}?appid=${APP}`,
    })
  })

  it('drops every other parameter', () => {
    expect(toEmbedTarget(`${LOOKUP}?appid=${APP}&locale=es&find=x`)?.src).toBe(
      `${LOOKUP}?appid=${APP}`,
    )
  })

  it('refuses any other app, path or host on the county portal', () => {
    for (const url of [
      `${LOOKUP}?appid=nothex`,
      `${LOOKUP}`,
      `https://maps.dorchestercounty.net/portal/apps/instant/sidebar/index.html?appid=${APP}`,
      `https://maps.dorchestercounty.net/portal/home/item.html?id=${APP}`,
      `https://evil.maps.dorchestercounty.net/portal/apps/instant/lookup/index.html?appid=${APP}`,
      `https://dorchestercounty.net/portal/apps/instant/lookup/index.html?appid=${APP}`,
    ]) {
      expect(toEmbedTarget(url), url).toBeNull()
    }
  })
})

/**
 * What the editor is told. A refusal that only says "not allowed" reads as broken software
 * (`04` §2.1); where the editor is one step away, the message names the step.
 */
describe('embedProblem', () => {
  it('says nothing about a link it accepts', () => {
    expect(embedProblem(watch(ID))).toBeNull()
    expect(embedProblem(`https://forms.office.com/r/${MS_SHORT}`)).toBeNull()
  })

  it('asks for something when the field is empty', () => {
    expect(embedProblem('   ')).toMatch(/paste/i)
  })

  it('sends a Google short link back to the full address', () => {
    expect(embedProblem('https://forms.gle/AbCdEf123')).toMatch(/full/i)
  })

  it('sends a Google Maps link to "Embed a map"', () => {
    expect(embedProblem('https://maps.app.goo.gl/AbCdEf123')).toMatch(/Embed a map/)
    expect(embedProblem('https://www.google.com/maps/place/Somewhere')).toMatch(/Embed a map/)
  })

  it('sends a Microsoft Forms editing link to "Collect responses"', () => {
    expect(
      embedProblem(`https://forms.office.com/Pages/DesignPageV2.aspx?subpage=design&id=${MS_LONG}`),
    ).toMatch(/Collect responses/)
  })

  it('names what can be added for anything else', () => {
    const message = embedProblem('https://vimeo.com/123456789') ?? ''
    for (const name of ['YouTube', 'Microsoft Forms', 'Google', 'county']) {
      expect(message).toContain(name)
    }
  })
})
