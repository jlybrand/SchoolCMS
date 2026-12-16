import type { SettingCard } from '@/admin/Administration/SettingCards'

/**
 * STAFF (Jason, 2026-12-16): the three lists of people, as cards on one screen (`StaffView`), in place of the
 * "Staff directory" group. Each opens its own list. PURE.
 */
export const STAFF_PATH = '/admin/staff'

export const STAFF_LISTS: readonly (SettingCard & { slug: string })[] = [
  {
    id: 'people',
    slug: 'people',
    label: 'Staff members',
    note: 'Everyone from CSI: names, titles and emails',
    icon: 'users',
    href: '/admin/collections/people',
  },
  {
    id: 'staff-groups',
    slug: 'staff-groups',
    label: 'Staff groups',
    note: 'Nurses, counselors, teachers: who a staff list shows',
    icon: 'network',
    href: '/admin/collections/staff-groups',
  },
  {
    id: 'school-leaders',
    slug: 'school-leaders',
    label: 'School leaders',
    note: 'Each site’s principal and administrators, with photos',
    icon: 'contact',
    href: '/admin/collections/school-leaders',
  },
]
