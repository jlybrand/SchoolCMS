import type { Payload, PayloadRequest } from 'payload'

import { contactFromSettings } from './contact-info'

/**
 * The publish gate runs whatever `overrideAccess` says, and only the district may publish: a request
 * identity for this run, as the seed's (`scripts/seed.ts`), never stored.
 */
const asDistrict = { id: 0, roles: ['district-admin'] } as unknown as PayloadRequest['user']

/**
 * THE ONE-TIME MOVE (Jason, 2026-12-15): each site's contact details, from Site settings to the record
 * its form keeps. Published as they are, since they are already live. `pnpm contact:move`.
 *
 * Idempotent: a site that has a record is left alone, whatever it says. Site settings keeps its old
 * values, hidden, until they are dropped. Returns the sites moved, by name.
 */
export const moveContactInfo = async (payload: Payload): Promise<string[]> => {
  const all = { pagination: false, depth: 0, overrideAccess: true } as const
  const [{ docs: sites }, { docs: settings }, { docs: records }] = await Promise.all([
    payload.find({ collection: 'tenants', ...all }),
    payload.find({ collection: 'settings', ...all }),
    payload.find({ collection: 'contact-info', draft: true, ...all }),
  ])
  const siteOf = (doc: { tenant?: unknown }) => String(doc.tenant)
  const done = new Set(records.map((doc) => siteOf(doc as { tenant?: unknown })))
  const held = new Map(settings.map((doc) => [siteOf(doc as { tenant?: unknown }), doc]))

  const moved: string[] = []
  for (const site of sites) {
    const details = contactFromSettings(held.get(String(site.id)))
    if (done.has(String(site.id)) || Object.keys(details).length === 0) continue
    await payload.create({
      collection: 'contact-info',
      data: { tenant: site.id, ...details, _status: 'published' } as never,
      overrideAccess: true,
      user: asDistrict,
    })
    moved.push(site.name)
  }
  return moved
}
