import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { settingTrail } from '@/admin/Administration/administration'
import {
  partClass,
  partFrom,
  partOf,
  SETTING_PARTS,
  settingPartHref,
  SITE_SETTINGS,
  siteSettingAt,
} from '@/admin/SiteSettings/site-settings'
import { Settings } from '@/collections/Settings'

/** Everything about one site on one screen (Jason, 2026-12-16) — PURE: the cards, the parts, the way back. */
describe('SITE_SETTINGS', () => {
  it('every card, grouped, in order', () => {
    expect(SITE_SETTINGS.map((g) => [g.label, g.cards.map((c) => c.label)])).toEqual([
      ['How it looks', ['Name and logos', 'Colors', 'Header']],
      [
        'Information',
        ['Contact information', 'School card', 'Numbers', 'Social media', 'State report card'],
      ],
      ['Getting around', ['Menus']],
      ['For its managers', ['Forms']],
    ])
  })

  it('each part has one card, and each card its own icon', () => {
    const cards = SITE_SETTINGS.flatMap((g) => g.cards)
    expect(cards.flatMap((c) => ('part' in c ? [c.part] : [])).sort()).toEqual(
      Object.keys(SETTING_PARTS).sort(),
    )
    expect(new Set(cards.map((c) => c.icon)).size).toBe(cards.length)
  })
})

describe('the settings form, in parts', () => {
  /** Every visible field's name, through the rows and folds that have none. */
  type Any = {
    name?: string
    type: string
    fields?: Any[]
    admin?: { hidden?: boolean; className?: string }
  }
  const shown = (Settings.fields as unknown as Any[]).filter(
    (f) => f.type !== 'ui' && f.admin?.hidden !== true,
  )

  it('no field is left out: each is in a part, and marked with it', () => {
    for (const field of shown) {
      const names = field.name
        ? [field.name]
        : (field.fields ?? []).flatMap((f) => (f.type === 'ui' ? [] : (f.name ?? [])))
      expect(names.length).toBeGreaterThan(0)
      for (const name of names) {
        const part = partOf(name)
        expect(part, `${name} is in no part, so no card opens it`).not.toBeNull()
        expect(field.admin?.className, name).toBe(partClass(part!))
      }
    }
  })

  it('the stylesheet hides the others for every part', () => {
    const css = readFileSync('src/admin/SiteSettings/setting-part.css', 'utf8')
    for (const part of Object.keys(SETTING_PARTS))
      expect(css).toContain(
        `[data-site-part='${part}'] .dd2-site-part:not(.dd2-site-part--${part})`,
      )
  })

  it('a part from the address; a field’s part from its path', () => {
    expect(partFrom('colors')).toBe('colors')
    for (const value of ['nothing', undefined, ['colors']]) expect(partFrom(value)).toBeNull()
    expect(partOf('socialLinks.0.url')).toBe('social')
    expect(partOf('tenant')).toBeNull()
    expect(settingPartHref('/admin/collections/settings/7', 'colors')).toBe(
      '/admin/collections/settings/7?part=colors',
    )
  })
})

describe('the way back', () => {
  const ROOT = { label: 'Site settings', url: '/admin/site-settings' }

  it('names the screen', () => {
    expect(siteSettingAt('/admin/collections/settings/7', 'colors')).toBe('Colors')
    expect(siteSettingAt('/admin/collections/settings/create', undefined)).toBe('All of them')
    expect(siteSettingAt('/admin/collections/navigation/3', 'colors')).toBe('Menus')
    expect(siteSettingAt('/admin/collections/pages/3', 'colors')).toBeNull()
    expect(siteSettingAt('/admin/collections/settings', undefined)).toBeNull()
  })

  it('is the breadcrumb, said whole: Payload’s would name the record by its number', () => {
    const payloads = [
      { label: 'Site settings', url: '/admin/collections/settings' },
      { label: '7' },
    ]
    const ours = [ROOT, { label: 'Colors' }]
    expect(settingTrail('/admin/collections/settings/7', payloads, 'colors')).toEqual(ours)
    expect(settingTrail('/admin/collections/settings/7', ours, 'colors')).toBeNull()
    expect(settingTrail('/admin/site-settings', payloads)).toEqual([{ label: 'Site settings' }])
    expect(settingTrail('/admin/approvals', ours)).toEqual([])
  })
})
