import { describe, expect, it } from 'vitest'

import { auditEntries, type AuditInput } from '@/lib/audit'

/**
 * Which audit entries a write produces (`04` §8, `03` §7, `09` §6).
 *
 * "Invisible approval, never invisible change" (`04` §4.3): every approval-path action, and
 * every change to who may do what, leaves an entry naming who, which school, when and what.
 * Ordinary edits do not — Payload's versions already hold them.
 */

const manager = { id: 5, email: 'm@dd2.org', roles: ['school-manager'] }
const district = { id: 3, email: 'd@dd2.org', roles: ['district-admin'] }

const page = (overrides: Record<string, unknown> = {}) => ({
  id: 41,
  title: 'Bus routes',
  tenant: 7,
  _status: 'draft',
  reviewState: null,
  reviewNote: null,
  ...overrides,
})

const pages = (overrides: Partial<AuditInput>): AuditInput => ({
  collection: 'pages',
  operation: 'update',
  previous: page(),
  doc: page(),
  user: manager,
  ...overrides,
})

describe('pages', () => {
  it('a school sending a page records a submit, by them, for their school', () => {
    expect(auditEntries(pages({ doc: page({ reviewState: 'submitted' }) }))).toEqual([
      {
        action: 'submit',
        contentType: 'pages',
        documentId: '41',
        documentTitle: 'Bus routes',
        tenant: '7',
        actor: '5',
        actorLabel: 'm@dd2.org',
        summary: '',
        comment: '',
        versionId: null,
        autoApproved: false,
      },
    ])
  })

  it('a page created and sent in one write is a submit', () => {
    expect(
      auditEntries(
        pages({ operation: 'create', previous: null, doc: page({ reviewState: 'submitted' }) }),
      ).map((e) => e.action),
    ).toEqual(['submit'])
  })

  it('resending after changes were requested is another submit', () => {
    expect(
      auditEntries(
        pages({
          previous: page({ reviewState: 'changes-requested' }),
          doc: page({ reviewState: 'submitted' }),
        }),
      ).map((e) => e.action),
    ).toEqual(['submit'])
  })

  it('a save on a page already waiting records nothing — it is an edit', () => {
    expect(
      auditEntries(
        pages({
          previous: page({ reviewState: 'submitted' }),
          doc: page({ reviewState: 'submitted', title: 'Bus routes (v2)' }),
        }),
      ),
    ).toEqual([])
  })

  it('an ordinary edit records nothing', () => {
    expect(auditEntries(pages({ doc: page({ reviewState: 'editing', title: 'New' }) }))).toEqual([])
  })

  it('the district sending it back records request-changes, with the note', () => {
    const [entry] = auditEntries(
      pages({
        user: district,
        previous: page({ reviewState: 'submitted' }),
        doc: page({ reviewState: 'changes-requested', reviewNote: 'Route 4 moved.' }),
      }),
    )
    expect(entry).toMatchObject({
      action: 'request-changes',
      actor: '3',
      summary: 'Route 4 moved.',
    })
  })

  it('publishing a page that was waiting is an approve', () => {
    expect(
      auditEntries(
        pages({
          user: district,
          previous: page({ reviewState: 'submitted' }),
          doc: page({ _status: 'published' }),
        }),
      ).map((e) => e.action),
    ).toEqual(['approve'])
  })

  it('publishing a page nobody sent is a publish', () => {
    expect(
      auditEntries(pages({ user: district, doc: page({ _status: 'published' }) })).map(
        (e) => e.action,
      ),
    ).toEqual(['publish'])
  })

  it('a publishing write by trusted server code is recorded, as the system', () => {
    expect(
      auditEntries(
        pages({
          user: null,
          operation: 'create',
          previous: null,
          doc: page({ _status: 'published' }),
        }),
      ),
    ).toEqual([expect.objectContaining({ action: 'publish', actor: null, actorLabel: 'System' })])
  })

  it('restoring a past version is a restore, whatever it restores to', () => {
    expect(
      auditEntries(
        pages({ user: district, restoring: true, doc: page({ _status: 'published' }) }),
      ).map((e) => e.action),
    ).toEqual(['restore'])
  })

  it('deleting a page is a delete', () => {
    expect(
      auditEntries(pages({ user: district, operation: 'delete', doc: page() })).map(
        (e) => e.action,
      ),
    ).toEqual(['delete'])
  })

  it('an untitled page is named by its id', () => {
    const [entry] = auditEntries(pages({ doc: page({ title: '', reviewState: 'submitted' }) }))
    expect(entry!.documentTitle).toBe('Page 41')
  })

  it('reads a populated tenant', () => {
    const [entry] = auditEntries(
      pages({ doc: page({ tenant: { id: 7, name: 'A' }, reviewState: 'submitted' }) }),
    )
    expect(entry!.tenant).toBe('7')
  })
})

/**
 * Posts move through review exactly as pages do (`04` §4.1), so they record the same actions.
 * Asserted per action rather than by "same as pages", so a posts-only regression names itself.
 */
describe('posts', () => {
  const posts = (overrides: Partial<AuditInput>): AuditInput => ({
    ...pages(overrides),
    collection: 'posts',
  })

  it('a school sending a post records a submit, as a post, for their school', () => {
    const [entry] = auditEntries(posts({ doc: page({ reviewState: 'submitted' }) }))
    expect(entry).toMatchObject({
      action: 'submit',
      contentType: 'posts',
      documentId: '41',
      documentTitle: 'Bus routes',
      tenant: '7',
      actor: '5',
    })
  })

  it.each([
    ['approve', { reviewState: 'submitted' }, { _status: 'published' }],
    ['publish', {}, { _status: 'published' }],
    ['request-changes', { reviewState: 'submitted' }, { reviewState: 'changes-requested' }],
  ])('records %s', (action, before, after) => {
    const entries = auditEntries(
      posts({ user: district, previous: page(before), doc: page({ ...before, ...after }) }),
    )
    expect(entries.map((e) => e.action)).toEqual([action])
  })

  /** Post dates (Jason, 2026-11-04): an approval for later, its going live, and its expiry. */
  it('approving with a future Start records a schedule, saying when', () => {
    const [entry] = auditEntries(
      posts({
        user: district,
        previous: page({ reviewState: 'submitted' }),
        doc: page({ reviewState: 'scheduled', publishAt: '2026-11-10T13:00:00.000Z' }),
      }),
    )
    expect(entry).toMatchObject({ action: 'schedule', actor: '3' })
    expect(entry?.summary).toMatch(/^Goes live /)
  })

  it('a rescheduled post records nothing new until it changes state', () => {
    const scheduled = page({ reviewState: 'scheduled', publishAt: '2026-11-10T13:00:00.000Z' })
    expect(auditEntries(posts({ user: district, previous: scheduled, doc: scheduled }))).toEqual([])
  })

  it('going live at its time records a publish by the system', () => {
    const [entry] = auditEntries(
      posts({
        user: null,
        scheduledRun: 'publish',
        previous: page({ reviewState: 'scheduled' }),
        doc: page({ _status: 'published' }),
      }),
    )
    expect(entry).toMatchObject({ action: 'publish', actorLabel: 'System' })
    expect(entry?.summary).toBe('At its scheduled time')
  })

  it('an expiry records that it was taken off the website', () => {
    const [entry] = auditEntries(
      posts({
        user: null,
        scheduledRun: 'expire',
        previous: page({ _status: 'published' }),
        doc: page({ _status: 'draft' }),
      }),
    )
    expect(entry).toMatchObject({ action: 'expire', actorLabel: 'System' })
  })

  it('records a restore and a delete', () => {
    expect(auditEntries(posts({ restoring: true })).map((e) => e.action)).toEqual(['restore'])
    expect(auditEntries(posts({ operation: 'delete' })).map((e) => e.action)).toEqual(['delete'])
  })

  it('an ordinary edit records nothing', () => {
    expect(auditEntries(posts({ doc: page({ reviewState: 'editing', title: 'New' }) }))).toEqual([])
  })

  /**
   * Auto-approval (`04` §4.3): "invisible approval, never invisible change". The person who
   * sent it is the actor — there is no reviewer — and the grant that let it through is named.
   */
  it('a publish under a grant is an auto-approve, flagged, by the sender, naming the grant', () => {
    const [entry] = auditEntries(
      posts({
        previous: page({ reviewState: 'submitted' }),
        doc: page({ _status: 'published' }),
        autoApproval: { scope: 'posts.routine' },
      }),
    )
    expect(entry).toMatchObject({
      action: 'auto-approve',
      autoApproved: true,
      actor: '5',
      summary: 'Under the grant “Posts: routine posts”',
    })
  })

  it('an untitled post is named as a post', () => {
    const [entry] = auditEntries(posts({ doc: page({ title: '', reviewState: 'submitted' }) }))
    expect(entry!.documentTitle).toBe('Post 41')
  })
})

const person = (overrides: Record<string, unknown> = {}) => ({
  id: 9,
  email: 'x@dd2.org',
  name: 'Ana Ruiz',
  roles: ['school-manager'],
  tenants: [{ tenant: 7 }],
  autoApprove: [],
  receivesAlerts: true,
  ...overrides,
})

const users = (overrides: Partial<AuditInput>): AuditInput => ({
  collection: 'users',
  operation: 'update',
  previous: person(),
  doc: person(),
  user: district,
  ...overrides,
})

describe('users', () => {
  it('creating a user records who, with what roles', () => {
    const [entry] = auditEntries(users({ operation: 'create', previous: null }))
    expect(entry).toMatchObject({
      action: 'user-create',
      contentType: 'users',
      documentId: '9',
      documentTitle: 'Ana Ruiz',
      tenant: null,
      actor: '3',
      summary: 'Roles: school-manager',
    })
  })

  it('a grant change is its own entry, before and after in words', () => {
    expect(auditEntries(users({ doc: person({ autoApprove: ['posts.routine'] }) }))).toEqual([
      expect.objectContaining({
        action: 'grant-change',
        summary: 'Auto-approval: none → Posts: routine posts',
      }),
    ])
  })

  it('a role, school or alert change is a user-change naming what changed', () => {
    const [entry] = auditEntries(
      users({
        doc: person({ roles: ['district-admin'], tenants: [{ tenant: 8 }], receivesAlerts: false }),
      }),
    )
    expect(entry).toMatchObject({ action: 'user-change' })
    expect(entry!.summary).toBe(
      'Roles: school-manager → district-admin; Schools changed; Alert emails: on → off',
    )
  })

  it('a contributor’s pages or boards changing is recorded; the same ones in another order are not', () => {
    const change = (from: unknown[], to: unknown[]) =>
      auditEntries(
        users({ previous: person({ pageSections: from }), doc: person({ pageSections: to }) }),
      ).map((e) => e.summary)
    expect(change([3], [3, 4])).toEqual(['Pages they look after changed'])
    expect(change([3, { id: 4 }], [4, 3])).toEqual([])
    expect(
      auditEntries(
        users({ previous: person({ postBoards: [] }), doc: person({ postBoards: [5] }) }),
      ).map((e) => e.summary),
    ).toEqual(['Boards they post on changed'])
  })

  it('a grant and a role changed together make two entries', () => {
    expect(
      auditEntries(
        users({ doc: person({ roles: ['district-admin'], autoApprove: ['posts.routine'] }) }),
      ).map((e) => e.action),
    ).toEqual(['user-change', 'grant-change'])
  })

  it('a login, a password change or any other bookkeeping records nothing', () => {
    expect(
      auditEntries(
        users({
          previous: person({ lastLoginAt: null, loginAttempts: 0, hash: 'a', salt: 'b' }),
          doc: person({ lastLoginAt: '2026-10-27', loginAttempts: 1, hash: 'c', salt: 'd' }),
        }),
      ),
    ).toEqual([])
  })

  it('never writes a password, hash or token into a summary', () => {
    const entries = auditEntries(
      users({
        operation: 'create',
        previous: null,
        doc: person({ password: 'p', hash: 'h', salt: 's', resetPasswordToken: 't' }),
      }),
    )
    expect(JSON.stringify(entries)).not.toMatch(/"p"|"h"|"s"|"t"|hash|salt|token|password/i)
  })

  it('a successful sign-in is a login, by the person signing in', () => {
    expect(
      auditEntries({
        collection: 'users',
        operation: 'login',
        previous: null,
        doc: person(),
        user: person(),
      }),
    ).toEqual([
      expect.objectContaining({
        action: 'login',
        contentType: 'users',
        documentId: '9',
        documentTitle: 'Ana Ruiz',
        tenant: null,
        actor: '9',
        actorLabel: 'x@dd2.org',
        summary: '',
      }),
    ])
  })

  it('a login entry names the user even when the request carries no user yet', () => {
    const [entry] = auditEntries({
      collection: 'users',
      operation: 'login',
      previous: null,
      doc: person(),
      user: null,
    })
    expect(entry).toMatchObject({ action: 'login', actor: '9', actorLabel: 'x@dd2.org' })
  })

  it('deleting a user is a user-delete', () => {
    expect(auditEntries(users({ operation: 'delete' })).map((e) => e.action)).toEqual([
      'user-delete',
    ])
  })

  it('a user with no name is named by their email', () => {
    const [entry] = auditEntries(
      users({ operation: 'create', previous: null, doc: person({ name: null }) }),
    )
    expect(entry!.documentTitle).toBe('x@dd2.org')
  })
})

describe('anything else', () => {
  it('a collection the trail does not cover records nothing', () => {
    expect(auditEntries({ ...pages({}), collection: 'search' })).toEqual([])
  })
})

describe('comments on publish, schedule and send (Jason, 2026-11-12)', () => {
  it('a school’s comment on sending is on the submit entry, trimmed', () => {
    const [entry] = auditEntries(
      pages({ doc: page({ reviewState: 'submitted' }), comment: '  Spring bus times.  ' }),
    )
    expect(entry).toMatchObject({ action: 'submit', comment: 'Spring bus times.' })
  })

  it('the district’s comment on publishing is on the publish entry', () => {
    const [entry] = auditEntries(
      pages({
        user: district,
        previous: page({ _status: 'draft' }),
        doc: page({ _status: 'published' }),
        comment: 'Checked with the principal.',
      }),
    )
    expect(entry).toMatchObject({ action: 'publish', comment: 'Checked with the principal.' })
  })

  it('a request for changes carries its note as the comment', () => {
    const [entry] = auditEntries(
      pages({
        user: district,
        previous: page({ reviewState: 'submitted' }),
        doc: page({ reviewState: 'changes-requested', reviewNote: 'Add return times.' }),
      }),
    )
    expect(entry).toMatchObject({ action: 'request-changes', comment: 'Add return times.' })
  })

  it('no comment is an empty one', () => {
    const [entry] = auditEntries(pages({ doc: page({ reviewState: 'submitted' }), comment: '   ' }))
    expect(entry?.comment).toBe('')
  })
})

describe('a publish names the version it made (Jason, 2026-11-12: History is publishes)', () => {
  it('on publish, approve, auto-approve and restore; not on a send', () => {
    const publish = auditEntries(
      pages({
        user: district,
        previous: page({ _status: 'draft' }),
        doc: page({ _status: 'published' }),
        versionId: '88',
      }),
    )
    expect(publish[0]).toMatchObject({ action: 'publish', versionId: '88' })
    const sent = auditEntries(pages({ doc: page({ reviewState: 'submitted' }), versionId: '89' }))
    expect(sent[0]).toMatchObject({ action: 'submit', versionId: null })
  })
})

describe('alerts (Jason, 2026-11-12): who posted a banner, changed it, took it down', () => {
  const alert = { id: 12, text: 'Schools are closed on Tuesday because of snow.' }
  const alerts = (over: Partial<AuditInput>): AuditInput => ({
    collection: 'alerts',
    operation: 'create',
    previous: null,
    doc: alert,
    user: district,
    ...over,
  })

  it('posting one is a publish, named by its words, for no one school', () => {
    expect(auditEntries(alerts({}))).toEqual([
      expect.objectContaining({
        action: 'publish',
        contentType: 'alerts',
        documentId: '12',
        documentTitle: 'Schools are closed on Tuesday because of snow.',
        tenant: null,
        actor: '3',
      }),
    ])
  })

  it('changing one is a publish too; removing one is a delete', () => {
    expect(auditEntries(alerts({ operation: 'update', previous: alert }))[0]?.action).toBe(
      'publish',
    )
    expect(auditEntries(alerts({ operation: 'delete', previous: alert }))[0]?.action).toBe('delete')
  })
})

describe('files in the library (Jason, 2026-11-13): no approval, nothing unseen', () => {
  const file = { id: 31, tenant: 7, title: 'Lunch menu, November', filename: 'lunch-nov.pdf' }
  const files = (over: Partial<AuditInput>): AuditInput => ({
    collection: 'resources',
    operation: 'create',
    previous: null,
    doc: file,
    user: district,
    ...over,
  })

  it('an upload is a publish, named by its title, for its school', () => {
    expect(auditEntries(files({}))).toEqual([
      expect.objectContaining({
        action: 'publish',
        contentType: 'resources',
        documentId: '31',
        documentTitle: 'Lunch menu, November',
        tenant: '7',
      }),
    ])
  })

  it('a change is a publish; a removal a delete; untitled, it is named by its file', () => {
    expect(auditEntries(files({ operation: 'update', previous: file }))[0]?.action).toBe('publish')
    expect(auditEntries(files({ operation: 'delete', previous: file }))[0]?.action).toBe('delete')
    expect(auditEntries(files({ doc: { ...file, title: '' } }))[0]?.documentTitle).toBe(
      'lunch-nov.pdf',
    )
  })

  /** Replace a file (Jason, 2026-11-16): the log says so, naming the old file and the new. */
  it('a new file in its place says “Replaced the file”, old → new', () => {
    const [entry] = auditEntries(
      files({ operation: 'update', previous: file, doc: { ...file, filename: 'lunch-dec.pdf' } }),
    )
    expect(entry).toMatchObject({
      action: 'publish',
      summary: 'Replaced the file: lunch-nov.pdf → lunch-dec.pdf',
    })
    expect(auditEntries(files({ operation: 'update', previous: file }))[0]?.summary).toBe('')
  })
})

/**
 * A translation marked checked (Phase 7 PR 4; Jason, 2026-12-09: "in the activity log"). Filed
 * under the page or post itself, so it reads with that document's history.
 */
describe('translations checked (Phase 7 PR 4)', () => {
  const check = {
    id: 40,
    docCollection: 'pages',
    docId: '12',
    docTitle: 'Kindergarten registration',
    tenant: 7,
    locale: 'es',
  }
  const verifications = (over: Partial<AuditInput>): AuditInput => ({
    collection: 'translation-verifications',
    operation: 'create',
    previous: null,
    doc: check,
    user: district,
    ...over,
  })

  it('marking one checked is an entry for the page, in the language’s own name', () => {
    expect(auditEntries(verifications({}))).toEqual([
      expect.objectContaining({
        action: 'verify-translation',
        contentType: 'pages',
        documentId: '12',
        documentTitle: 'Kindergarten registration',
        tenant: '7',
        actor: '3',
        summary: 'Checked the Español translation',
      }),
    ])
  })

  it('checked again after the English changed reads the same way', () => {
    expect(auditEntries(verifications({ operation: 'update', previous: check }))).toEqual([
      expect.objectContaining({ action: 'verify-translation', documentId: '12' }),
    ])
  })

  it('a check taken back says so', () => {
    expect(
      auditEntries(verifications({ operation: 'delete', doc: null, previous: check })),
    ).toEqual([
      expect.objectContaining({
        action: 'verify-translation',
        summary: 'Took back the check of the Español translation',
      }),
    ])
  })
})

describe('languages turned on and off (Phase 7 PR 6)', () => {
  const languages = (
    previous: Record<string, unknown>,
    doc: Record<string, unknown>,
  ): AuditInput => ({
    collection: 'languages',
    operation: 'update',
    previous: { id: 1, ...previous },
    doc: { id: 1, ...doc },
    user: district,
  })

  it('a change is one district-wide entry naming what was turned on and off', () => {
    expect(auditEntries(languages({ es: true, ko: true }, { es: true, ar: true }))).toEqual([
      expect.objectContaining({
        action: 'languages-change',
        contentType: 'languages',
        documentTitle: 'Languages',
        tenant: null,
        actor: '3',
        summary: 'Turned on Arabic. Turned off Korean.',
      }),
    ])
  })

  it('a save that changes nothing records nothing', () => {
    expect(auditEntries(languages({ es: true }, { es: true }))).toEqual([])
  })
})
