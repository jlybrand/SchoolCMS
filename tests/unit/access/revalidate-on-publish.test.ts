import { describe, expect, it, vi } from 'vitest'

import {
  makeRevalidateOnPublish,
  fileRevalidationTargets,
  makeRevalidateFile,
  makeRevalidateOwnSite,
  syndicationTargets,
  tenantSitePath,
} from '@/collections/hooks/revalidate-on-publish'

/**
 * "The district approves … and it goes live within seconds" (`05` Phase 4 exit).
 *
 * Public pages are ISR with `revalidate = 3600`, so without this an approved page could wait an
 * hour. On a publish, the hook revalidates the owning school's whole site: the page itself,
 * and every menu, section list and sitemap that names it. One tenant, never all 28 — over-
 * purging is the other failure mode `src/lib/cache-tags.ts` warns about.
 */

const hostnames: Record<string, string> = { '2': 'a.localhost', '3': 'b.localhost' }

const setup = () => {
  const revalidate = vi.fn()
  const logError = vi.fn()
  const logDebug = vi.fn()
  const hook = makeRevalidateOnPublish({
    revalidate,
    hostnameFor: async (tenantId) => hostnames[String(tenantId)] ?? null,
  })
  const req = { payload: { logger: { error: logError, debug: logDebug } } }
  const run = (doc: Record<string, unknown>, previousDoc?: Record<string, unknown>) =>
    hook({ doc, previousDoc, req } as never)
  return { revalidate, logError, logDebug, run }
}

describe('tenantSitePath', () => {
  it('is the rewrite target root for the school, every locale beneath it', () => {
    expect(tenantSitePath('a.localhost')).toBe('/sites/a.localhost')
  })

  it('encodes the hostname the way the proxy does', () => {
    expect(tenantSitePath('weird host')).toBe('/sites/weird%20host')
  })
})

describe('revalidateOnPublish', () => {
  it('a publish revalidates the owning school, layout-deep', async () => {
    const { revalidate, run } = setup()
    const doc = { id: 1, tenant: 2, _status: 'published' }
    await expect(run(doc)).resolves.toBe(doc)
    expect(revalidate).toHaveBeenCalledExactlyOnceWith('/sites/a.localhost', 'layout')
  })

  it('reads a populated tenant', async () => {
    const { revalidate, run } = setup()
    await run({ id: 1, tenant: { id: 3 }, _status: 'published' })
    expect(revalidate).toHaveBeenCalledExactlyOnceWith('/sites/b.localhost', 'layout')
  })

  it('a draft save revalidates nothing — the public site has not changed', async () => {
    const { revalidate, run } = setup()
    await run({ id: 1, tenant: 2, _status: 'draft' }, { _status: 'published' })
    expect(revalidate).not.toHaveBeenCalled()
  })

  /**
   * UNPUBLISH (Jason, 2026-10-29: the page toolbar's Unpublish). Payload sends it as a save
   * with `_status: 'draft'` and no draft flag, so it reaches this hook looking like a draft
   * save. What differs is the live record: after a draft save it is still published, after an
   * unpublish it is not — and then the page must leave the site now, not in an hour.
   */
  it('an unpublish revalidates — the live record is no longer published', async () => {
    const revalidate = vi.fn()
    const stillLive = vi.fn(async () => false)
    const hook = makeRevalidateOnPublish({
      revalidate,
      hostnameFor: async (tenantId) => hostnames[String(tenantId)] ?? null,
      stillLive,
    })
    const req = { payload: { logger: { error: vi.fn(), debug: vi.fn() } } }
    await hook({
      doc: { id: 1, tenant: 2, _status: 'draft' },
      previousDoc: { _status: 'published' },
      req,
    } as never)
    expect(revalidate).toHaveBeenCalledExactlyOnceWith('/sites/a.localhost', 'layout')
  })

  it('a draft save over a published page is not an unpublish', async () => {
    const revalidate = vi.fn()
    const hook = makeRevalidateOnPublish({
      revalidate,
      hostnameFor: async (tenantId) => hostnames[String(tenantId)] ?? null,
      stillLive: async () => true,
    })
    const req = { payload: { logger: { error: vi.fn(), debug: vi.fn() } } }
    await hook({
      doc: { id: 1, tenant: 2, _status: 'draft' },
      previousDoc: { _status: 'published' },
      req,
    } as never)
    expect(revalidate).not.toHaveBeenCalled()
  })

  it('never asks about a page that was not published before — nothing could have left the site', async () => {
    const stillLive = vi.fn(async () => false)
    const hook = makeRevalidateOnPublish({
      revalidate: vi.fn(),
      hostnameFor: async () => 'a.localhost',
      stillLive,
    })
    const req = { payload: { logger: { error: vi.fn(), debug: vi.fn() } } }
    await hook({
      doc: { id: 1, tenant: 2, _status: 'draft' },
      previousDoc: { _status: 'draft' },
      req,
    } as never)
    expect(stillLive).not.toHaveBeenCalled()
  })

  it('an unknown tenant revalidates nothing and logs, rather than purging everything', async () => {
    const { revalidate, logError, run } = setup()
    await run({ id: 1, tenant: 99, _status: 'published' })
    expect(revalidate).not.toHaveBeenCalled()
    expect(logError).toHaveBeenCalledOnce()
  })

  it('a failing revalidation never fails the publish — it logs, and the hour-long ISR is the floor', async () => {
    const { revalidate, logError, run } = setup()
    revalidate.mockRejectedValue(new Error('cache unreachable'))
    const doc = { id: 1, tenant: 2, _status: 'published' }
    await expect(run(doc)).resolves.toBe(doc)
    expect(logError).toHaveBeenCalledOnce()
  })

  it('outside a Next request (the seed, the test suite) it notes the skip at debug, not as an error', async () => {
    const { revalidate, logError, logDebug, run } = setup()
    revalidate.mockRejectedValue(
      new Error('Invariant: static generation store missing in revalidatePath /sites/a.localhost'),
    )
    await run({ id: 1, tenant: 2, _status: 'published' })
    expect(logError).not.toHaveBeenCalled()
    expect(logDebug).toHaveBeenCalledOnce()
  })
})

/**
 * An announcement is on more sites than its own: every site it is shared with lists it
 * (`02` §6). Publishing it refreshes all of them — including a site it was just taken OFF, or
 * that site keeps listing it for an hour.
 */
describe('syndicationTargets', () => {
  const ALL = ['1', '2', '3', '4']

  it('this site only: the owner', () => {
    expect(
      syndicationTargets({ tenant: 2, syndication: { scope: 'this-tenant' } }, null, ALL),
    ).toEqual(['2'])
    expect(syndicationTargets({ tenant: 2 }, null, ALL)).toEqual(['2'])
  })

  it('every school site: every site', () => {
    expect(
      syndicationTargets({ tenant: 1, syndication: { scope: 'district-wide' } }, null, ALL),
    ).toEqual(ALL)
  })

  it('chosen sites: the owner and those', () => {
    expect(
      syndicationTargets(
        { tenant: { id: 1 }, syndication: { scope: 'selected', syndicatedTo: [3, { id: 4 }] } },
        null,
        ALL,
      ),
    ).toEqual(['1', '3', '4'])
  })

  it('the sites it was on BEFORE this write too', () => {
    expect(
      syndicationTargets(
        { tenant: 1, syndication: { scope: 'this-tenant' } },
        { tenant: 1, syndication: { scope: 'selected', syndicatedTo: [3] } },
        ALL,
      ),
    ).toEqual(['1', '3'])
  })
})

describe('revalidateOnPublish with several sites', () => {
  it('revalidates every site the targets name, each once', async () => {
    const revalidate = vi.fn()
    const hook = makeRevalidateOnPublish({
      revalidate,
      hostnameFor: async (tenantId) => hostnames[String(tenantId)] ?? null,
      targetsFor: async () => ['2', '3', '2'],
    })
    const req = { payload: { logger: { error: vi.fn(), debug: vi.fn() } } }
    await hook({ doc: { id: 9, tenant: 2, _status: 'published' }, req } as never)
    expect(revalidate.mock.calls).toEqual([
      ['/sites/a.localhost', 'layout'],
      ['/sites/b.localhost', 'layout'],
    ])
  })
})

/**
 * A library file changed or replaced (Jason, 2026-11-16): its own site — where its Image, Hero and
 * Document list sections are — and every site listing an announcement that uses it as its image.
 */
describe('fileRevalidationTargets', () => {
  const ALL_SITES = ['1', '2', '3']

  it('its own site, alone, when no announcement uses it', () => {
    expect(fileRevalidationTargets({ tenant: 2 }, [], ALL_SITES)).toEqual(['2'])
  })

  it('plus every site that lists an announcement using it — shared ones included', () => {
    expect(
      fileRevalidationTargets(
        { tenant: 2 },
        [
          { tenant: 2, syndication: { scope: 'selected', syndicatedTo: [3] } },
          { tenant: 2, syndication: { scope: 'this-tenant' } },
        ],
        ALL_SITES,
      ).sort(),
    ).toEqual(['2', '3'])
    expect(
      fileRevalidationTargets(
        { tenant: 1 },
        [{ tenant: 1, syndication: { scope: 'district-wide' } }],
        ALL_SITES,
      ).sort(),
    ).toEqual(['1', '2', '3'])
  })

  it('a file with no site refreshes nothing', () => {
    expect(fileRevalidationTargets({}, [], ALL_SITES)).toEqual([])
  })
})

describe('makeRevalidateFile — a changed, replaced or removed file', () => {
  const req = (posts: unknown[]) => ({
    payload: {
      logger: { error: vi.fn(), debug: vi.fn() },
      find: vi.fn(async ({ collection }: { collection: string }) =>
        collection === 'posts' ? { docs: posts } : { docs: [{ id: 1 }, { id: 2 }, { id: 3 }] },
      ),
    },
  })

  it('refreshes its own site and every site listing an announcement that uses it — each once', async () => {
    const revalidate = vi.fn()
    const hook = makeRevalidateFile({
      revalidate,
      hostnameFor: async (tenantId) => hostnames[String(tenantId)] ?? null,
    })
    await hook({
      doc: { id: 31, tenant: 2 },
      req: req([{ tenant: 2, syndication: { scope: 'selected', syndicatedTo: [3] } }]),
    } as never)
    expect(revalidate.mock.calls.sort()).toEqual([
      ['/sites/a.localhost', 'layout'],
      ['/sites/b.localhost', 'layout'],
    ])
  })

  it('never fails the write — a refresh that throws is logged, the file saved', async () => {
    const hook = makeRevalidateFile({
      revalidate: () => {
        throw new Error('boom')
      },
      hostnameFor: async (tenantId) => hostnames[String(tenantId)] ?? null,
    })
    const r = req([])
    const doc = { id: 31, tenant: 2 }
    await expect(hook({ doc, req: r } as never)).resolves.toBe(doc)
    expect(r.payload.logger.error).toHaveBeenCalled()
  })
})

describe('makeRevalidateOwnSite — a site’s settings (its colors, name, logo) changed', () => {
  // Site settings have no drafts: every save is what the site shows (Jason, 2026-12-10: colors
  // moved here, and a color change should show in seconds, not within the hour).
  it('refreshes that site, layout-deep — its pages and its /theme.css', async () => {
    const revalidate = vi.fn()
    const hook = makeRevalidateOwnSite({
      revalidate,
      hostnameFor: async (tenantId) => hostnames[String(tenantId)] ?? null,
    })
    const doc = { id: 5, tenant: 3 }
    await expect(
      hook({ doc, req: { payload: { logger: { error: vi.fn(), debug: vi.fn() } } } } as never),
    ).resolves.toBe(doc)
    expect(revalidate.mock.calls).toEqual([['/sites/b.localhost', 'layout']])
  })

  it('never fails the write — a refresh that throws is logged, the settings saved', async () => {
    const error = vi.fn()
    const hook = makeRevalidateOwnSite({
      revalidate: () => {
        throw new Error('boom')
      },
      hostnameFor: async (tenantId) => hostnames[String(tenantId)] ?? null,
    })
    const doc = { id: 5, tenant: 3 }
    await expect(
      hook({ doc, req: { payload: { logger: { error, debug: vi.fn() } } } } as never),
    ).resolves.toBe(doc)
    expect(error).toHaveBeenCalled()
  })
})
