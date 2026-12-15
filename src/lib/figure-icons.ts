import type { FigureIcon } from '@/content/types'

/**
 * The icons a figure may wear, by what it counts, and what each is called (Jason, 2026-12-15: "more
 * or more related icons — students, business partners, volunteers, scholarship offers"). The groups
 * are the picker's only; a figure may wear any of them. Drawn by `SiteIcon`.
 */
export const FIGURE_ICON_GROUPS: readonly {
  label: string
  icons: readonly { value: FigureIcon; label: string }[]
}[] = [
  {
    label: 'Students',
    icons: [
      { value: 'people', label: 'People' },
      { value: 'student', label: 'Student' },
      { value: 'students', label: 'Group of students' },
      { value: 'backpack', label: 'Backpack' },
      { value: 'enroll', label: 'Graduation cap' },
      { value: 'preschool', label: 'Young child' },
    ],
  },
  {
    label: 'Schools and staff',
    icons: [
      { value: 'school', label: 'School building' },
      { value: 'teacher', label: 'Teaching' },
      { value: 'apple', label: 'Apple' },
      { value: 'bus', label: 'Bus' },
      { value: 'meals', label: 'Meals' },
      { value: 'health', label: 'Health' },
    ],
  },
  {
    label: 'Learning',
    icons: [
      { value: 'book', label: 'Book' },
      { value: 'science', label: 'Science' },
      { value: 'laptop', label: 'Laptop' },
      { value: 'languages', label: 'Languages' },
      { value: 'music', label: 'Music' },
      { value: 'arts', label: 'Palette' },
      { value: 'athletics', label: 'Trophy' },
    ],
  },
  {
    label: 'Careers and business partners',
    icons: [
      { value: 'partners', label: 'Handshake' },
      { value: 'business', label: 'Office building' },
      { value: 'store', label: 'Storefront' },
      { value: 'career', label: 'Briefcase' },
      { value: 'trades', label: 'Wrench' },
      { value: 'medical', label: 'Stethoscope' },
      { value: 'network', label: 'Connections' },
    ],
  },
  {
    label: 'Volunteers and community',
    icons: [
      { value: 'volunteers', label: 'Hand and heart' },
      { value: 'helping', label: 'Helping hand' },
      { value: 'caring', label: 'Hands making a heart' },
      { value: 'heart', label: 'Heart' },
      { value: 'community', label: 'Globe' },
    ],
  },
  {
    label: 'Scholarships and achievement',
    icons: [
      { value: 'scholarship', label: 'Hand and coins' },
      { value: 'money', label: 'Dollar sign' },
      { value: 'savings', label: 'Piggy bank' },
      { value: 'diploma', label: 'Diploma' },
      { value: 'college', label: 'College' },
      { value: 'award', label: 'Award ribbon' },
      { value: 'medal', label: 'Medal' },
      { value: 'star', label: 'Star' },
      { value: 'growth', label: 'Rising line' },
    ],
  },
]

/** "No icon", then every icon: the field's options, and how a chosen one is named. */
export const FIGURE_ICON_OPTIONS: { value: FigureIcon | 'none'; label: string }[] = [
  { value: 'none', label: 'No icon' },
  ...FIGURE_ICON_GROUPS.flatMap((group) => group.icons),
]
