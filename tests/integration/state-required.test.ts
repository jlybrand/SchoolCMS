import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { getStateRequired } from '@/content/state-required'
import { STATE_REQUIRED_ITEMS } from '@/content/state-required-list'
import { getTenantByHostname } from '@/content/tenants'

import { getTestPayload, isDenied, seed, type Fixtures } from '../helpers/payload'

/**
 * STATE-REQUIRED INFORMATION (Jason, 2026-12-17), inside real Payload: the district's form alone, its pickers
 * holding to the district's own pages, and every site — a school's included — reaching the district's
 * addresses. The mapping is `tests/unit/content/state-required.test.ts`.
 */
let payload: Payload
let f: Fixtures

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

const districtPage = async (slug: string) =>
  (
    await payload.create({
      collection: 'pages',
      data: {
        tenant: f.districtTenant,
        title: slug,
        slug,
        visibility: 'public',
        _status: 'published',
      } as never,
      // Publishing takes someone who may publish (the publish gate).
      user: f.districtAdmin,
      overrideAccess: true,
    })
  ).id

describe('the district’s form', () => {
  it('a school manager may neither read nor change it', async () => {
    expect(
      await isDenied(() =>
        payload.findGlobal({ slug: 'state-required', user: f.managerA, overrideAccess: false }),
      ),
    ).toBe(true)
    expect(
      await isDenied(() =>
        payload.updateGlobal({
          slug: 'state-required',
          data: { orientationPercent: 1 } as never,
          user: f.managerA,
          overrideAccess: false,
        }),
      ),
    ).toBe(true)
  })

  it('starts with the sixteen items, A to Z, for the district to fill in', () => {
    // The form's starting list (a test database keeps the form between runs, so not what is stored now).
    const items = payload.config.globals
      .find(({ slug }) => slug === 'state-required')
      ?.fields.find((field) => 'name' in field && field.name === 'items') as
      { defaultValue?: { label: string }[] } | undefined
    expect(items?.defaultValue?.map(({ label }) => label)).toEqual(STATE_REQUIRED_ITEMS)
    expect(STATE_REQUIRED_ITEMS).toHaveLength(16)
  })

  it('its pickers hold to the district’s own pages', async () => {
    expect(
      await isDenied(() =>
        payload.updateGlobal({
          slug: 'state-required',
          data: { page: f.publishedPageA } as never,
          user: f.districtAdmin,
          overrideAccess: false,
        }),
      ),
    ).toBe(true)
  })
})

describe('on the sites', () => {
  it('the district’s own site has its paths; a school’s has the district’s whole addresses', async () => {
    const [budget, shows] = [
      await districtPage('budget-state'),
      await districtPage('state-required'),
    ]
    await payload.updateGlobal({
      slug: 'state-required',
      data: {
        page: shows,
        orientationPercent: 86,
        items: [
          { label: 'Annual budget', linkType: 'page', page: budget },
          { label: 'Sex offender registry', linkType: 'address', href: 'https://sor.sled.sc.gov' },
          { label: 'Nothing yet', linkType: 'page' },
        ],
      } as never,
      user: f.districtAdmin,
      overrideAccess: false,
    })

    const district = (await getTenantByHostname('localhost'))!
    const school = (await getTenantByHostname('a.localhost'))!
    const own = await getStateRequired({ tenant: district, locale: 'en' })
    expect(own).toEqual({
      items: [
        { label: 'Annual budget', href: '/budget-state', kind: 'page' },
        { label: 'Sex offender registry', href: 'https://sor.sled.sc.gov', kind: 'address' },
      ],
      orientationPercent: 86,
      pageHref: '/state-required',
    })
    const theirs = await getStateRequired({ tenant: school, locale: 'en' })
    expect(theirs.pageHref).toMatch(/^https?:\/\/localhost(:\d+)?\/state-required$/)
    expect(theirs.items[0]!.href).toMatch(/^https?:\/\/localhost(:\d+)?\/budget-state$/)
  })
})
