import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { getPageByPath } from '@/content/pages'
import { resolvePageBlocks } from '@/content/resolve-blocks'
import { listActiveTenants } from '@/content/tenants'
import { translatePage } from '@/content/translate'
import type { ContentContext } from '@/content/types'

import { getTestPayload, seed, type Fixtures } from '../helpers/payload'

/**
 * The review hold over the real stack (`08` §8.1, Phase 7 PR 4; Jason, 2026-12-09): a flagged page
 * is English in a Tier 1 language until the district marks that language checked; the check is
 * stamped by the server and logged; and it lapses when the English changes. The rule is unit-tested
 * (`tests/unit/translation/verification.test.ts`).
 */

let payload: Payload
let f: Fixtures

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
}, 120_000)

const words = (text: string) => ({
  blockType: 'richText',
  content: {
    root: {
      type: 'root',
      version: 1,
      children: [{ type: 'paragraph', version: 1, children: [{ type: 'text', version: 1, text }] }],
    },
  },
})

let seq = 0
const flaggedPage = async (flagged = true) => {
  const slug = `enrollment-${Date.now()}-${(seq += 1)}`
  const doc = await payload.create({
    collection: 'pages',
    data: {
      tenant: f.tenantA,
      title: 'Kindergarten enrollment',
      slug,
      visibility: 'public',
      requiresTranslationReview: flagged,
      layout: [words('Bring a birth certificate.')],
      _status: 'published',
    } as never,
    user: f.districtAdmin as never,
    overrideAccess: true,
  })
  return { id: String(doc.id), slug }
}

const spanish = async (slug: string) => {
  const tenant = (await listActiveTenants()).find((t) => t.id === String(f.tenantA))!
  const ctx: ContentContext = { tenant, locale: 'es' }
  const page = (await getPageByPath(ctx, `/${slug}`))!
  const blocks = await resolvePageBlocks(ctx, page.layout, { serverUrl: '' })
  return translatePage(ctx, page, blocks)
}

/** Marked checked as `user` — the district admin unless another (or `null`, nobody) is given. */
const check = (id: string, user: unknown = 'district') =>
  payload.create({
    collection: 'translation-verifications',
    data: { docCollection: 'pages', docId: id, locale: 'es' } as never,
    user: (user === 'district' ? f.districtAdmin : (user ?? undefined)) as never,
    overrideAccess: false,
  })

describe('the hold', () => {
  it('a flagged page is English, with a notice, until the district checks it', async () => {
    const { id, slug } = await flaggedPage()
    const before = await spanish(slug)
    expect(before.held).toBe(true)
    expect(before.page.title).toBe('Kindergarten enrollment')
    expect(before.notice?.text).toMatch(/not been checked in your language/)

    await check(id)
    expect((await spanish(slug)).held).toBe(false)
  })

  it('the check lapses when the English changes', async () => {
    const { id, slug } = await flaggedPage()
    await check(id)
    expect((await spanish(slug)).held).toBe(false)
    await payload.update({
      collection: 'pages',
      id,
      data: {
        layout: [words('Bring a birth certificate and proof of address.')],
        _status: 'published',
      } as never,
      user: f.districtAdmin as never,
      overrideAccess: true,
    })
    expect((await spanish(slug)).held).toBe(true)
  })

  it('an unflagged page is never held', async () => {
    const { slug } = await flaggedPage(false)
    expect((await spanish(slug)).held).toBe(false)
  })
})

describe('the check', () => {
  it('who, when, the title, the site and what was checked are the server’s; it is in the activity log', async () => {
    const { id } = await flaggedPage()
    const made = await payload.create({
      collection: 'translation-verifications',
      data: {
        docCollection: 'pages',
        docId: id,
        locale: 'es',
        contentKey: 'forged',
        docTitle: 'forged',
        verifiedBy: f.managerA.id,
      } as never,
      user: f.districtAdmin as never,
      overrideAccess: false,
    })
    expect(made.contentKey).not.toBe('forged')
    expect(made.docTitle).toBe('Kindergarten enrollment')
    const by = made.verifiedBy as unknown
    expect(typeof by === 'object' && by !== null ? (by as { id: unknown }).id : by).toBe(
      f.districtAdmin.id,
    )
    const { docs } = await payload.find({
      collection: 'audit-events',
      where: {
        and: [{ action: { equals: 'verify-translation' } }, { documentId: { equals: id } }],
      },
      overrideAccess: true,
    })
    expect(docs[0]).toMatchObject({
      contentType: 'pages',
      summary: 'Checked the Español translation',
    })
  })

  it('only a page on the website can be checked', async () => {
    await expect(check('999999')).rejects.toThrow()
  })

  it.each([
    ['a school manager', () => f.managerA],
    ['anonymous', () => null],
  ])('%s cannot check a translation', async (_label, user) => {
    const { id } = await flaggedPage()
    await expect(check(id, user())).rejects.toThrow()
  })
})
