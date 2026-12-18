import type { Payload, TypedUser } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { tinyPng } from '../helpers/files'
import {
  getTestPayload,
  isDenied,
  mainCalendarFor,
  readsNothing,
  seed,
  SEED_PASSWORD,
  seedPosts,
  type Fixtures,
  type PostFixtures,
} from '../helpers/payload'

/**
 * CONTRIBUTORS, ADVERSARIALLY (Jason, 2026-12-18) — part of the isolation guarantee (`03` §6.4): a
 * person given Counseling at School A reaches those pages and nothing else, by any route, against the
 * real stack.
 *
 * School A:  counseling → college → aid (draft) · finance → budget (draft)
 */
let payload: Payload
let f: Fixtures
let posts: PostFixtures
let counselor: TypedUser
const p: Record<string, number> = {}

const as = (user: TypedUser) => ({ user, overrideAccess: false }) as const
const refused = (fn: () => Promise<unknown>) => isDenied(fn)
const stored = (id: number, draft = false) =>
  payload.findByID({ collection: 'pages', id, depth: 0, draft, overrideAccess: true })

const page = async (
  slug: string,
  parent: number | null,
  status: 'draft' | 'published' = 'published',
  tenant = f.tenantA,
) =>
  (p[slug] = (
    await payload.create({
      collection: 'pages',
      data: { tenant, title: slug, slug, parent, visibility: 'public', _status: status },
      user: f.districtAdmin,
      overrideAccess: true,
    })
  ).id as number)

const account = (email: string, over: object) =>
  payload.create({
    collection: 'users',
    data: {
      email,
      password: SEED_PASSWORD,
      name: email,
      roles: ['contributor'],
      tenants: [{ tenant: f.tenantA }],
      ...over,
    },
    overrideAccess: true,
  }) as unknown as Promise<TypedUser>

beforeAll(async () => {
  payload = await getTestPayload()
  f = await seed(payload)
  posts = await seedPosts(payload, f)
  await page('counseling', null)
  await page('college', p.counseling!)
  await page('aid', p.college!, 'draft')
  await page('finance', null)
  await page('budget', p.finance!, 'draft')
  await page('counseling-b', null, 'published', f.tenantB)
  counselor = await account('counselor@test.local', { pageSections: [p.counseling] })
}, 120_000)

describe('reading pages', () => {
  it('their section in any state, what is public elsewhere on their site, and no other site’s', async () => {
    for (const draft of [false, true]) {
      const { docs } = await payload.find({
        collection: 'pages',
        pagination: false,
        depth: 0,
        draft,
        ...as(counselor),
      })
      const ids = docs.map((d) => d.id)
      expect(ids).toEqual(expect.arrayContaining([p.counseling, p.college, p.aid, p.finance]))
      for (const id of [p.budget, f.draftPageA, f.staffPageA, f.publishedPageB, p['counseling-b']])
        expect(ids).not.toContain(id)
    }
  })

  it('never the unapproved words waiting on a live page elsewhere', async () => {
    await payload.update({
      collection: 'pages',
      id: p.finance!,
      data: { title: 'SECRET DRAFT' },
      draft: true,
      ...as(f.managerA),
    })
    const open = (draft: boolean) =>
      payload.findByID({ collection: 'pages', id: p.finance!, draft, ...as(counselor) })
    expect((await open(false)).title).toBe('finance')
    // Asked for the draft, Payload finds them nothing at all.
    expect(await refused(() => open(true))).toBe(true)
    const found = () =>
      payload.find({
        collection: 'pages',
        where: { title: { equals: 'SECRET DRAFT' } },
        draft: true,
        ...as(counselor),
      })
    expect(await readsNothing(found)).toBe(true)
  })

  it('no history', async () => {
    expect(
      await readsNothing(() =>
        payload.findVersions({ collection: 'pages', ...as(counselor) } as never),
      ),
    ).toBe(true)
  })
})

describe('changing pages', () => {
  it('edits a page anywhere under their section, and sends it', async () => {
    const sent = await payload.update({
      collection: 'pages',
      id: p.aid!,
      data: { title: 'Financial aid', reviewState: 'submitted' },
      draft: true,
      ...as(counselor),
    })
    expect(sent.reviewState).toBe('submitted')
    expect((sent.submittedBy as { id: number }).id ?? sent.submittedBy).toBe(counselor.id)
    expect(sent._status).toBe('draft')
  })

  it.each(['finance', 'budget', 'counseling-b'])('not %s', async (slug) => {
    expect(
      await refused(() =>
        payload.update({
          collection: 'pages',
          id: p[slug]!,
          data: { title: 'HIJACKED' },
          draft: true,
          ...as(counselor),
        }),
      ),
    ).toBe(true)
    expect((await stored(p[slug]!, true)).title).not.toBe('HIJACKED')
  })

  it('a bulk change reaches their section only', async () => {
    await payload.update({
      collection: 'pages',
      where: { id: { exists: true } },
      data: { meta: { description: 'BULK' } },
      draft: true,
      ...as(counselor),
    })
    const { docs } = await payload.find({
      collection: 'pages',
      where: { 'meta.description': { equals: 'BULK' } },
      draft: true,
      pagination: false,
      overrideAccess: true,
    })
    expect(docs.map((d) => d.id).sort()).toEqual([p.counseling, p.college, p.aid].sort())
  })

  it('cannot publish or schedule, even their own', async () => {
    for (const data of [
      { _status: 'published' as const },
      { publishAt: '2030-01-01T00:00:00.000Z' },
    ])
      expect(
        await refused(() =>
          payload.update({ collection: 'pages', id: p.aid!, data, ...as(counselor) }),
        ),
      ).toBe(true)
    expect((await stored(p.aid!))._status).toBe('draft')
  })

  it('cannot place one of the district’s components', async () => {
    expect(
      await refused(() =>
        payload.update({
          collection: 'pages',
          id: p.college!,
          data: { layout: [{ blockType: 'childPageNav' }] } as never,
          draft: true,
          ...as(counselor),
        }),
      ),
    ).toBe(true)
  })

  it('cannot delete one', async () => {
    expect(
      await refused(() => payload.delete({ collection: 'pages', id: p.aid!, ...as(counselor) })),
    ).toBe(true)
  })
})

describe('adding and moving pages', () => {
  const add = (data: object) =>
    payload.create({
      collection: 'pages',
      data: { tenant: f.tenantA, title: 'New', visibility: 'public', ...data } as never,
      draft: true,
      ...as(counselor),
    })
  const move = (slug: string, parent: number | null) =>
    payload.update({
      collection: 'pages',
      id: p[slug]!,
      data: { parent },
      draft: true,
      ...as(counselor),
    })

  it('adds one under their section, which is theirs at once', async () => {
    const made = await add({ slug: 'testing', parent: p.college })
    const edited = await payload.update({
      collection: 'pages',
      id: made.id,
      data: { title: 'Testing dates' },
      draft: true,
      ...as(counselor),
    })
    expect(edited.title).toBe('Testing dates')
  })

  it('nowhere else: the top level, another section, another site', async () => {
    expect(await refused(() => add({ slug: 'x1' }))).toBe(true)
    expect(await refused(() => add({ slug: 'x2', parent: p.finance }))).toBe(true)
    expect(await refused(() => add({ slug: 'x3', parent: p['counseling-b'] }))).toBe(true)
    expect(
      await refused(() => add({ slug: 'x4', tenant: f.tenantB, parent: p['counseling-b'] })),
    ).toBe(true)
    expect(await refused(() => add({ slug: 'x5', tenant: f.tenantB, parent: p.college }))).toBe(
      true,
    )
  })

  it('cannot copy a page they cannot see into their section', async () => {
    const copy = () =>
      payload.duplicate({
        collection: 'pages',
        id: p.budget!,
        data: { tenant: f.tenantA, parent: p.counseling! },
        ...as(counselor),
      })
    expect(await refused(copy)).toBe(true)
  })

  it('moves a page within the section, never out, and never the section’s own page', async () => {
    expect(await refused(() => move('aid', p.finance!))).toBe(true)
    expect(await refused(() => move('aid', null))).toBe(true)
    expect(await refused(() => move('counseling', p.finance!))).toBe(true)
    await move('aid', p.counseling!)
  })

  it('cannot hand a page to another site', async () => {
    await refused(() =>
      payload.update({
        collection: 'pages',
        id: p.college!,
        data: { tenant: f.tenantB },
        draft: true,
        ...as(counselor),
      }),
    )
    expect((await stored(p.college!, true)).tenant).toBe(f.tenantA)
  })

  it('a draft that moves a page under their section does not make it theirs', async () => {
    const page = await payload.create({
      collection: 'pages',
      data: {
        tenant: f.tenantA,
        title: 'Elsewhere',
        slug: 'elsewhere',
        parent: p.finance!,
        visibility: 'public',
        _status: 'published',
      },
      user: f.districtAdmin,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'pages',
      id: page.id,
      data: { parent: p.counseling! },
      draft: true,
      ...as(f.managerA),
    })
    expect(
      await refused(() =>
        payload.update({
          collection: 'pages',
          id: page.id,
          data: { title: 'HIJACKED' },
          draft: true,
          ...as(counselor),
        }),
      ),
    ).toBe(true)
  })
})

describe('everything else on their own site stays closed', () => {
  it.each([
    'posts',
    'post-boards',
    'post-folders',
    'post-tags',
    'events',
    'calendars',
    'navigation',
    'settings',
    'school-leaders',
    'report-cards',
    'contact-info',
    'meetings',
    'meeting-papers',
    'meeting-contacts',
    'meeting-types',
    'alerts',
    'audit-events',
    'people',
    'staff-groups',
    'translations',
    'translation-overrides',
    'translation-verifications',
    'glossary-terms',
    'search',
  ] as const)('reads no %s', async (collection) => {
    expect(await readsNothing(() => payload.find({ collection, ...as(counselor) }))).toBe(true)
  })

  it('every collection is named in this suite, so a new one is decided here too', () => {
    const known = new Set(
      // Read above, or with a test of its own below.
      (
        'posts post-boards post-folders post-tags events calendars navigation settings ' +
        'school-leaders report-cards contact-info meetings meeting-papers meeting-contacts ' +
        'meeting-types alerts audit-events people staff-groups translations translation-overrides ' +
        'translation-verifications glossary-terms search pages resources resource-folders users ' +
        'tenants'
      ).split(' '),
    )
    const others = payload.config.collections
      .map((c) => c.slug as string)
      .filter((slug) => !slug.startsWith('payload-') && !known.has(slug))
    expect(others).toEqual([])
  })

  it('writes no event, which would be live at once, and no post', async () => {
    const calendar = await mainCalendarFor(payload, f.tenantA)
    expect(
      await refused(() =>
        payload.create({
          collection: 'events',
          data: {
            tenant: f.tenantA,
            calendar,
            title: 'Rogue',
            start: '2027-01-01T15:00:00.000Z',
            _status: 'published',
          },
          ...as(counselor),
        }),
      ),
    ).toBe(true)
    expect(
      await refused(() =>
        payload.update({
          collection: 'posts',
          id: posts.draftPostA,
          data: { title: 'HIJACKED' },
          draft: true,
          ...as(counselor),
        }),
      ),
    ).toBe(true)
    expect(
      await refused(() =>
        payload.create({
          collection: 'posts',
          data: { tenant: f.tenantA, board: f.boardA, title: 'Rogue', slug: 'rogue' } as never,
          draft: true,
          ...as(counselor),
        }),
      ),
    ).toBe(true)
  })

  it('sees their own site and account only, and cannot widen either', async () => {
    const { docs: sites } = await payload.find({ collection: 'tenants', ...as(counselor) })
    expect(sites.map((s) => s.id)).toEqual([f.tenantA])
    const { docs: people } = await payload.find({ collection: 'users', ...as(counselor) })
    expect(people.map((u) => u.id)).toEqual([counselor.id])
    expect(
      await refused(() =>
        payload.update({
          collection: 'users',
          id: counselor.id,
          data: { pageSections: [p.finance!], roles: ['district-admin'] },
          ...as(counselor),
        }),
      ),
    ).toBe(true)
  })
})

describe('files', () => {
  const upload = async (tenant: number, name: string) =>
    payload.create({
      collection: 'resources',
      data: {
        tenant,
        folder: f.fileFolders[tenant]!,
        title: name,
        isDecorative: true,
      } as never,
      file: await tinyPng(),
      ...as(counselor),
    })
  it('adds one to their site and uses the rest; never another site’s', async () => {
    const made = await upload(f.tenantA, 'counselor-photo')
    const { docs } = await payload.find({ collection: 'resources', ...as(counselor) })
    expect(docs.map((d) => d.id)).toContain(made.id)
    expect(await refused(() => upload(f.tenantB, 'rogue'))).toBe(true)
  })

  it('changes, replaces or deletes none, and makes no folder', async () => {
    const { docs } = await payload.find({ collection: 'resources', ...as(counselor) })
    const id = docs[0]!.id
    const replacement = await tinyPng()
    const change = (extra: object) =>
      payload.update({
        collection: 'resources',
        id,
        data: { title: 'HIJACKED' },
        ...extra,
        ...as(counselor),
      })
    expect(await refused(() => change({}))).toBe(true)
    expect(await refused(() => change({ file: replacement }))).toBe(true)
    expect(
      await refused(() => payload.delete({ collection: 'resources', id, ...as(counselor) })),
    ).toBe(true)
    expect(
      await refused(() =>
        payload.create({
          collection: 'resource-folders',
          data: { tenant: f.tenantA, name: 'Rogue' },
          ...as(counselor),
        }),
      ),
    ).toBe(true)
  })
})

describe('the account', () => {
  it('is refused without one site, with two, or with another role', async () => {
    const sites = (...ids: number[]) => ({ tenants: ids.map((tenant) => ({ tenant })) })
    expect(await refused(() => account('c1@test.local', sites()))).toBe(true)
    expect(await refused(() => account('c2@test.local', sites(f.tenantA, f.tenantB)))).toBe(true)
    expect(
      await refused(() => account('c3@test.local', { roles: ['contributor', 'school-manager'] })),
    ).toBe(true)
  })

  it('is refused another site’s page', async () => {
    expect(
      await refused(() => account('c4@test.local', { pageSections: [p['counseling-b']!] })),
    ).toBe(true)
  })

  it('with nothing chosen reaches no page and no file', async () => {
    const nobody = await account('c5@test.local', {})
    for (const collection of ['pages', 'resources'] as const)
      expect(await readsNothing(() => payload.find({ collection, ...as(nobody) }))).toBe(true)
  })

  it('may look after a section of the district’s own site', async () => {
    await page('district-finance', null, 'published', f.districtTenant)
    const finance = await account('c6@test.local', {
      tenants: [{ tenant: f.districtTenant }],
      pageSections: [p['district-finance']],
    })
    const edited = await payload.update({
      collection: 'pages',
      id: p['district-finance']!,
      data: { title: 'Finance office' },
      draft: true,
      ...as(finance),
    })
    expect(edited.title).toBe('Finance office')
    expect(
      await refused(() =>
        payload.update({
          collection: 'pages',
          id: p.counseling!,
          data: { title: 'HIJACKED' },
          draft: true,
          ...as(finance),
        }),
      ),
    ).toBe(true)
  })

  // Last: it removes a page.
  it('loses the section when its page is deleted, and gains nothing', async () => {
    await page('library', null)
    const librarian = await account('c7@test.local', { pageSections: [p.library] })
    await payload.delete({
      collection: 'pages',
      id: p.library!,
      user: f.districtAdmin,
      overrideAccess: false,
    })
    const after = (await payload.findByID({
      collection: 'users',
      id: librarian.id,
      overrideAccess: true,
    })) as unknown as TypedUser
    expect(await readsNothing(() => payload.find({ collection: 'pages', ...as(after) }))).toBe(true)
  })
})

describe('a page holding what they cannot see', () => {
  it('saves and sends: the district’s card with a calendar, under a page not published yet', async () => {
    const site = f.districtTenant
    await page('offices', null, 'draft', site)
    const calendar = await mainCalendarFor(payload, site)
    const board = await payload.create({
      collection: 'pages',
      data: {
        tenant: site,
        title: 'Trustees',
        slug: 'trustees',
        parent: p.offices!,
        visibility: 'public',
        layout: [{ blockType: 'boardCard', calendar }],
        _status: 'published',
      } as never,
      user: f.districtAdmin,
      overrideAccess: true,
    })
    const clerk = await account('clerk@test.local', {
      tenants: [{ tenant: site }],
      pageSections: [board.id],
    })
    const save = (data: object) =>
      payload.update({
        collection: 'pages',
        id: board.id,
        data: data as never,
        draft: true,
        ...as(clerk),
      })
    const sent = await save({ title: 'Our trustees', reviewState: 'submitted' })
    expect(sent.reviewState).toBe('submitted')
    // The card itself stays the district's.
    const [card] = sent.layout as { id?: string; calendar?: unknown }[]
    expect(await refused(() => save({ layout: [{ ...card, calendar: null }] }))).toBe(true)
  })
})

describe('posts, on the boards chosen for them', () => {
  let poster: TypedUser
  let scores: number
  const q: Record<string, number> = {}

  const post = async (key: string, board: number, status: 'draft' | 'published' = 'draft') =>
    (q[key] = (
      await payload.create({
        collection: 'posts',
        data: {
          tenant: board === f.boardB ? f.tenantB : f.tenantA,
          board,
          title: key,
          slug: key,
          body: words(key),
          visibility: 'public',
          _status: status,
        } as never,
        user: f.districtAdmin,
        overrideAccess: true,
      })
    ).id as number)
  const words = (text: string) =>
    ({
      root: {
        type: 'root',
        children: [{ type: 'paragraph', children: [{ type: 'text', text }] }],
      },
    }) as never
  const save = (key: string, data: object, user = poster) =>
    payload.update({
      collection: 'posts',
      id: q[key]!,
      data: data as never,
      draft: true,
      ...as(user),
    })
  const add = (data: object, user = poster) =>
    payload.create({
      collection: 'posts',
      data: {
        tenant: f.tenantA,
        title: 'Added',
        body: words('Added'),
        visibility: 'public',
        ...data,
      } as never,
      draft: true,
      ...as(user),
    })

  beforeAll(async () => {
    const news = await payload.findByID({
      collection: 'post-boards',
      id: f.boardA,
      depth: 0,
      overrideAccess: true,
    })
    const other = await payload.create({
      collection: 'post-folders',
      data: { tenant: f.tenantA, name: 'Athletics' },
      overrideAccess: true,
    })
    scores = (
      await payload.create({
        collection: 'post-boards',
        data: { tenant: f.tenantA, folder: other.id, name: 'Scores' },
        overrideAccess: true,
      })
    ).id as number
    await post('news-draft', f.boardA)
    await post('news-live', f.boardA, 'published')
    await post('scores-draft', scores)
    await post('scores-live', scores, 'published')
    poster = await account('poster@test.local', { postBoards: [f.boardA] })
    expect(news.folder).not.toBe(other.id)
  })

  it('sees the posts on their board in any state, and no other post', async () => {
    for (const draft of [false, true]) {
      const { docs } = await payload.find({
        collection: 'posts',
        pagination: false,
        depth: 0,
        draft,
        ...as(poster),
      })
      expect(docs.map((d) => d.id)).toEqual(
        expect.arrayContaining([q['news-draft'], q['news-live']]),
      )
      expect(docs.every((d) => d.board === f.boardA)).toBe(true)
    }
  })

  it('sees that board and its folder only, and no calendar or event', async () => {
    const list = async (collection: 'post-boards' | 'post-folders') =>
      (await payload.find({ collection, depth: 0, ...as(poster) })).docs
    expect((await list('post-boards')).map((b) => b.id)).toEqual([f.boardA])
    expect((await list('post-folders')).map((d) => (d as { name: string }).name)).toEqual([
      'School A',
    ])
    for (const collection of ['calendars', 'events', 'navigation', 'settings'] as const)
      expect(await readsNothing(() => payload.find({ collection, ...as(poster) }))).toBe(true)
  })

  it('adds one and sends it', async () => {
    const made = await add({ board: f.boardA })
    const sent = await payload.update({
      collection: 'posts',
      id: made.id,
      data: { reviewState: 'submitted' },
      draft: true,
      ...as(poster),
    })
    expect(sent.reviewState).toBe('submitted')
    expect(sent._status).toBe('draft')
  })

  it('changes one somebody else wrote there', async () => {
    expect((await save('news-live', { title: 'Changed' })).title).toBe('Changed')
  })

  it('reaches no other board: to add, change, or move a post to', async () => {
    expect(await refused(() => add({ board: scores }))).toBe(true)
    expect(await refused(() => add({ board: f.boardB }))).toBe(true)
    expect(await refused(() => add({ board: f.boardB, tenant: f.tenantB }))).toBe(true)
    expect(await refused(() => add({}))).toBe(true)
    expect(await refused(() => save('scores-draft', { title: 'HIJACKED' }))).toBe(true)
    expect(await refused(() => save('scores-draft', { board: f.boardA }))).toBe(true)
    expect(await refused(() => save('news-draft', { board: scores }))).toBe(true)
  })

  it('not by a draft that moves a live post onto their board', async () => {
    await save('scores-live', { board: f.boardA }, f.managerA)
    expect(await refused(() => save('scores-live', { title: 'HIJACKED' }))).toBe(true)
  })

  it('cannot copy a post they cannot see onto their board', async () => {
    const copy = () =>
      payload.duplicate({
        collection: 'posts',
        id: q['scores-draft']!,
        data: { tenant: f.tenantA, board: f.boardA } as never,
        ...as(poster),
      })
    expect(await refused(copy)).toBe(true)
  })

  it('never publishes or schedules, and a share it asks for is not kept', async () => {
    const live = (data: object) =>
      payload.update({
        collection: 'posts',
        id: q['news-draft']!,
        data: data as never,
        ...as(poster),
      })
    expect(await refused(() => live({ _status: 'published' }))).toBe(true)
    expect(await refused(() => live({ publishAt: '2030-01-01T00:00:00.000Z' }))).toBe(true)
    await save('news-draft', { syndication: { scope: 'district-wide' } }).catch(() => null)
    const after = await payload.findByID({
      collection: 'posts',
      id: q['news-draft']!,
      draft: true,
      overrideAccess: true,
    })
    expect(after.syndication?.scope).not.toBe('district-wide')
    expect(after._status).toBe('draft')
  })

  it('deletes one that was never live, and no other', async () => {
    const drop = (key: string) =>
      payload.delete({ collection: 'posts', id: q[key]!, ...as(poster) })
    await post('news-mistake', f.boardA)
    await drop('news-mistake')
    expect(await refused(() => drop('news-live'))).toBe(true)
    expect(await refused(() => drop('scores-draft'))).toBe(true)
  })

  it('opens no page to change, and sees the public ones only', async () => {
    const { docs } = await payload.find({
      collection: 'pages',
      pagination: false,
      depth: 0,
      ...as(poster),
    })
    expect(docs.length).toBeGreaterThan(0)
    expect(docs.every((d) => d._status === 'published' && d.visibility === 'public')).toBe(true)
    expect(docs.every((d) => d.tenant === f.tenantA)).toBe(true)
    expect(
      await refused(() =>
        payload.update({
          collection: 'pages',
          id: docs[0]!.id,
          data: { title: 'HIJACKED' },
          draft: true,
          ...as(poster),
        }),
      ),
    ).toBe(true)
  })

  it('makes, renames and removes no board', async () => {
    const board = { collection: 'post-boards', ...as(poster) } as const
    expect(
      await refused(() => payload.update({ ...board, id: f.boardA, data: { name: 'Mine' } })),
    ).toBe(true)
    expect(await refused(() => payload.delete({ ...board, id: f.boardA }))).toBe(true)
  })

  it('is refused another site’s board on the account', async () => {
    expect(await refused(() => account('c8@test.local', { postBoards: [f.boardB] }))).toBe(true)
  })
})
