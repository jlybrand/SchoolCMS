import type { GlobalAfterChangeHook, GlobalBeforeChangeHook, GlobalConfig } from 'payload'

import { isDistrictAdmin } from '@/access/predicates'
import { districtOnly } from '@/access/tenant-scoped'
import type { AuthUser } from '@/access/types'
import { revalidateAllSites } from '@/collections/hooks/revalidate-on-publish'
import { sortItems, STATE_REQUIRED_ITEMS } from '@/content/state-required-list'
import { validateHref } from '@/lib/href'

/**
 * STATE-REQUIRED INFORMATION (Jason, 2026-11-18; built 2026-12-17): the district's form, district admins only, no
 * approval. Each item links to a page on the district's site, a file in its library, or an outside address — the
 * items are of different kinds (2026-12-15). It starts with the sixteen the state asks for; the district renames,
 * reorders and adds. Shown by the "State-required information" section, and linked from every site's footer
 * (`page`). The site's reading of it is `src/content/state-required-list.ts`.
 */
/** Kept A to Z, in the form as on the site (Jason, 2026-12-17). */
const alphabetical: GlobalBeforeChangeHook = ({ data }) =>
  Array.isArray(data.items) ? { ...data, items: sortItems(data.items) } : data

const refreshSites: GlobalAfterChangeHook = async ({ doc, req }) => {
  // Every site's footer links to it.
  await revalidateAllSites(req as never, 'state-required')
  return doc
}

/** The district's own pages and files only. A district-wide form has no site of its own to limit them. */
const theDistricts = { 'tenant.type': { equals: 'district' } }

export const StateRequired: GlobalConfig = {
  slug: 'state-required',
  label: 'State-required information',
  admin: {
    group: 'Site',
    hidden: ({ user }) => !isDistrictAdmin(user as AuthUser | null),
    description:
      'What the state requires the district to publish. An item with nothing to link to is not shown.',
  },
  access: { read: districtOnly, update: districtOnly },
  hooks: { beforeChange: [alphabetical], afterChange: [refreshSites] },
  fields: [
    {
      name: 'page',
      type: 'relationship',
      relationTo: 'pages',
      label: 'The page that shows it',
      filterOptions: () => theDistricts,
      admin: {
        description:
          'A district page with the "State-required information" section on it. Every site’s footer links to it.',
      },
    },
    {
      name: 'orientationPercent',
      type: 'number',
      label: 'School board orientation completed (percent)',
      min: 0,
      max: 100,
      admin: {
        description: 'The share of board members who have completed orientation, from 0 to 100.',
      },
    },
    {
      name: 'items',
      type: 'array',
      label: 'Items',
      labels: { singular: 'Item', plural: 'Items' },
      defaultValue: STATE_REQUIRED_ITEMS.map((label) => ({ label, linkType: 'page' })),
      admin: {
        description:
          'Listed A to Z, here and on the site, each time the form is saved. Rename or add as the state’s list changes.',
        components: { RowLabel: '/admin/StateRequired/ItemRowLabel#ItemRowLabel' },
      },
      fields: [
        { name: 'label', type: 'text', label: 'Name', required: true },
        {
          name: 'linkType',
          type: 'radio',
          label: 'Links to',
          defaultValue: 'page',
          options: [
            { label: 'A page on the district’s site', value: 'page' },
            { label: 'A file in the district’s library', value: 'file' },
            { label: 'An outside web address', value: 'address' },
          ],
          admin: { layout: 'horizontal' },
        },
        {
          name: 'page',
          type: 'relationship',
          relationTo: 'pages',
          label: 'Page',
          filterOptions: () => theDistricts,
          admin: { condition: (_, sibling) => sibling?.linkType === 'page' },
        },
        {
          name: 'file',
          type: 'relationship',
          relationTo: 'resources',
          label: 'File',
          filterOptions: () => theDistricts,
          admin: { condition: (_, sibling) => sibling?.linkType === 'file' },
        },
        {
          name: 'href',
          type: 'text',
          label: 'Web address',
          validate: (value: unknown) => validateHref(value, { required: false }),
          admin: {
            condition: (_, sibling) => sibling?.linkType === 'address',
            description: 'A full web address starting https://.',
          },
        },
      ],
    },
  ],
}
