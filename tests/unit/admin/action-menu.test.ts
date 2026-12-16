import { describe, expect, it } from 'vitest'

import { ADMIN_SETTINGS } from '@/admin/Administration/administration'
import {
  DISTRICT_MENU,
  SCHOOL_MENU,
  everythingElse,
  isCurrent,
  type MenuItem,
} from '@/admin/Nav/action-menu'

/**
 * The short menus of actions (Jason, 2026-11-18) — PURE: what each plane lists, in order, which
 * items open the panel beside the menu, and which item is the current place.
 */

const item = (menu: readonly MenuItem[], label: string) => menu.find((i) => i.label === label)!

describe('DISTRICT_MENU', () => {
  it('lists the district’s actions, in order', () => {
    expect(DISTRICT_MENU.map((i) => i.label)).toEqual([
      'Approvals',
      'Pages',
      'Posts',
      'Events',
      'Files',
      'Alerts',
      'Meetings',
      'Staff',
      'Site settings',
      'Administration',
    ])
  })

  /** Jason, 2026-12-16: every district setting is in Administration, so the fold lists none of them. */
  it('Administration covers its settings: none is listed apart', () => {
    const admin = {
      label: 'Administration',
      entities: ADMIN_SETTINGS.map(({ slug, label }) => ({ slug, label, type: 'collections' })),
    }
    expect(everythingElse([admin], DISTRICT_MENU)).toEqual([])
    for (const path of ['/admin/administration', '/admin/translations'])
      expect(isCurrent(item(DISTRICT_MENU, 'Administration'), path)).toBe(true)
  })

  it('Pages, Posts, Events and Files open the panel beside the menu', () => {
    expect(DISTRICT_MENU.filter((i) => i.panel).map((i) => [i.label, i.panel])).toEqual([
      ['Pages', 'pages'],
      ['Posts', 'boards'],
      ['Events', 'calendars'],
      ['Files', 'files'],
    ])
  })

  it('keeps the ids the existing links had', () => {
    expect(item(DISTRICT_MENU, 'Approvals').id).toBe('nav-approvals')
    expect(item(DISTRICT_MENU, 'Files').id).toBe('nav-file-library')
  })
})

describe('SCHOOL_MENU — the same, less what is the district’s', () => {
  it('lists a school manager’s actions, in order', () => {
    expect(SCHOOL_MENU.map((i) => i.label)).toEqual(['Pages', 'Posts', 'Events', 'Files'])
  })

  it('the same panels, and the same ids as the district’s', () => {
    for (const label of ['Pages', 'Posts', 'Events', 'Files']) {
      expect(item(SCHOOL_MENU, label).id).toBe(item(DISTRICT_MENU, label).id)
      expect(item(SCHOOL_MENU, label).panel).toBe(item(DISTRICT_MENU, label).panel)
    }
  })

  it('their task screens count as the item they belong to', () => {
    expect(isCurrent(item(SCHOOL_MENU, 'Pages'), '/admin/update-page')).toBe(true)
    expect(isCurrent(item(SCHOOL_MENU, 'Pages'), '/admin/new-page')).toBe(true)
    expect(isCurrent(item(SCHOOL_MENU, 'Posts'), '/admin/new-post')).toBe(true)
    expect(isCurrent(item(SCHOOL_MENU, 'Events'), '/admin/new-event')).toBe(true)
    expect(isCurrent(item(SCHOOL_MENU, 'Files'), '/admin/upload-file')).toBe(true)
    expect(isCurrent(item(SCHOOL_MENU, 'Files'), '/admin/replace-file')).toBe(true)
  })
})

describe('isCurrent', () => {
  it('the item’s own screen', () => {
    expect(isCurrent(item(DISTRICT_MENU, 'Approvals'), '/admin/approvals')).toBe(true)
  })

  it('a document under a collection’s list', () => {
    expect(isCurrent(item(DISTRICT_MENU, 'Administration'), '/admin/collections/users/4')).toBe(
      true,
    )
  })

  it('a page’s form counts as Pages', () => {
    expect(isCurrent(item(DISTRICT_MENU, 'Pages'), '/admin/collections/pages/12')).toBe(true)
  })

  it('a post’s form counts as Posts', () => {
    expect(isCurrent(item(DISTRICT_MENU, 'Posts'), '/admin/collections/posts/3')).toBe(true)
  })

  it('not a longer slug that merely starts the same', () => {
    expect(isCurrent(item(DISTRICT_MENU, 'Pages'), '/admin/collections/pages-archive')).toBe(false)
  })

  it('elsewhere', () => {
    expect(isCurrent(item(DISTRICT_MENU, 'Alerts'), '/admin')).toBe(false)
  })
})

describe('everythingElse — the fold lists only what the menu does not', () => {
  // Payload's groups as the district sees them (getNavGroups), trimmed to slugs.
  const group = (label: string, ...slugs: string[]) => ({
    label,
    entities: slugs.map((slug) => ({ slug, label: slug, type: 'collections' as const })),
  })
  const groups = [
    group('Administration', 'tenants', 'users', 'audit-events'),
    group(
      'Content',
      'pages',
      'posts',
      'post-boards',
      'post-folders',
      'post-tags',
      'calendars',
      'events',
    ),
    group(
      'Site',
      'navigation',
      'alerts',
      'resources',
      'resource-folders',
      'meetings',
      'meeting-papers',
    ),
    group('Staff directory', 'people', 'staff-groups', 'school-leaders'),
  ]
  const slugs = (g: ReturnType<typeof everythingElse>) =>
    g.map((x) => [x.label, x.entities.map((e) => e.slug)])

  it('drops each collection the district’s menu already opens (Jason, 2026-12-01)', () => {
    expect(slugs(everythingElse(groups, DISTRICT_MENU))).toEqual([])
  })

  /** Boards and folders are managed on the Posts screen (Jason, 2026-12-03): Posts covers them. */
  it('Posts covers boards and folders — they are not listed apart', () => {
    expect(item(DISTRICT_MENU, 'Posts').covers).toEqual(['post-boards', 'post-folders'])
  })

  it('nothing is left over today; a new collection would show here rather than nowhere', () => {
    expect(slugs(everythingElse([group('Content', 'pages', 'brand-new')], DISTRICT_MENU))).toEqual([
      ['Content', ['brand-new']],
    ])
  })

  it('drops a group the menu empties', () => {
    expect(slugs(everythingElse([group('Content', 'pages', 'posts')], DISTRICT_MENU))).toEqual([])
  })

  it('every menu item but the Approvals screen names its collection', () => {
    expect(DISTRICT_MENU.filter((i) => !i.collection).map((i) => i.label)).toEqual(['Approvals'])
  })
})
