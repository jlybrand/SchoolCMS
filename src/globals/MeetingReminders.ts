import { ValidationError } from 'payload'
import type { GlobalBeforeValidateHook, GlobalConfig, NumberField } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import { districtOnly } from '@/access/tenant-scoped'
import type { AuthUser } from '@/access/types'
import {
  checkReminderDays,
  MAX_REMINDER_DAYS,
  REMINDER_DEFAULTS,
  reminderDays,
  type ReminderDay,
} from '@/lib/meeting-reminders'

/**
 * THE DISTRICT'S RULES for SIC meeting reminders (Jason, 2026-12-16: "a setting the district controls"):
 * how many days before or after a meeting each email goes, and which district person hears when
 * something is late. One record for every school, district only. The rules themselves are
 * `src/lib/meeting-reminders.ts`.
 */
const daysMakeSense: GlobalBeforeValidateHook = ({ data, originalDoc }) => {
  const errors = checkReminderDays({
    ...reminderDays(originalDoc),
    ...(data as Record<string, unknown>),
  })
  if (errors.length > 0) throw new ValidationError({ errors, global: 'meeting-reminders' })
  return data
}

const days = (name: ReminderDay, label: string): NumberField => ({
  name,
  type: 'number',
  label,
  required: true,
  min: 1,
  max: MAX_REMINDER_DAYS,
  defaultValue: REMINDER_DEFAULTS[name],
})

export const MeetingReminders: GlobalConfig = {
  slug: 'meeting-reminders',
  label: 'Meeting reminders',
  admin: {
    group: 'Site',
    hidden: ({ user }) => !isDistrictAdmin(user as AuthUser | null),
    description:
      'When a school’s SIC agenda or minutes are missing, its contact is emailed on these days, at 7 in the morning. Reminders stop once the school sends them for approval. Each school chooses its contact on its Meetings screen.',
  },
  access: { read: districtOnly, update: districtOnly },
  hooks: { beforeValidate: [daysMakeSense] },
  fields: [
    days('agendaFirst', 'Agenda: first reminder, days before the meeting'),
    days('agendaSecond', 'Agenda: second reminder, days before the meeting'),
    days('agendaLate', 'Agenda: late, days after the meeting'),
    days('minutesFirst', 'Minutes: reminder, days after the meeting'),
    days('minutesLate', 'Minutes: late, days after the meeting'),
    {
      name: 'districtPerson',
      type: 'relationship',
      relationTo: 'users',
      label: 'District person to copy when something is late',
      filterOptions: { roles: { in: ['district-admin'] } },
      admin: {
        allowCreate: false,
        allowEdit: false,
        description:
          'They are copied on the email to the school. If the school has sent it and it is waiting for approval, only they are emailed. If nobody is chosen, the district admins who get alerts are copied.',
      },
    },
  ],
}
