import { ValidationError } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import {
  boardIsThisSchools,
  boardLabel,
  boardTitle,
  postNeedsWords,
  postLinkTargetIsThisSites,
  boardFromCreateQuery,
  checkPostSlug,
  cloneAddress,
  cloneTitle,
  nextFreeAddress,
  postAddressFor,
  slugifyPostAddress,
  schoolDeleteRefusal,
  siteForNewPost,
  stampPublishedDate,
  uniquePostSlug,
} from '@/collections/hooks/post-hooks'

/**
 * The two `posts` hooks that `pages` does not have.
 *
 * The slug lookup is stubbed so the RULE is tested here; that the query scopes to one school
 * against Postgres is proven in tests/integration/tenant-isolation.test.ts.
 */

const slugArgs = (
  data: Record<string, unknown>,
  taken: string[],
  { id, operation = 'create' }: { id?: string; operation?: 'create' | 'update' } = {},
) => {
  const find = vi.fn(async (_args: { where?: unknown }) => ({
    docs: taken.map((slug, i) => ({ id: `other-${i}`, slug })),
  }))
  return {
    args: {
      data,
      req: { payload: { find } },
      operation,
      originalDoc: id ? { id, tenant: data.tenant ?? 'A' } : undefined,
    } as never,
    find,
  }
}

describe('uniquePostSlug', () => {
  it('keeps a free slug', async () => {
    const { args } = slugArgs({ tenant: 'A', slug: 'picture-day' }, [])
    await expect(uniquePostSlug(args)).resolves.toMatchObject({ slug: 'picture-day' })
  })

  it('numbers a NEW post whose title another post in the school already used', async () => {
    const { args } = slugArgs({ tenant: 'A', slug: 'picture-day' }, ['picture-day'])
    await expect(uniquePostSlug(args)).resolves.toMatchObject({ slug: 'picture-day-2' })
  })

  it('asks only within the post’s own school', async () => {
    const { args, find } = slugArgs({ tenant: 'A', slug: 'picture-day' }, [])
    await uniquePostSlug(args)
    expect(JSON.stringify(find.mock.calls[0]![0].where)).toContain('"tenant":{"equals":"A"}')
  })

  it('REFUSES an edit that moves a post onto another post’s address', async () => {
    /**
     * Only the district can get here on purpose (a school manager never types a slug), and
     * silently renumbering a slug they chose would publish a URL they did not pick.
     */
    const { args } = slugArgs({ slug: 'picture-day' }, ['picture-day'], {
      id: 'self',
      operation: 'update',
    })
    await expect(uniquePostSlug(args)).rejects.toBeInstanceOf(ValidationError)
  })

  it('lets a post keep its own slug on update', async () => {
    const find = vi.fn(async () => ({ docs: [{ id: 'self', slug: 'picture-day' }] }))
    const args = {
      data: { slug: 'picture-day' },
      req: { payload: { find } },
      operation: 'update',
      originalDoc: { id: 'self', tenant: 'A' },
    } as never
    await expect(uniquePostSlug(args)).resolves.toMatchObject({ slug: 'picture-day' })
  })

  it('does nothing on a write that carries no slug', async () => {
    const { args, find } = slugArgs({ title: 'x' }, ['picture-day'], {
      id: 'self',
      operation: 'update',
    })
    await expect(uniquePostSlug(args)).resolves.toEqual({ title: 'x' })
    expect(find).not.toHaveBeenCalled()
  })
})

describe('stampPublishedDate', () => {
  const NOW = '2026-10-28T12:00:00.000Z'
  const run = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) =>
    stampPublishedDate({ data, originalDoc, now: () => NOW })

  it('dates a post the first time it publishes', () => {
    expect(run({ _status: 'published' })).toMatchObject({ publishedDate: NOW })
  })

  it('never re-dates a post that already has a date — an edit is not news', () => {
    expect(run({ _status: 'published' }, { publishedDate: '2026-09-01T00:00:00.000Z' })).toEqual({
      _status: 'published',
    })
  })

  it('keeps a date the district typed', () => {
    expect(run({ _status: 'published', publishedDate: '2026-09-01T00:00:00.000Z' })).toMatchObject({
      publishedDate: '2026-09-01T00:00:00.000Z',
    })
  })

  it('leaves a draft undated', () => {
    expect(run({ _status: 'draft' })).toEqual({ _status: 'draft' })
  })
})

/**
 * An announcement needs words before anyone sees it. Not `required` on the field: "Post an
 * announcement" creates the post from its headline first, so autosave covers it from the first
 * keystroke (as "Add a page" does) — and a required body would refuse that create. The words
 * are required at the two moments that matter instead: sending it, and publishing it.
 */
describe('postNeedsWords', () => {
  const words = {
    root: {
      type: 'root',
      children: [{ type: 'paragraph', children: [{ type: 'text', text: 'Thursday.' }] }],
    },
  }
  const empty = { root: { type: 'root', children: [{ type: 'paragraph', children: [] }] } }

  it.each([
    ['sending it', { reviewState: 'submitted' }, { reviewState: 'editing' }],
    ['publishing it', { _status: 'published' }, {}],
  ])('refuses %s with no words', (_label, data, originalDoc) => {
    expect(() => postNeedsWords({ data: { ...data, body: empty }, originalDoc })).toThrow(
      ValidationError,
    )
    expect(() => postNeedsWords({ data, originalDoc })).toThrow(ValidationError)
  })

  it('reads the stored words when the write does not carry them', () => {
    expect(() =>
      postNeedsWords({ data: { _status: 'published' }, originalDoc: { body: words } }),
    ).not.toThrow()
  })

  it('lets an empty post be saved — a headline with no words yet is work in progress', () => {
    expect(() => postNeedsWords({ data: { title: 'Picture day', body: empty } })).not.toThrow()
  })

  it('lets a save on a post already waiting through — it was checked when sent', () => {
    expect(() =>
      postNeedsWords({
        data: { reviewState: 'submitted', body: empty },
        originalDoc: { reviewState: 'submitted' },
      }),
    ).not.toThrow()
  })

  it('says what to do, on the body', () => {
    let caught: unknown
    try {
      postNeedsWords({ data: { reviewState: 'submitted' } })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ValidationError)
    const [first] = (caught as ValidationError).data.errors
    expect(first).toMatchObject({ path: 'body' })
    expect(first!.message).toMatch(/write the post/i)
  })
})

/**
 * A post's board is its own school's (Jason, 2026-10-28: boards are per site). The board picker
 * offers only those; this is the API's half, so a hand-made request cannot file a post on
 * another school's board.
 */
describe('boardIsThisSchools', () => {
  const boards: Record<string, { tenant: unknown }> = {
    '7': { tenant: 'A' },
    '8': { tenant: { id: 'B' } },
  }
  const run = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) => {
    const findByID = vi.fn(async ({ id }: { id: string }) => boards[id] ?? null)
    return boardIsThisSchools({
      data,
      originalDoc,
      req: { payload: { findByID } },
    } as never)
  }

  it('accepts a board of the post’s own school', async () => {
    await expect(run({ tenant: 'A', board: 7 })).resolves.toMatchObject({ board: 7 })
  })

  it('reads the school from the stored post when the write does not carry it', async () => {
    await expect(run({ board: '7' }, { tenant: 'A' })).resolves.toBeDefined()
  })

  it('REFUSES another school’s board, on the board field', async () => {
    await expect(run({ tenant: 'A', board: 8 })).rejects.toBeInstanceOf(ValidationError)
  })

  it('refuses a board that does not exist', async () => {
    await expect(run({ tenant: 'A', board: 99 })).rejects.toBeInstanceOf(ValidationError)
  })

  it('does nothing on a write that does not set a board', async () => {
    await expect(run({ title: 'x' }, { tenant: 'A' })).resolves.toEqual({ title: 'x' })
  })
})

/** How a board is named wherever one is picked or shown: its folder, then its own name. */
describe('boardTitle', () => {
  it('is "Folder → Board"', () => {
    expect(boardTitle(' SHS ', ' News ')).toBe('SHS → News')
  })

  it('is the board alone when the folder has no name', () => {
    expect(boardTitle(undefined, 'News')).toBe('News')
  })
})

/** The district picks boards across 28 sites, so its picker names the site too. */
describe('boardLabel', () => {
  it('is "Site · Folder → Board"', () => {
    expect(boardLabel(' SHS ', 'Athletics → Scores')).toBe('SHS · Athletics → Scores')
  })

  it('is the title alone when the site has no name', () => {
    expect(boardLabel(null, 'News')).toBe('News')
  })
})

/**
 * Delete (Jason, 2026-12-02): a school manager deletes only a post that has never been live. The
 * second gate, over the post's versions — the access rule reads only its main row.
 */
describe('schoolDeleteRefusal', () => {
  it('lets a post that was never published and is not approved for later go', () => {
    expect(schoolDeleteRefusal({ everPublished: false, reviewState: null })).toBeNull()
    expect(schoolDeleteRefusal({ everPublished: false, reviewState: 'submitted' })).toBeNull()
    expect(
      schoolDeleteRefusal({ everPublished: false, reviewState: 'changes-requested' }),
    ).toBeNull()
  })

  it('keeps a post that was ever live, and says who can take it down', () => {
    expect(schoolDeleteRefusal({ everPublished: true, reviewState: null })).toBe(
      'This post has been on the website, so only the district web team can delete it. Ask them to take it down.',
    )
  })

  it('keeps a post the district approved to go live later', () => {
    expect(schoolDeleteRefusal({ everPublished: false, reviewState: 'scheduled' })).toBe(
      'The district approved this post to go live later, so only the district web team can delete it now.',
    )
  })
})

/**
 * Headline and body on one screen, created on the first save (Jason, 2026-12-02) — Payload's
 * own post form, opened to create.
 */
describe('checkPostSlug — the address, blank until the headline fills it', () => {
  it('lets a new post with a headline go without one — it is made from the headline', () => {
    expect(checkPostSlug('', { title: 'Picture day', creating: true })).toBe(true)
    expect(checkPostSlug(undefined, { title: 'Picture day', creating: true })).toBe(true)
  })

  it('asks for a headline when there is neither', () => {
    expect(checkPostSlug('', { title: '  ', creating: true })).toBe(
      'Give this post a headline so it can have an address.',
    )
  })

  /** On a saved post nothing fills it in again: blank stays refused. */
  it('refuses a blank address on a saved post, headline or not', () => {
    expect(checkPostSlug('', { title: 'Picture day', creating: false })).toBe(
      'Give this post a headline so it can have an address.',
    )
  })

  it('still refuses an address with characters an address cannot have', () => {
    expect(checkPostSlug('Picture Day', { title: 'x', creating: true })).toBe(
      'The address can only use lowercase letters, numbers and hyphens, in up to three parts split by "/". Try "picture-day".',
    )
    expect(checkPostSlug('picture-day', { title: 'x', creating: false })).toBe(true)
  })
})

describe('boardFromCreateQuery — the board named in the create form’s address', () => {
  it('reads one numeric board', () => {
    expect(boardFromCreateQuery({ board: '12' })).toBe(12)
  })

  it('is nothing for anything else', () => {
    for (const query of [undefined, null, {}, { board: '' }, { board: 'x' }, { board: ['1'] }]) {
      expect(boardFromCreateQuery(query), JSON.stringify(query)).toBeUndefined()
    }
  })
})

/**
 * Payload's tenant box sets a new post's site to whichever site was opened last, so the district
 * starting a post on another site's board would be refused. For the DISTRICT, on CREATE, the
 * site follows the board. A school manager has one school: nothing changes, and a board of
 * another school is refused by `boardIsThisSchools` as ever.
 */
describe('siteForNewPost', () => {
  it('the district’s new post takes its board’s site', () => {
    expect(siteForNewPost({ district: true, creating: true, site: 1, boardSite: 2 })).toBe(2)
  })

  it('is unchanged for a school manager', () => {
    expect(siteForNewPost({ district: false, creating: true, site: 1, boardSite: 2 })).toBe(1)
  })

  it('is unchanged on a saved post, or with no board to follow', () => {
    expect(siteForNewPost({ district: true, creating: false, site: 1, boardSite: 2 })).toBe(1)
    expect(siteForNewPost({ district: true, creating: true, site: 1, boardSite: null })).toBe(1)
  })
})

/**
 * A post's address (Jason, 2026-12-02): /news/<folder>/<board>/<headline>, made ONCE when the post
 * is created and then left alone; existing one-part addresses keep working. Stored in `slug`,
 * slashes and all.
 */
describe('postAddressFor — folder, board, headline', () => {
  it('joins the three, each made address-safe', () => {
    expect(postAddressFor({ folder: 'District', board: 'News', title: 'Picture day!' })).toBe(
      'district/news/picture-day',
    )
  })

  it('leaves out a part that has no letters or numbers', () => {
    expect(postAddressFor({ folder: '***', board: 'News', title: 'Picture day' })).toBe(
      'news/picture-day',
    )
  })

  it('is empty without a headline', () => {
    expect(postAddressFor({ folder: 'District', board: 'News', title: '  ' })).toBe('')
  })
})

describe('slugifyPostAddress', () => {
  it('makes each part address-safe and drops empty ones', () => {
    expect(slugifyPostAddress(' District / News //Picture Day ')).toBe('district/news/picture-day')
    expect(slugifyPostAddress('picture-day')).toBe('picture-day')
  })
})

describe('checkPostSlug — the folder/board/headline address', () => {
  it('accepts one to three address-safe parts', () => {
    for (const slug of ['picture-day', 'news/picture-day', 'district/news/picture-day']) {
      expect(checkPostSlug(slug, { title: 'x', creating: false }), slug).toBe(true)
    }
  })

  it('refuses an empty part, more than three, or parts that are not address-safe', () => {
    expect(checkPostSlug('district//picture-day', { title: 'x', creating: false })).toBe(
      'The address can only use lowercase letters, numbers and hyphens, in up to three parts split by "/". Try "district/picture-day".',
    )
    expect(checkPostSlug('a/b/c/d', { title: 'x', creating: false })).toMatch(/up to three parts/)
    expect(checkPostSlug('District/News', { title: 'x', creating: false })).toMatch(
      /Try "district\/news"/,
    )
  })
})

describe('nextFreeAddress — a taken address gets a number on its last part', () => {
  it('numbers the headline part only', () => {
    expect(nextFreeAddress('district/news/picture-day', ['district/news/picture-day'])).toBe(
      'district/news/picture-day-2',
    )
    expect(
      nextFreeAddress('district/news/picture-day', [
        'district/news/picture-day',
        'district/news/picture-day-2',
        'district/staff/picture-day-3',
      ]),
    ).toBe('district/news/picture-day-3')
  })

  it('leaves a free one, and a one-part one, as before', () => {
    expect(nextFreeAddress('district/news/picture-day', [])).toBe('district/news/picture-day')
    expect(nextFreeAddress('picture-day', ['picture-day'])).toBe('picture-day-2')
  })
})

/** A duplicated post says so, in its headline and its address (Jason, 2026-12-02). */
describe('cloneTitle / cloneAddress — a copy is marked a clone', () => {
  it('adds "(clone)" to the headline', () => {
    expect(cloneTitle('Field trip')).toBe('Field trip (clone)')
    expect(cloneTitle('  Field trip ')).toBe('Field trip (clone)')
  })

  it('adds "-clone" to the last part of the address', () => {
    expect(cloneAddress('district/news/field-trip')).toBe('district/news/field-trip-clone')
    expect(cloneAddress('field-trip')).toBe('field-trip-clone')
  })

  it('leaves nothing to mark alone', () => {
    expect(cloneTitle(undefined)).toBeUndefined()
    expect(cloneAddress('')).toBe('')
    expect(cloneAddress(null)).toBeNull()
  })
})

/**
 * A post that SENDS READERS TO A PAGE (Jason, 2026-12-08): a page on the post's own site, chosen
 * by anyone and sent for approval like the rest of the post; it needs no words of its own.
 */
describe('postNeedsWords — a post that sends readers to a page', () => {
  const empty = { root: { type: 'root', children: [{ type: 'paragraph', children: [] }] } }

  it.each([
    ['sending it', { reviewState: 'submitted' }, { reviewState: 'editing' }],
    ['publishing it', { _status: 'published' }, {}],
  ])('needs no words when %s', (_label, data, originalDoc) => {
    expect(() =>
      postNeedsWords({
        data: { ...data, linkMode: 'redirect', linkTarget: 12, body: empty },
        originalDoc,
      }),
    ).not.toThrow()
  })

  it('needs the page, on the page field, when sent with none chosen', () => {
    let caught: unknown
    try {
      postNeedsWords({ data: { reviewState: 'submitted', linkMode: 'redirect', body: empty } })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(ValidationError)
    const [first] = (caught as ValidationError).data.errors
    expect(first).toMatchObject({ path: 'linkTarget' })
    expect(first!.message).toMatch(/choose the page/i)
  })

  it('reads the choice and the page from the stored post when the write does not carry them', () => {
    expect(() =>
      postNeedsWords({
        data: { _status: 'published' },
        originalDoc: { linkMode: 'redirect', linkTarget: 12 },
      }),
    ).not.toThrow()
  })

  it('lets a post sending readers on be saved with no page yet — work in progress', () => {
    expect(() => postNeedsWords({ data: { linkMode: 'redirect', body: empty } })).not.toThrow()
  })

  it('needs words again once it goes back to showing its own', () => {
    expect(() =>
      postNeedsWords({
        data: { _status: 'published', linkMode: 'none', body: empty },
        originalDoc: { linkMode: 'redirect', linkTarget: 12 },
      }),
    ).toThrow(ValidationError)
  })
})

describe('postLinkTargetIsThisSites', () => {
  const pages: Record<string, { id: string; tenant: unknown; linkMode?: string }> = {
    '12': { id: '12', tenant: { id: 'A', type: 'school' }, linkMode: 'none' },
    '13': { id: '13', tenant: { id: 'B', type: 'school' } },
    '14': { id: '14', tenant: { id: 'A', type: 'school' }, linkMode: 'redirect' },
  }
  const run = (data: Record<string, unknown>, originalDoc?: Record<string, unknown>) => {
    const findByID = vi.fn(async ({ id }: { id: string }) => pages[id] ?? null)
    return postLinkTargetIsThisSites({
      data,
      originalDoc,
      req: { payload: { findByID } },
    } as never)
  }
  const refusal = async (promise: Promise<unknown>) => {
    const caught = await promise.then(
      () => null,
      (error: unknown) => error,
    )
    expect(caught).toBeInstanceOf(ValidationError)
    const [first] = (caught as ValidationError).data.errors
    expect(first).toMatchObject({ path: 'linkTarget' })
    return first!.message
  }

  it('accepts a page on the post’s own site', async () => {
    await expect(run({ tenant: 'A', linkMode: 'redirect', linkTarget: 12 })).resolves.toMatchObject(
      { linkTarget: 12 },
    )
  })

  it('reads the site and the choice from the stored post', async () => {
    await expect(
      run({ linkTarget: '12' }, { tenant: 'A', linkMode: 'redirect' }),
    ).resolves.toBeDefined()
  })

  it('REFUSES another site’s page', async () => {
    expect(await refusal(run({ tenant: 'A', linkMode: 'redirect', linkTarget: 13 }))).toMatch(
      /page on this site/i,
    )
  })

  it('refuses a page that no longer exists', async () => {
    expect(await refusal(run({ tenant: 'A', linkMode: 'redirect', linkTarget: 99 }))).toMatch(
      /no longer exists/i,
    )
  })

  it('refuses a page that itself sends visitors elsewhere — two hops, or a loop', async () => {
    expect(await refusal(run({ tenant: 'A', linkMode: 'redirect', linkTarget: 14 }))).toMatch(
      /already linked/i,
    )
  })

  it('does nothing for a post showing its own words, whatever page is left chosen', async () => {
    await expect(run({ tenant: 'A', linkMode: 'none', linkTarget: 13 })).resolves.toMatchObject({
      linkMode: 'none',
    })
  })

  it('does nothing before a page is chosen (sending is what needs one)', async () => {
    await expect(run({ tenant: 'A', linkMode: 'redirect' })).resolves.toBeDefined()
  })
})
