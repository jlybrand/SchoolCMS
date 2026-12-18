import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import {
  ADMIN_SETTINGS,
  ADMINISTRATION,
  adminSettingAt,
  hubAt,
  settingTrail,
} from '@/admin/Administration/administration'
import { contrastRatio } from '@/lib/contrast'

/** The district's settings in one place (Jason, 2026-12-16) — PURE: the list, and which is on screen. */
describe('ADMINISTRATION', () => {
  it('every setting, grouped, in order', () => {
    expect(ADMINISTRATION.map((g) => [g.label, g.settings.map((s) => s.label)])).toEqual([
      ['People', ['Users']],
      ['Sites', ['Sites']],
      ['Languages', ['Languages', 'Translations', 'Words to keep in English']],
      ['Posts', ['Post tags']],
      ['Meetings', ['Meeting reminders', 'Meeting types']],
      ['State requirements', ['State-required information', 'Report card reminders']],
      ['Records', ['Activity log']],
    ])
  })

  it('each once, at its own address, and saying what it is for', () => {
    expect(new Set(ADMIN_SETTINGS.map((s) => s.href)).size).toBe(ADMIN_SETTINGS.length)
    for (const { href, note } of ADMIN_SETTINGS) {
      expect(href).toMatch(/^\/admin\//)
      expect(note).not.toBe('')
    }
  })
})

describe('colors and icons (Jason, 2026-12-16)', () => {
  const tokens = readFileSync('src/app/(payload)/admin-tokens.css', 'utf8')
  const token = (name: string) => new RegExp(`--admin-${name}: (#[0-9a-f]{6})`).exec(tokens)?.[1]

  it('a color for each group, all different, that its white icon reads on', () => {
    const colors = ADMINISTRATION.map(({ tone }) => token(`tone-${tone}`))
    expect(new Set(colors).size).toBe(ADMINISTRATION.length)
    for (const color of colors)
      expect(contrastRatio(color!, token('brand-contrast')!)).toBeGreaterThanOrEqual(4.5)
  })

  it('an icon for each setting, no two alike', () => {
    expect(new Set(ADMIN_SETTINGS.map((s) => s.icon)).size).toBe(ADMIN_SETTINGS.length)
  })
})

describe('adminSettingAt', () => {
  it.each([
    ['/admin/collections/users', 'Users'],
    ['/admin/collections/users/4', 'Users'],
    ['/admin/globals/languages', 'Languages'],
    ['/admin/translations', 'Translations'],
    ['/admin/collections/translation-overrides', 'Translations'],
    ['/admin/collections/audit-events/9', 'Activity log'],
  ])('%s is %s', (path, label) => {
    expect(adminSettingAt(path)?.label).toBe(label)
  })

  it.each([
    '/admin',
    '/admin/collections/pages/4',
    '/admin/collections/users-old',
    '/admin/approvals',
  ])('%s is not one', (path) => {
    expect(adminSettingAt(path)).toBeNull()
  })
})

describe('settingTrail — the breadcrumb, with the way back first', () => {
  const ROOT = { label: 'Administration', url: '/admin/administration' }
  const USERS = { label: 'Users', url: '/admin/collections/users' }

  it('puts Administration before Payload’s own, once', () => {
    const now = [USERS, { label: 'Pat Reed' }]
    expect(settingTrail('/admin/collections/users/4', now)).toEqual([ROOT, ...now])
    expect(settingTrail('/admin/collections/users/4', [ROOT, ...now])).toBeNull()
  })

  it('says the whole of it on our own screens, whatever was there before', () => {
    expect(settingTrail('/admin/administration', [ROOT, USERS])).toEqual([
      { label: 'Administration' },
    ])
    expect(settingTrail('/admin/administration', [{ label: 'Administration' }])).toBeNull()
    const translations = [ROOT, { label: 'Translations' }]
    expect(settingTrail('/admin/translations', [ROOT, USERS])).toEqual(translations)
    expect(settingTrail('/admin/translations', translations)).toBeNull()
  })

  it('leads back to Staff and to Meetings as it does to Administration', () => {
    const people = [{ label: 'Staff members', url: '/admin/collections/people' }]
    expect(settingTrail('/admin/collections/people/3', people)).toEqual([
      { label: 'Staff', url: '/admin/staff' },
      ...people,
    ])
    expect(hubAt('/admin/collections/meeting-papers/4')?.back).toBe('All meetings')
    expect(hubAt('/admin/meetings')?.path).toBe('/admin/all-meetings')
    expect(settingTrail('/admin/staff', [])).toEqual([{ label: 'Staff' }])
    for (const path of ['/admin/all-meetings', '/admin/staff', '/admin/administration'])
      expect(hubAt(path)).toBeNull()
  })

  it('leaves every other screen alone, but for one left over from a setting', () => {
    const pages = [{ label: 'Pages', url: '/admin/collections/pages' }]
    expect(settingTrail('/admin/collections/pages', pages)).toBeNull()
    expect(settingTrail('/admin/approvals', [])).toBeNull()
    expect(settingTrail('/admin/approvals', [ROOT, USERS])).toEqual([])
  })
})
