import type { Field } from 'payload'

import { BOX_BACKGROUNDS, BOX_BORDERS, FULL_BACKGROUNDS } from '@/lib/box-look'

/**
 * The box choices (Jason, 2026-12-17), folded away under "Box" so a section reads as its words first. Radios, not
 * selects: Payload's select fails axe. Anyone who may edit the section may choose, a school included.
 */
export const boxFields = ({ inColumn }: { inColumn: boolean }): Field => ({
  type: 'collapsible',
  // "Column box" for a column, so it is not taken for the box of a Text section inside it (Jason, 2026-12-17).
  label: inColumn ? 'Column box' : 'Box',
  admin: {
    initCollapsed: true,
    description: inColumn
      ? 'A background or a border around this column, in the site’s colors.'
      : 'A background or a border around these words, in the site’s colors.',
  },
  fields: [
    {
      name: 'background',
      type: 'radio',
      label: 'Background',
      defaultValue: 'none',
      options: BOX_BACKGROUNDS.filter(({ value }) => !inColumn || !FULL_BACKGROUNDS.has(value)).map(
        ({ value, label }) => ({ value, label }),
      ),
      admin: { layout: 'horizontal' },
    },
    {
      name: 'border',
      type: 'radio',
      label: 'Border',
      defaultValue: 'none',
      options: BOX_BORDERS.map(({ value, label }) => ({ value, label })),
      admin: { layout: 'horizontal' },
    },
  ],
})
