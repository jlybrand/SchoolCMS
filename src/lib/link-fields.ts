import type { Field } from 'payload'

import { mayBeEmptyOnAutosave } from './defer-section-validation'

/**
 * THE LINK DIALOG'S FIELDS (Jason, 2026-11-19: the link dialog "should be much smaller and should
 * offer linking to any page on the website via permalink, a media file…").
 *
 * Payload's own link fields — reworded, never rebuilt. The link node, the floating editor's Edit
 * and Remove, and each field's validation and condition stay Payload's; what changes is what an
 * author reads:
 *
 *   - two plain choices, "A page or file on this site" FIRST and chosen by default, then "A web
 *     address, email or phone" — not "Internal Link" and "Custom URL";
 *   - the page or file is picked from one native `<select>` of this site's pages and files
 *     (`LinkTargetField`) — Payload's react-select picker fails axe (payload-select-fails-axe);
 *   - "Words for screen readers", the link's own `aria-label`, last (WCAG 2.5.3,
 *     `linkLabelVerdict`).
 *
 * A page link stores the PAGE, and takes its address at render — so a rename or a move never
 * breaks it, as a permalink does not (`src/content/rich-text.ts`). A file link stores the FILE
 * (`fillRichTextLinks`). Making the dialog small is CSS: `admin-link-dialog.css`.
 *
 * A LINK NOT FINISHED YET does not stop an autosave (2026-12-16). It is in the words from the moment the
 * dialog opens, with nothing chosen; refused then, the form stopped saving, and the link and all that
 * was typed after it were lost. Publish, Send for approval and the dialog's own Save still check it, and
 * a page never renders a link to nothing (`src/content/rich-text.ts`).
 *
 * PURE: Payload's base fields in, ours out; the input is not changed.
 */

export const LINK_TARGET_COMPONENT = '/admin/LinkTarget/LinkTargetField#LinkTargetField'

/**
 * Renders nothing; its only job is to be there. A field with an `afterInput` component is
 * re-rendered on EVERY form-state request (Payload's `requiresRender`). Without it, a failed save
 * — "This field is required." — REPLACES the drawer's form state with the server's, which carries
 * no component for a field it rendered before, and Payload's react-select picker came back in
 * place of ours (found 2026-11-19; a Payload bug for any custom field in a Lexical drawer).
 */
export const LINK_TARGET_KEEP_RENDERED = '/admin/LinkTarget/KeepRendered#KeepRendered'

const SCREEN_READER_WORDS: Field = {
  name: 'ariaLabel',
  type: 'text',
  label: 'Words for screen readers',
  admin: {
    description:
      'Only when the link’s words need more, and include them: “Read more about the bond election” for a link that says “Read more”.',
  },
}

type Named = Field & { name?: string; admin?: Record<string, unknown> }

/** Payload passes its base fields as `FieldAffectingData[]`; each is a `Field`. */
export const dd2LinkFields = (defaultFields: readonly object[]): Field[] => [
  ...defaultFields.map((given): Field => {
    const field = given as Field
    const f = field as Named
    switch (f.name) {
      case 'text':
        return mayBeEmptyOnAutosave({ ...f, label: 'Words of the link' } as Field)
      case 'linkType': {
        const { description: _payloadDescription, ...admin } = (f.admin ?? {}) as Record<
          string,
          unknown
        >
        return {
          ...f,
          label: 'Link to',
          defaultValue: 'internal',
          options: [
            { label: 'A page or file on this site', value: 'internal' },
            { label: 'A web address, email or phone', value: 'custom' },
          ],
          admin,
        } as Field
      }
      case 'url':
        return mayBeEmptyOnAutosave({ ...f, label: 'Web address, email or phone' } as Field)
      case 'doc':
        return mayBeEmptyOnAutosave({
          ...f,
          label: 'Page or file',
          admin: {
            ...f.admin,
            components: { Field: LINK_TARGET_COMPONENT, afterInput: [LINK_TARGET_KEEP_RENDERED] },
          },
        } as Field)
      case 'newTab':
        return { ...f, label: 'Open in a new tab' } as Field
      default:
        return field
    }
  }),
  SCREEN_READER_WORDS,
]
