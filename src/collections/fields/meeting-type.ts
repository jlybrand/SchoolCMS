import type { Field, RadioFieldValidation } from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { DISTRICT_TYPE, SCHOOL_MEETING_TYPES, typeProblem } from '@/lib/meetings'

const WRONG: Record<'school' | 'district', string> = {
  school: 'Choose SIC or PTA for a school’s page.',
  district: 'Choose one of the district’s own types for the district’s page.',
}

/**
 * Which meetings a section shows (Jason, 2026-12-15): SIC or PTA on a school's page, one of the
 * district's own on the district's. Checked against the page's site, so a section that could never
 * show anything is explained rather than blank.
 */
export const meetingTypeFields: Field[] = [
  {
    name: 'meetingType',
    // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
    type: 'radio',
    required: true,
    label: 'Type of meeting',
    options: [
      ...SCHOOL_MEETING_TYPES.map(({ value, label }) => ({ value, label })),
      { value: DISTRICT_TYPE, label: 'One of the district’s own' },
    ],
    validate: (async (value, { data, siblingData, req }) => {
      const tenant = relationshipIdOf((data as { tenant?: unknown } | undefined)?.tenant as never)
      const site =
        tenant === null
          ? null
          : await req.payload.findByID({
              collection: 'tenants',
              id: tenant,
              depth: 0,
              overrideAccess: true,
              disableErrors: true,
              req,
            })
      const kind = site?.type === 'district' ? 'district' : 'school'
      const own = (siblingData as { districtType?: unknown } | undefined)?.districtType
      return typeProblem(kind, value, own) === null ? true : WRONG[kind]
    }) satisfies RadioFieldValidation,
  },
  {
    name: 'districtType',
    type: 'relationship',
    relationTo: 'meeting-types',
    label: 'Which of the district’s own',
    admin: {
      condition: (_data, sibling) =>
        (sibling as { meetingType?: unknown } | undefined)?.meetingType === DISTRICT_TYPE,
    },
  },
]
