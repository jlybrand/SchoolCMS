import { ALL_MEETINGS_PATH, MEETING_COLLECTIONS } from '@/admin/Meetings/all-meetings'
import { SITE_SETTINGS_PATH, siteSettingAt } from '@/admin/SiteSettings/site-settings'
import { STAFF_LISTS, STAFF_PATH } from '@/admin/Staff/staff'

/**
 * ADMINISTRATION (Jason, 2026-12-16): the district's settings, as one place. The menu's "Administration" opens
 * them all on one screen (`AdministrationView`); one opens in the screen, with a way back to them all
 * (`AllSettings`). A setting's screen is the one it always was, at the same address: this only says
 * what each is called here, how they are grouped, and which one is on the screen.
 *
 * PURE. A setting for one site (its colors, its menus) is Site settings', not here.
 */
export const ADMINISTRATION_PATH = '/admin/administration'

const TRANSLATIONS = '/admin/translations'

/** The icon beside a setting (Lucide's names), drawn by `SettingIcon`. */
export type SettingIconName =
  | 'users'
  | 'school'
  | 'languages'
  | 'spell-check'
  | 'quote'
  | 'bell-ring'
  | 'calendar-cog'
  | 'history'
  // Site settings' (`src/admin/SiteSettings/site-settings.ts`).
  | 'image'
  | 'palette'
  | 'panel-top'
  | 'phone'
  | 'id-card'
  | 'chart-column'
  | 'share-2'
  | 'award'
  | 'menu'
  | 'clipboard-list'
  | 'calendar-clock'
  // Staff's (`src/admin/Staff/staff.ts`), and post tags.
  | 'network'
  | 'contact'
  | 'tags'

export type AdminSetting = {
  id: string
  icon: SettingIconName
  label: string
  /** What it is for, in a few words. */
  note: string
  href: string
  /** Its collection or global, so the side menu's other lists leave it out. */
  slug: string
  /** Where it also is, when its screen is not at its collection's address. */
  also?: string
}

/** A group's color: `--admin-tone-<tone>`. */
export type SettingTone = 'blue' | 'green' | 'purple' | 'brown' | 'gray' | 'red' | 'teal'

export type AdminGroup = {
  id: string
  label: string
  tone: SettingTone
  settings: readonly AdminSetting[]
}

const collection = (
  slug: string,
  icon: SettingIconName,
  label: string,
  note: string,
): AdminSetting => ({
  id: slug,
  icon,
  label,
  note,
  slug,
  href: `/admin/collections/${slug}`,
})
const single = (
  slug: string,
  icon: SettingIconName,
  label: string,
  note: string,
): AdminSetting => ({
  id: slug,
  icon,
  label,
  note,
  slug,
  href: `/admin/globals/${slug}`,
})

export const ADMINISTRATION: readonly AdminGroup[] = [
  {
    id: 'people',
    tone: 'blue',
    label: 'People',
    settings: [collection('users', 'users', 'Users', 'Who can sign in, and what they can do')],
  },
  {
    id: 'sites',
    tone: 'green',
    label: 'Sites',
    settings: [collection('tenants', 'school', 'Sites', 'The district and each school')],
  },
  {
    id: 'languages',
    tone: 'purple',
    label: 'Languages',
    settings: [
      single('languages', 'languages', 'Languages', 'Which ones every site offers'),
      {
        ...collection(
          'translation-overrides',
          'spell-check',
          'Translations',
          'Correct a translation',
        ),
        // Its list goes to the Translations screen (`admin-redirects.ts`), so straight there.
        href: TRANSLATIONS,
        also: '/admin/collections/translation-overrides',
      },
      collection(
        'glossary-terms',
        'quote',
        'Words to keep in English',
        'Program names, mascots, acronyms',
      ),
    ],
  },
  {
    id: 'posts',
    tone: 'red',
    label: 'Posts',
    settings: [collection('post-tags', 'tags', 'Post tags', 'One list, for narrowing a news feed')],
  },
  {
    id: 'meetings',
    tone: 'brown',
    label: 'Meetings',
    settings: [
      single(
        'meeting-reminders',
        'bell-ring',
        'Meeting reminders',
        'When emails go about SIC agendas and minutes',
      ),
      collection(
        'meeting-types',
        'calendar-cog',
        'Meeting types',
        'For the district’s own meetings',
      ),
    ],
  },
  {
    id: 'state',
    tone: 'teal',
    label: 'State requirements',
    settings: [
      single(
        'state-required',
        'clipboard-list',
        'State-required information',
        'What the state requires the district to publish',
      ),
      single(
        'report-card-reminders',
        'calendar-clock',
        'Report card reminders',
        'The due date for every school’s State Report Card',
      ),
    ],
  },
  {
    id: 'records',
    tone: 'gray',
    label: 'Records',
    settings: [collection('audit-events', 'history', 'Activity log', 'Who did what, and when')],
  },
]

export const ADMIN_SETTINGS: readonly AdminSetting[] = ADMINISTRATION.flatMap((g) => g.settings)

const under = (pathname: string, base: string): boolean =>
  pathname === base || pathname.startsWith(`${base}/`)

/** The setting on the screen — its list, or one record of it; null anywhere else. */
export const adminSettingAt = (pathname: string): AdminSetting | null =>
  ADMIN_SETTINGS.find(
    ({ href, also }) => under(pathname, href) || (also !== undefined && under(pathname, also)),
  ) ?? null

/** A screen that other screens are opened from, and the way back to it. */
export type Hub = {
  path: string
  /** First in the breadcrumb. */
  label: string
  /** The link in the top bar. */
  back: string
  at: (pathname: string, part?: unknown) => boolean
}

const onAny = (slugs: readonly string[]) => (pathname: string) =>
  slugs.some((slug) => under(pathname, `/admin/collections/${slug}`))

export const HUBS: readonly Hub[] = [
  {
    path: ADMINISTRATION_PATH,
    label: 'Administration',
    back: 'All settings',
    at: (pathname) => adminSettingAt(pathname) !== null,
  },
  {
    path: SITE_SETTINGS_PATH,
    label: 'Site settings',
    back: 'All site settings',
    at: (pathname, part) => siteSettingAt(pathname, part) !== null,
  },
  {
    path: STAFF_PATH,
    label: 'Staff',
    back: 'All staff lists',
    at: onAny(STAFF_LISTS.map(({ slug }) => slug)),
  },
  {
    path: ALL_MEETINGS_PATH,
    label: 'Meetings',
    back: 'All meetings',
    at: (pathname) => pathname === '/admin/meetings' || onAny(MEETING_COLLECTIONS)(pathname),
  },
]

/** The screen this one was opened from, whatever way it was reached; null for any other. */
export const hubAt = (pathname: string, part?: unknown): Hub | null =>
  HUBS.find((hub) => hub.at(pathname, part)) ?? null

type Step = { label: unknown; url?: string | undefined }

/**
 * The breadcrumb a screen should have, or null when it is right already or not ours. A setting's starts
 * with Administration, before whatever Payload gives it. Said whole: our own screens, which set none,
 * and a site's settings, whose records Payload would name by number. Elsewhere, one left over goes.
 */
export const settingTrail = <T extends Step>(
  pathname: string,
  now: readonly T[],
  part?: unknown,
): (T | { label: string; url?: string })[] | null => {
  const siteSetting = siteSettingAt(pathname, part)
  const here = HUBS.find(({ path }) => path === pathname)
  const whole: { label: string; url?: string }[] | null = here
    ? [{ label: here.label }]
    : pathname === TRANSLATIONS
      ? [{ label: 'Administration', url: ADMINISTRATION_PATH }, { label: 'Translations' }]
      : siteSetting !== null
        ? [{ label: 'Site settings', url: SITE_SETTINGS_PATH }, { label: siteSetting }]
        : null
  if (whole) {
    const same =
      now.length === whole.length &&
      now.every((step, i) => step.label === whole[i]!.label && !step.url === !whole[i]!.url)
    return same ? null : whole
  }
  const first = now[0]?.url
  const hub = hubAt(pathname, part)
  if (hub) return first === hub.path ? null : [{ label: hub.label, url: hub.path }, ...now]
  return HUBS.some(({ path }) => path === first) ? [] : null
}
