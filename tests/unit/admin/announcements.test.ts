import { describe, expect, it } from 'vitest'

import {
  announcementStatus,
  boardFromQuery,
  boardHref,
  canDeletePost,
  checkBoardMove,
  checkBoardRename,
  checkFolderRename,
  checkBoardInFolder,
  checkNewFolder,
  createPostFormHref,
  findBoard,
  newPostHref,
  thumbnailSrc,
  newPostStep,
  soleBoard,
  wantsNewPost,
} from '@/admin/Announcements/announcements'
import type { SiteNode } from '@/admin/Boards/board-tree'

/**
 * The announcements screen (Jason, 2026-11-04): Finalsite's Posts module — a site's folders, a
 * folder's boards, a board's posts, and "Create post" at the top right starting a post on that
 * board. The pure decisions under it. The screen itself is custom admin React, locked by
 * `tests/e2e/announcements.spec.ts` per CLAUDE.md's exception table.
 */

const tree: SiteNode[] = [
  {
    id: '1',
    name: 'District',
    folders: [{ id: '10', name: 'News', boards: [{ id: '100', name: 'Superintendent' }] }],
  },
  {
    id: '2',
    name: 'School A',
    folders: [
      {
        id: '20',
        name: 'Athletics',
        boards: [
          { id: '200', name: 'Fall sports' },
          { id: '201', name: 'Spring sports' },
        ],
      },
      { id: '21', name: 'Main office', boards: [] },
    ],
  },
]

describe('boardFromQuery — the board named in the address', () => {
  it('reads one numeric id', () => {
    expect(boardFromQuery({ board: '200' })).toBe('200')
  })

  it('refuses anything else, so nothing odd reaches a query', () => {
    expect(boardFromQuery({})).toBeNull()
    expect(boardFromQuery(undefined)).toBeNull()
    expect(boardFromQuery(null)).toBeNull()
    expect(boardFromQuery({ board: '' })).toBeNull()
    expect(boardFromQuery({ board: 'abc' })).toBeNull()
    expect(boardFromQuery({ board: '12; drop' })).toBeNull()
    expect(boardFromQuery({ board: ['1', '2'] })).toBeNull()
    expect(boardFromQuery({ board: { in: ['1'] } })).toBeNull()
  })
})

describe('boardHref / newPostHref — where the screens link', () => {
  it('opens a board on the announcements screen', () => {
    expect(boardHref('200')).toBe('/admin/collections/posts?board=200')
  })

  /**
   * "New announcement" has its own screen (Jason, 2026-12-02): started on a board it shows only
   * that board; started anywhere else it asks for the board first.
   */
  it('starts a new announcement on its own screen, with or without the board', () => {
    expect(newPostHref('200')).toBe('/admin/new-post?board=200')
    expect(newPostHref()).toBe('/admin/new-post')
    expect(newPostHref(null)).toBe('/admin/new-post')
  })

  /** Once the board is known: the post's own form, headline and words together (2026-12-02). */
  it('opens the post’s own form on the board to write it', () => {
    expect(createPostFormHref('200')).toBe('/admin/collections/posts/create?board=200')
  })
})

describe('wantsNewPost — is the headline showing?', () => {
  it('is on only for new=1', () => {
    expect(wantsNewPost({ new: '1' })).toBe(true)
    expect(wantsNewPost({ board: '200', new: '1' })).toBe(true)
    expect(wantsNewPost({})).toBe(false)
    expect(wantsNewPost({ new: 'yes' })).toBe(false)
    expect(wantsNewPost({ new: ['1'] })).toBe(false)
    expect(wantsNewPost(undefined)).toBe(false)
  })
})

describe('findBoard — the chosen board, with its site and folder', () => {
  it('finds a board anywhere in the tree', () => {
    expect(findBoard(tree, '201')).toEqual({
      site: 'School A',
      folder: 'Athletics',
      board: 'Spring sports',
      folderId: '20',
    })
  })

  it('is null for a board not in the tree — one the viewer cannot read', () => {
    expect(findBoard(tree, '999')).toBeNull()
    expect(findBoard(tree, null)).toBeNull()
  })
})

describe('soleBoard — opening straight onto the only board', () => {
  it('is that board when the viewer has exactly one', () => {
    expect(
      soleBoard([
        {
          id: '2',
          name: 'School A',
          folders: [{ id: '20', name: 'News', boards: [{ id: '200', name: 'General' }] }],
        },
      ]),
    ).toBe('200')
  })

  it('is null with several, or none', () => {
    expect(soleBoard(tree)).toBeNull()
    expect(soleBoard([])).toBeNull()
  })
})

describe('announcementStatus — one word for where a post stands', () => {
  it('tells the district the publishing state', () => {
    expect(announcementStatus({ _status: 'published' }, 'district')).toBe('Published')
    expect(announcementStatus({ _status: 'draft' }, 'district')).toBe('Draft')
    expect(announcementStatus({ reviewState: 'submitted' }, 'district')).toBe(
      'Waiting for approval',
    )
    expect(announcementStatus({ reviewState: 'changes-requested' }, 'district')).toBe('Sent back')
  })

  it('says a post approved for later is scheduled — in a school’s words, approved (Jason, 2026-11-04)', () => {
    expect(announcementStatus({ reviewState: 'scheduled' }, 'district')).toBe('Scheduled')
    expect(announcementStatus({ reviewState: 'scheduled' }, 'school')).toBe(
      'Approved, goes live later',
    )
  })

  it('puts a waiting change ahead of a published version', () => {
    expect(announcementStatus({ _status: 'published', reviewState: 'submitted' }, 'district')).toBe(
      'Waiting for approval',
    )
  })

  it('tells a school in their words — never draft or publish (`04` §2.1)', () => {
    expect(announcementStatus({ _status: 'published' }, 'school')).toBe('On the website')
    expect(announcementStatus({ _status: 'draft' }, 'school')).toBe('Not sent yet')
    expect(announcementStatus({ reviewState: 'submitted' }, 'school')).toBe('Sent for approval')
    expect(announcementStatus({ reviewState: 'changes-requested' }, 'school')).toBe('Needs changes')
    for (const doc of [{ _status: 'published' }, { _status: 'draft' }, {}]) {
      expect(announcementStatus(doc, 'school').toLowerCase()).not.toMatch(/draft|publish/)
    }
  })
})

/**
 * The New announcement screen (Jason, 2026-12-02): THE BOARD COMES FIRST. Nothing is created until
 * a board is known, and the headline step shows only that board.
 */
describe('newPostStep — which step of New announcement to show', () => {
  it('goes straight to writing when the board is named and the viewer can see it', () => {
    expect(newPostStep(tree, '201')).toEqual({
      step: 'write',
      board: {
        id: '201',
        site: 'School A',
        folder: 'Athletics',
        board: 'Spring sports',
        folderId: '20',
      },
    })
  })

  it('goes straight to writing when there is only one board to choose', () => {
    expect(newPostStep([tree[0]!], null)).toMatchObject({ step: 'write', board: { id: '100' } })
  })

  it('asks for the board when there is more than one', () => {
    expect(newPostStep(tree, null)).toMatchObject({ step: 'choose', refused: false })
  })

  /** A board the viewer cannot see — another school's, or removed — is asked again, and said. */
  it('asks again, saying so, when the named board cannot be opened', () => {
    expect(newPostStep(tree, '999')).toMatchObject({ step: 'choose', refused: true })
  })

  /** Empty folders are not choices: only sites and folders that hold a board are listed. */
  it('lists only the folders that hold a board', () => {
    const step = newPostStep(tree, null)
    expect(step.step === 'choose' && step.tree[1]!.folders.map((f) => f.id)).toEqual(['20'])
  })

  it('says there is nothing to post on when the viewer has no boards', () => {
    expect(newPostStep([], null)).toEqual({ step: 'none' })
    expect(newPostStep([{ id: '3', name: 'School B', folders: [] }], '5')).toEqual({ step: 'none' })
  })
})

/** New board (Jason, 2026-12-02): a site, a folder of that site or a new one, and a name. */
describe('canDeletePost', () => {
  const never = { publishedDate: null, status: 'draft', reviewState: null }

  it('offers the district every post', () => {
    expect(
      canDeletePost({
        district: true,
        publishedDate: '2026-11-01',
        status: 'published',
        reviewState: null,
      }),
    ).toBe(true)
  })

  it('offers a school a post that was never live, sent or not', () => {
    expect(canDeletePost({ district: false, ...never })).toBe(true)
    expect(canDeletePost({ district: false, ...never, reviewState: 'submitted' })).toBe(true)
  })

  it('not a post that is live, was live, or is approved for later', () => {
    expect(canDeletePost({ district: false, ...never, status: 'published' })).toBe(false)
    expect(canDeletePost({ district: false, ...never, publishedDate: '2026-11-01' })).toBe(false)
    expect(canDeletePost({ district: false, ...never, reviewState: 'scheduled' })).toBe(false)
  })
})

/**
 * The board's own actions on the Posts screen (Jason, 2026-12-03): rename it, move it to another
 * folder of its site (or a new one), rename its folder. The editor's answer, in the dialog's words;
 * the collections' hooks are still the guarantee (`placeInFolder`).
 */
describe('checkBoardRename', () => {
  const site = tree[1]!

  it('a new name, trimmed', () => {
    expect(checkBoardRename(' Fall teams ', '200', site)).toEqual({ ok: true, name: 'Fall teams' })
  })

  it('a name is needed', () => {
    expect(checkBoardRename('   ', '200', site)).toEqual({
      ok: false,
      error: 'Give the board a name.',
    })
  })

  it('not the name of another board in its folder — any case', () => {
    expect(checkBoardRename('spring SPORTS', '200', site)).toEqual({
      ok: false,
      error: 'This folder already has a board called that.',
    })
  })

  it('its own name, in another case, is fine', () => {
    expect(checkBoardRename('FALL SPORTS', '200', site)).toEqual({ ok: true, name: 'FALL SPORTS' })
  })
})

describe('checkBoardMove', () => {
  const site = tree[1]!

  it('to another folder of its site', () => {
    expect(checkBoardMove({ folder: '21', newFolder: '' }, '200', site)).toEqual({
      ok: true,
      folder: { id: '21' },
    })
  })

  it('to a new folder, named', () => {
    expect(checkBoardMove({ folder: 'new', newFolder: ' Arts ' }, '200', site)).toEqual({
      ok: true,
      folder: { name: 'Arts' },
    })
  })

  it('a new folder needs a name, and not one the site already has', () => {
    expect(checkBoardMove({ folder: 'new', newFolder: ' ' }, '200', site)).toEqual({
      ok: false,
      error: 'Name the new folder.',
    })
    expect(checkBoardMove({ folder: 'new', newFolder: 'main office' }, '200', site)).toEqual({
      ok: false,
      error: 'This site already has a folder called that. Choose it instead.',
    })
  })

  it('its own folder is no move; a folder not of its site is refused', () => {
    expect(checkBoardMove({ folder: '20', newFolder: '' }, '200', site)).toEqual({
      ok: false,
      error: 'It is already in this folder. Choose another.',
    })
    expect(checkBoardMove({ folder: '10', newFolder: '' }, '200', site)).toEqual({
      ok: false,
      error: 'Choose a folder, or make a new one.',
    })
  })

  it('not into a folder that has a board of the same name', () => {
    const clash: SiteNode = {
      ...site,
      folders: [
        ...site.folders,
        { id: '22', name: 'Teams', boards: [{ id: '300', name: 'Fall Sports' }] },
      ],
    }
    expect(checkBoardMove({ folder: '22', newFolder: '' }, '200', clash)).toEqual({
      ok: false,
      error: 'That folder already has a board called “Fall sports”.',
    })
  })
})

describe('checkFolderRename', () => {
  const site = tree[1]!

  it('a new name, trimmed', () => {
    expect(checkFolderRename(' Sports ', '20', site)).toEqual({ ok: true, name: 'Sports' })
  })

  it('a name is needed, and not another folder’s of the site', () => {
    expect(checkFolderRename('', '20', site)).toEqual({
      ok: false,
      error: 'Give the folder a name.',
    })
    expect(checkFolderRename('MAIN office', '20', site)).toEqual({
      ok: false,
      error: 'This site already has a folder called that.',
    })
  })
})

describe('checkNewFolder — Add a folder (Jason, 2026-12-07)', () => {
  it('a name and one of the viewer’s sites', () => {
    expect(checkNewFolder({ site: '2', name: ' Clubs ' }, tree)).toEqual({
      ok: true,
      site: '2',
      name: 'Clubs',
    })
  })

  it('a site is needed, then a name not already a folder’s of it (any case)', () => {
    expect(checkNewFolder({ site: '', name: 'Clubs' }, tree)).toEqual({
      ok: false,
      error: 'Choose a site.',
    })
    expect(checkNewFolder({ site: '2', name: ' ' }, tree)).toEqual({
      ok: false,
      error: 'Give the folder a name.',
    })
    expect(checkNewFolder({ site: '2', name: 'athletics' }, tree)).toEqual({
      ok: false,
      error: 'This site already has a folder called that.',
    })
  })
})

describe('checkBoardInFolder — a folder’s Add a board', () => {
  it('a name, trimmed', () => {
    expect(checkBoardInFolder(' Winter sports ', '20', tree[1]!)).toEqual({
      ok: true,
      name: 'Winter sports',
    })
  })

  it('a name is needed, and not one of the folder’s boards (any case)', () => {
    expect(checkBoardInFolder('', '20', tree[1]!)).toEqual({
      ok: false,
      error: 'Give the board a name.',
    })
    expect(checkBoardInFolder('FALL SPORTS', '20', tree[1]!)).toEqual({
      ok: false,
      error: 'This folder already has a board called that.',
    })
    // Another folder's board of that name is fine.
    expect(checkBoardInFolder('Fall sports', '21', tree[1]!)).toEqual({
      ok: true,
      name: 'Fall sports',
    })
  })
})

describe('thumbnailSrc — a post’s image beside its title (Jason, 2026-12-07)', () => {
  it('the library’s small size, else the image itself', () => {
    expect(
      thumbnailSrc({ url: '/media/a.jpg', sizes: { thumbnail: { url: '/media/a-400.webp' } } }),
    ).toBe('/media/a-400.webp')
    expect(thumbnailSrc({ url: '/media/a.jpg', sizes: { thumbnail: { url: null } } })).toBe(
      '/media/a.jpg',
    )
    expect(thumbnailSrc({ url: '/media/a.jpg' })).toBe('/media/a.jpg')
  })

  it('nothing for a document, or no file', () => {
    expect(thumbnailSrc({ kind: 'document', url: '/media/a.pdf' })).toBeNull()
    expect(thumbnailSrc({})).toBeNull()
    expect(thumbnailSrc(null)).toBeNull()
  })
})
