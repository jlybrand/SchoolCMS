import type { CollectionBeforeValidateHook, CollectionConfig } from 'payload'

import { relationshipIdOf } from '@/access/predicates'
import { schoolForm } from '@/collections/school-form'
import { contactFromSettings, hasContactDetails, validateContactField } from '@/lib/contact-info'

/**
 * A NEW RECORD STARTS WITH WHAT SITE SETTINGS HELD (Jason, 2026-12-15), so a manager opening the form
 * for the first time sees their school's details, not an empty form that would erase them once
 * approved. Only when none are given: what someone typed is never added to.
 */
const startFromSettings: CollectionBeforeValidateHook = async ({ data, operation, req }) => {
  const site = relationshipIdOf(data?.tenant as never)
  if (operation !== 'create' || site === null || hasContactDetails(data)) return data
  const { docs } = await req.payload.find({
    collection: 'settings',
    where: { tenant: { equals: site } },
    limit: 1,
    depth: 0,
    // As the platform: a manager cannot read Site settings, and these are their school's public details.
    overrideAccess: true,
    req,
  })
  return { ...data, ...contactFromSettings(docs[0]) }
}

/** Checked on Send and Publish, not as it is typed or autosaved (`defer-section-validation.ts`). */
const whenSent = { deferValidation: true }

/**
 * `contact-info` — a site's phone, fax, email, address and office hours (Jason, 2026-12-15: the third
 * SCHOOL TASK FORM). One record a site, the district's own too, through approval (`schoolForm`). The
 * approved one shows in the footer and on the School card (`getContactInfo`): the ONE PLACE these
 * are kept, moved out of Site settings. Social media and the School card's links stay there.
 */
export const ContactInfo: CollectionConfig = schoolForm({
  slug: 'contact-info',
  labels: { singular: 'Contact information', plural: 'Contact information' },
  group: 'Site',
  name: 'Contact information',
  titleOf: (site) => (site === null ? 'Contact information' : `Contact information — ${site}`),
  beforeValidate: [startFromSettings],
  fields: [
    {
      name: 'phone',
      type: 'text',
      label: 'Phone',
      custom: whenSent,
      admin: { placeholder: '(843) 555-0100' },
      validate: validateContactField('phone'),
    },
    {
      name: 'fax',
      type: 'text',
      label: 'Fax',
      custom: whenSent,
      admin: { placeholder: '(843) 555-0101' },
      validate: validateContactField('fax'),
    },
    {
      name: 'email',
      type: 'text',
      label: 'Email',
      custom: whenSent,
      admin: { placeholder: 'office@example.org' },
      validate: validateContactField('email'),
    },
    { name: 'street', type: 'text', label: 'Street address', maxLength: 120 },
    {
      type: 'row',
      fields: [
        { name: 'city', type: 'text', label: 'City', maxLength: 80 },
        {
          name: 'state',
          type: 'text',
          label: 'State',
          maxLength: 2,
          custom: whenSent,
          admin: { placeholder: 'SC', width: '25%' },
          validate: validateContactField('state'),
        },
        {
          name: 'zip',
          type: 'text',
          label: 'Zip code',
          maxLength: 10,
          custom: whenSent,
          admin: { placeholder: '29483', width: '25%' },
          validate: validateContactField('zip'),
        },
      ],
    },
    {
      name: 'officeHours',
      type: 'textarea',
      label: 'Office hours',
      maxLength: 300,
      admin: {
        placeholder: 'Monday–Friday, 7:30 AM – 4:00 PM',
        description: 'Shown on the School card. The rest is at the bottom of every page.',
      },
    },
  ],
})
