import type { CollectionConfig } from 'payload'

import { schoolForm } from '@/collections/school-form'
import { validateReportCard } from '@/lib/report-card'

/**
 * `report-cards` — a school's State Report Card (Jason, 2026-12-15: the second SCHOOL TASK FORM): the
 * address of its page on the state's site. One per school, through approval (`schoolForm`). The
 * approved address shows on the School card and in the school's footer (`getReportCard`).
 */
export const ReportCards: CollectionConfig = schoolForm({
  slug: 'report-cards',
  labels: { singular: 'State report card', plural: 'State report cards' },
  group: 'Site',
  name: 'State report card',
  titleOf: (school) => (school === null ? 'State report card' : `State report card — ${school}`),
  fields: [
    {
      name: 'url',
      type: 'text',
      label: 'Report card address',
      validate: (value: unknown, { data }: { data?: object }) => validateReportCard(value, data),
      admin: {
        placeholder: 'https://screportcards.com/…',
        description:
          'Find your school at screportcards.com, then copy the address of its page and paste it here. It shows on your school’s site once the district approves it.',
      },
    },
  ],
})
