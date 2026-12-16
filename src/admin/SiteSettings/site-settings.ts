import type { SettingIconName, SettingTone } from '@/admin/Administration/administration'
import type { SiteRecordKind } from '@/admin/SiteRecords/site-records'

/**
 * SITE SETTINGS (Jason, 2026-12-16): everything about the PICKED site on one screen (`SiteSettingsView`), as
 * Administration is for the district. Each card opens one thing.
 *
 * Some are records of their own (menus, contact information, the state report card). The rest are PARTS of
 * the site's one settings record, whose form was a single long page: a card opens it at `?part=`,
 * showing that part only (`SettingPart`). Every field belongs to exactly one part.
 *
 * PURE.
 */
export const SITE_SETTINGS_PATH = '/admin/site-settings'

/** The parts of the settings record, and the fields of each (`Settings.ts` marks them). */
export const SETTING_PARTS = {
  identity: {
    label: 'Name and logos',
    fields: [
      'siteTitle',
      'logo',
      'secondaryLogo',
      'primaryThumbnail',
      'secondaryThumbnail',
      'defaultDescription',
    ],
  },
  colors: { label: 'Colors', fields: ['primaryColor', 'secondaryColor'] },
  header: { label: 'Header', fields: ['header'] },
  schoolCard: { label: 'School card', fields: ['schoolCard'] },
  numbers: { label: 'Numbers', fields: ['figures'] },
  social: { label: 'Social media', fields: ['socialLinks'] },
  forms: { label: 'Forms', fields: ['forms'] },
} as const satisfies Record<string, { label: string; fields: readonly string[] }>

export type SettingPart = keyof typeof SETTING_PARTS

const PARTS = Object.keys(SETTING_PARTS) as SettingPart[]

export const partFrom = (value: unknown): SettingPart | null =>
  PARTS.find((part) => part === value) ?? null

/** The part a field is in, by its form path (`socialLinks.0.url`); null for one in none. */
export const partOf = (path: string): SettingPart | null => {
  const top = path.split('.')[0]
  return (
    PARTS.find((part) => (SETTING_PARTS[part].fields as readonly string[]).includes(top!)) ?? null
  )
}

/** The classes a field declares: hidden while another part is open (`setting-part.css`). */
export const partClass = (part: SettingPart): string => `dd2-site-part dd2-site-part--${part}`

type Card = { label: string; note: string; icon: SettingIconName; schoolsOnly?: true } & (
  { part: SettingPart } | { record: SiteRecordKind }
)

export type SiteGroup = { id: string; label: string; tone: SettingTone; cards: readonly Card[] }

const part = (name: SettingPart, icon: SettingIconName, note: string): Card => ({
  label: SETTING_PARTS[name].label,
  note,
  icon,
  part: name,
})

export const SITE_SETTINGS: readonly SiteGroup[] = [
  {
    id: 'look',
    label: 'How it looks',
    tone: 'blue',
    cards: [
      part('identity', 'image', 'The site’s name, logos and description'),
      part('colors', 'palette', 'The main color and the accent'),
      part('header', 'panel-top', 'The second line under the name'),
    ],
  },
  {
    id: 'information',
    label: 'Information',
    tone: 'green',
    cards: [
      {
        label: 'Contact information',
        note: 'Phone, email, address, office hours',
        icon: 'phone',
        record: 'contactInfo',
      },
      part('schoolCard', 'id-card', 'Contact us, Report an absence, Enroll'),
      part('numbers', 'chart-column', 'Figures for the Numbers band'),
      part('social', 'share-2', 'Accounts at the bottom of every page'),
      {
        label: 'State report card',
        note: 'The link to the state’s page',
        icon: 'award',
        record: 'reportCards',
        schoolsOnly: true,
      },
    ],
  },
  {
    id: 'navigation',
    label: 'Getting around',
    tone: 'purple',
    cards: [
      {
        label: 'Menus',
        note: 'The links across the top of the site',
        icon: 'menu',
        record: 'menus',
      },
    ],
  },
  {
    id: 'managers',
    label: 'For its managers',
    tone: 'brown',
    cards: [part('forms', 'clipboard-list', 'Which site task forms its managers use')],
  },
]

/** The settings record's own address, opened at a part. */
export const settingPartHref = (record: string, part: SettingPart): string =>
  `${record}?part=${part}`

/** The collections whose records are opened from here. */
export const SITE_SETTING_COLLECTIONS = {
  settings: 'Site settings',
  navigation: 'Menus',
  'contact-info': 'Contact information',
  'report-cards': 'State report card',
} as const

const RECORD = /^\/admin\/collections\/([^/]+)\/[^/]+/

/** What a site setting's screen is called: its part, or its record; null for any other screen. */
export const siteSettingAt = (pathname: string, part: unknown): string | null => {
  const slug = RECORD.exec(pathname)?.[1]
  if (slug === undefined || !(slug in SITE_SETTING_COLLECTIONS)) return null
  const open = slug === 'settings' ? partFrom(part) : null
  if (slug === 'settings') return open === null ? 'All of them' : SETTING_PARTS[open].label
  return SITE_SETTING_COLLECTIONS[slug as keyof typeof SITE_SETTING_COLLECTIONS]
}
