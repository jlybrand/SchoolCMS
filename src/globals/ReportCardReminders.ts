import type { GlobalConfig, NumberField } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import { districtOnly } from '@/access/tenant-scoped'
import type { AuthUser } from '@/access/types'
import {
  MAX_REPORT_CARD_DAYS,
  REPORT_CARD_DEFAULTS,
  reportCardDate,
  type ReportCardDays,
} from '@/lib/report-card-reminders'

/**
 * THE STATE REPORT CARD'S DUE DATE (Jason, 2026-12-17): a month and day, the same every year, one for every school,
 * the district's alone. A school that has not sent its report card for this year's date is emailed before it, and
 * its managers and the district person after it (`src/jobs/report-card-reminders.ts`).
 */
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const days = (name: keyof ReportCardDays, label: string): NumberField => ({
  name,
  type: 'number',
  label,
  required: true,
  min: 1,
  max: MAX_REPORT_CARD_DAYS,
  defaultValue: REPORT_CARD_DEFAULTS[name],
})

export const ReportCardReminders: GlobalConfig = {
  slug: 'report-card-reminders',
  label: 'Report card reminders',
  admin: {
    group: 'Site',
    hidden: ({ user }) => !isDistrictAdmin(user as AuthUser | null),
    description:
      'One due date, every year, for every school’s State Report Card. A school that has not sent its report card gets a reminder before it, and is told the day after it is late.',
  },
  access: { read: districtOnly, update: districtOnly },
  fields: [
    {
      // A radio, not a select: Payload's select fails axe (react-select).
      name: 'dueMonth',
      type: 'radio',
      label: 'Due every year in',
      options: MONTHS.map((label, i) => ({ label, value: String(i + 1) })),
      admin: { layout: 'horizontal' },
    },
    {
      name: 'dueDay',
      type: 'number',
      label: 'On day',
      min: 1,
      max: 31,
      validate: (value: unknown, { data }: { data?: { dueMonth?: unknown } }) =>
        value === null ||
        value === undefined ||
        reportCardDate({ dueMonth: data?.dueMonth ?? '1', dueDay: value }) !== null ||
        'That month does not have that many days.',
      admin: {
        description:
          'Every school’s report card is due on this day, every year. A report card sent in the six months before it, or since, counts for that year.',
      },
    },
    days('first', 'First reminder, days before'),
    days('second', 'Second reminder, days before'),
    {
      name: 'districtPerson',
      type: 'relationship',
      relationTo: 'users',
      label: 'District person to copy when a report card is late',
      filterOptions: { roles: { in: ['district-admin'] } },
      admin: {
        allowCreate: false,
        allowEdit: false,
        description:
          'Copied on the late email to the school’s managers. If nobody is chosen, only the school’s managers are emailed.',
      },
    },
  ],
}
