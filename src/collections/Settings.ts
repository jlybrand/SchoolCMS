import type { CollectionConfig } from 'payload'

import { districtOnly } from '@/access/tenant-scoped'
import { linkFields } from '@/collections/fields/link'
import { libraryImageField } from '@/collections/fields/library-image'
import { normalizeSiteColors, siteColorFields } from '@/collections/fields/site-colors'
import { revalidateOwnSite } from '@/collections/hooks/revalidate-on-publish'
import { SOCIAL_PLATFORMS } from '@/content/site-settings'
import { FIGURE_ICON_OPTIONS } from '@/lib/figure-icons'
import { SCHOOL_FORMS } from '@/lib/school-forms'
import { toEmailHref, toPhoneHref, toSocialHref, toStateCode, toZipCode } from '@/lib/contact'
import { LOCALE_NAMES, localeFieldName } from '@/lib/locales'

/**
 * `settings` — a tenant's site title, contact block, social links, default description and
 * enabled languages (`03` §5).
 *
 * One row per tenant and district-only for every operation, for the reasons
 * `src/collections/Navigation.ts` gives: registered `isGlobal` with the multi-tenant plugin,
 * which makes `tenant` unique, and `03` §6.1 puts settings out of a school-manager's reach.
 *
 * NOT HERE YET: a default Open Graph image — an upload, like the logo, which now picks from the
 * site's library (`logo`); an image URL would bypass alt-required-at-upload (CLAUDE.md rule 7).
 *
 * Per CLAUDE.md's TDD exception table the declarations are not test-first. The behaviour is
 * the validators in `src/lib/contact.ts` and the mapper in `src/content/site-settings.ts`,
 * and both are.
 */

const optional =
  (toHref: (value: unknown) => string | null, message: string) =>
  (value: unknown): string | true => {
    if (value === null || value === undefined || value === '') return true
    return toHref(value) === null ? message : true
  }

export const Settings: CollectionConfig = {
  slug: 'settings',
  labels: { singular: 'Site settings', plural: 'Site settings' },
  admin: { group: 'Site' },

  access: {
    read: districtOnly,
    create: districtOnly,
    update: districtOnly,
    delete: districtOnly,
  },

  hooks: {
    beforeValidate: [normalizeSiteColors],
    // A site's settings are what its pages show: a change appears in seconds (Jason, 2026-12-10).
    afterChange: [revalidateOwnSite],
  },

  fields: [
    {
      name: 'siteTitle',
      type: 'text',
      label: 'Site name',
      maxLength: 80,
      admin: {
        description:
          'Shown in the header, the footer and the browser tab. Leave empty to use the name the site was set up with.',
      },
    },
    /**
     * The site's logo, from its own library (Jason, 2026-11-18). The DISTRICT site's logo also
     * heads the admin's start screens (`src/admin/Brand/`). An upload, so its alt text is the
     * library's and rule 7 holds at upload — the reason this waited for the file library.
     */
    /**
     * Logos and thumbnails (Jason, 2026-11-18) — images from the site's own library, so each one's
     * alt text is the library's (rule 7). `logo` keeps the name it was added under; it is the
     * PRIMARY logo. The secondary logo and thumbnail are stored for uses not built yet.
     */
    libraryImageField({
      name: 'logo',
      label: 'Primary logo',
      required: false,
      description:
        'Shown at the top of every page. The district site’s also appears at the top of the admin’s start screens. From this site’s library.',
    }),
    libraryImageField({
      name: 'secondaryLogo',
      label: 'Secondary logo',
      required: false,
      description:
        'Another version of the logo, for places the primary one doesn’t suit. From this site’s library.',
    }),
    libraryImageField({
      name: 'primaryThumbnail',
      label: 'Primary thumbnail',
      required: false,
      description:
        'The picture shown beside a link to this site when it’s shared — in a text, an email or on social media. From this site’s library.',
    }),
    libraryImageField({
      name: 'secondaryThumbnail',
      label: 'Secondary thumbnail',
      required: false,
      description:
        'Another picture for the site, for places the primary one doesn’t suit. From this site’s library.',
    }),
    /**
     * The site's two colors (Jason, 2026-12-10: moved here from their own Colors screen, so a
     * site's settings are in one place; the old screen's `theme` collection retired 2026-12-14).
     * Top-level fields, read by `toTheme`.
     */
    {
      type: 'collapsible',
      label: 'Colors',
      admin: { initCollapsed: false },
      fields: siteColorFields,
    },
    /**
     * What the header says beyond the site's name (Jason, 2026-12-10): an optional smaller line
     * under it, which may link to the district's site. Empty: the name stands on one line.
     */
    {
      name: 'header',
      type: 'group',
      label: 'Header',
      fields: [
        {
          name: 'secondLine',
          type: 'text',
          label: 'Second line',
          maxLength: 80,
          admin: {
            description:
              'A smaller line under the site’s name — the district’s full name, or “A DDTwo School”. Leave empty for the name alone.',
          },
        },
        {
          name: 'secondLineToDistrict',
          type: 'checkbox',
          label: 'The second line links to the district’s site',
          defaultValue: false,
        },
      ],
    },
    /**
     * NO LONGER HERE (Jason, 2026-12-15): contact information is a form of its own, one record a site
     * (`src/collections/ContactInfo.ts`), so schools keep theirs up to date. HIDDEN, not removed —
     * expand/contract (CLAUDE.md): a site with no record yet still shows these (`getSettings`), and
     * `pnpm contact:move` copies them over. Drop the columns, and the School card's hours below, once
     * every environment has moved.
     */
    {
      name: 'contact',
      type: 'group',
      label: 'Contact details',
      admin: { hidden: true },
      fields: [
        // The address in parts (Jason, 2026-11-18), as an envelope has it.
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
              admin: { placeholder: 'SC', width: '25%' },
              validate: optional(toStateCode, 'Use the two-letter state code, like SC.'),
            },
            {
              name: 'zip',
              type: 'text',
              label: 'Zip code',
              maxLength: 10,
              admin: { placeholder: '29483', width: '25%' },
              validate: optional(
                toZipCode,
                'Use five digits, like 29483, or ZIP+4, like 29483-1234.',
              ),
            },
          ],
        },
        /**
         * The one-box address the fields above replace. HIDDEN, not removed: expand/contract
         * (CLAUDE.md) — a row saved before the split still shows it (`toSiteSettings`) until any
         * part is filled. Drop the column once real migrations exist (`docs/phases/06` §16).
         */
        { name: 'address', type: 'textarea', label: 'Address', admin: { hidden: true } },
        {
          name: 'phone',
          type: 'text',
          label: 'Phone',
          admin: { placeholder: '(843) 555-0100' },
          validate: optional(
            toPhoneHref,
            'Use a phone number people can dial, like (843) 555-0100, without an extension.',
          ),
        },
        {
          name: 'fax',
          type: 'text',
          label: 'Fax',
          admin: { placeholder: '(843) 555-0101' },
          validate: optional(toPhoneHref, 'Use a fax number like (843) 555-0101.'),
        },
        {
          name: 'email',
          type: 'text',
          label: 'Email',
          admin: { placeholder: 'office@example.org' },
          validate: optional(toEmailHref, 'Use one email address, like office@example.org.'),
        },
      ],
    },
    /**
     * The School card (Jason, 2026-12-15) — what every School card on the site's pages shows
     * (`toSchoolCard`). The address and phone are not on it: the footer has them.
     */
    {
      name: 'schoolCard',
      type: 'group',
      label: 'School card',
      admin: {
        description:
          'The links on the School card, wherever a page has one. The office hours are in Contact information. Leave any of these empty and the card goes without it.',
      },
      fields: [
        {
          name: 'officeHours',
          type: 'textarea',
          label: 'Office hours',
          maxLength: 300,
          // Moved to contact information — see `contact` above.
          admin: { hidden: true },
        },
        ...(
          [
            ['contactUs', 'Contact us'],
            ['reportAbsence', 'Report an absence'],
            ['enroll', 'Enroll'],
          ] as const
        ).map(([name, label]) => ({
          name,
          type: 'group' as const,
          label,
          fields: linkFields({
            owner: 'settings',
            optional: true,
            hrefDescription: 'A path on this site, like /contact, or a full web address.',
          }),
        })),
      ],
    },
    /** "By the numbers" (Jason, 2026-12-15) — what every Numbers band on the site shows. */
    {
      name: 'figures',
      type: 'array',
      label: 'Numbers',
      labels: { singular: 'Number', plural: 'Numbers' },
      maxRows: 8,
      admin: {
        description:
          'Shown wherever a page has the Numbers band section, in this order. Change one here and it changes everywhere.',
      },
      fields: [
        {
          name: 'value',
          type: 'text',
          required: true,
          label: 'Number',
          maxLength: 20,
          admin: { placeholder: '1,250', description: 'As it should read: 1,250 or $2 million.' },
        },
        {
          name: 'label',
          type: 'text',
          required: true,
          label: 'What it counts',
          maxLength: 80,
          admin: { placeholder: 'students' },
        },
        {
          name: 'icon',
          // A radio, not a select: Payload's select input fails axe (`docs/phases/04` §17).
          type: 'radio',
          label: 'Icon',
          defaultValue: 'none',
          options: FIGURE_ICON_OPTIONS,
          // Each choice with its picture, by topic (Jason, 2026-12-15).
          admin: { components: { Field: '/admin/FigureIcon/FigureIconField#FigureIconField' } },
        },
      ],
    },
    {
      name: 'socialLinks',
      type: 'array',
      label: 'Social media',
      labels: { singular: 'Account', plural: 'Accounts' },
      maxRows: 6,
      admin: { description: 'Shown at the bottom of every page.' },
      fields: [
        {
          name: 'platform',
          // A radio group, not a select: Payload's select is react-select, which fails axe.
          type: 'radio',
          required: true,
          label: 'Where',
          options: Object.entries(SOCIAL_PLATFORMS).map(([value, label]) => ({ value, label })),
        },
        {
          name: 'url',
          type: 'text',
          required: true,
          label: 'Address',
          admin: { placeholder: 'https://www.facebook.com/…' },
          validate: (value: unknown) =>
            toSocialHref(value) === null
              ? "Use the account's full web address, starting https://"
              : true,
        },
      ],
    },
    {
      name: 'defaultDescription',
      type: 'textarea',
      label: 'Site description',
      // As the page-level description (src/collections/Pages.ts).
      maxLength: 200,
      admin: {
        description:
          'One or two sentences about the school, for search results and link previews. Used only for a page that has no description and no text of its own.',
      },
    },
    {
      /**
       * THE SCHOOL FORMS this site's managers use (Jason, 2026-12-10/11): one box per form, plus
       * "Select all". A manager sees a form's task only when it is ticked, so a site moves to the
       * forms one at a time and keeps today's workflow until then (`src/lib/school-forms.ts`).
       */
      name: 'forms',
      type: 'group',
      label: 'Forms for this site',
      admin: {
        description:
          'Which forms this site’s managers use to keep its information up to date. Each change still goes through approval.',
      },
      fields: [
        ...SCHOOL_FORMS.map((form) => ({
          name: form.key,
          type: 'checkbox' as const,
          label: form.label,
          defaultValue: false,
        })),
        {
          name: 'selectAll',
          type: 'ui' as const,
          admin: { components: { Field: '/admin/SiteForms/SelectAllForms#SelectAllForms' } },
        },
      ],
    },
    {
      /**
       * NO LONGER A PER-SITE SETTING (Jason, 2026-11-18: languages "should be handled
       * differently"; every site is English only until then — `toSiteSettings`). HIDDEN, not
       * removed: expand/contract (CLAUDE.md); nothing reads it. Drop its columns once real
       * migrations exist (`docs/phases/06` §16). Which languages DD2 must serve remains a Title VI
       * question for counsel (`08` §10).
       */
      name: 'enabledLocales',
      type: 'group',
      label: 'Languages',
      admin: { hidden: true },
      // Frozen at the five it was built with: nothing reads it, so the languages added on
      // 2026-12-09 get no columns here (they live on the Languages screen).
      fields: (['es', 'zh-Hans', 'ko', 'pt', 'ar'] as const).map((locale) => ({
        name: localeFieldName(locale),
        type: 'checkbox' as const,
        label: LOCALE_NAMES[locale] ?? locale,
        defaultValue: true,
      })),
    },
  ],
}
