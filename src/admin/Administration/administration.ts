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

export type AdminGroup = {
  /** Also its color's name: `--admin-tone-<id>`. */
  id: 'people' | 'sites' | 'languages' | 'meetings' | 'records'
  label: string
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
    label: 'People',
    settings: [collection('users', 'users', 'Users', 'Who can sign in, and what they can do')],
  },
  {
    id: 'sites',
    label: 'Sites',
    settings: [collection('tenants', 'school', 'Sites', 'The district and each school')],
  },
  {
    id: 'languages',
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
    id: 'meetings',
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
    id: 'records',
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

type Step = { label: unknown; url?: string | undefined }

/**
 * The breadcrumb a screen should have, or null when it is right already or not ours. A setting's starts
 * with Administration, before whatever Payload gives it. Translations and Administration itself are our
 * own screens, which set none, so theirs is said whole. Elsewhere, one left over from a setting goes.
 */
export const settingTrail = <T extends Step>(
  pathname: string,
  now: readonly T[],
): (T | { label: string; url?: string })[] | null => {
  const root = { label: 'Administration', url: ADMINISTRATION_PATH }
  const setting = adminSettingAt(pathname)
  const whole =
    pathname === ADMINISTRATION_PATH
      ? [{ label: root.label }]
      : pathname === TRANSLATIONS
        ? [root, { label: 'Translations' }]
        : null
  if (whole) {
    const same =
      now.length === whole.length &&
      now.every((step, i) => step.label === whole[i]!.label && !step.url === !('url' in whole[i]!))
    return same ? null : whole
  }
  const ours = now[0]?.url === ADMINISTRATION_PATH
  if (setting) return ours ? null : [root, ...now]
  return ours ? [] : null
}
