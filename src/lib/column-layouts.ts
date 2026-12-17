/**
 * THE COLUMN SECTIONS (Jason, 2026-12-16): one section per layout — two, three or four columns, or two with one
 * narrow — each with its columns already there to fill. PURE, and the one list: the schema, the public
 * mapper, the school rules, the approval view and the file-use search all read it.
 *
 * TO ADD A LAYOUT: one entry here (a new `slug` is a new set of tables, so never rename one).
 *
 * `columns` is the section they replaced, where the district added two or three columns itself. Those on a
 * page still show and still edit; it is offered only where one already is (`offeredSections`).
 */
export type ColumnLayout = {
  slug: string
  /** Its type in `payload-types.ts`. */
  interfaceName: string
  label: string
  count: number
  /** Which column is the narrow one: the first, or the last. Neither: all one width. */
  narrow?: 'start' | 'end'
  /** Wider than the text above and below it, or its columns would be too thin to read. */
  wide: boolean
}

export const COLUMN_LAYOUTS: readonly ColumnLayout[] = [
  {
    slug: 'twoColumns',
    interfaceName: 'TwoColumnsBlock',
    label: 'Two columns',
    count: 2,
    wide: false,
  },
  {
    slug: 'threeColumns',
    interfaceName: 'ThreeColumnsBlock',
    label: 'Three columns',
    count: 3,
    wide: true,
  },
  {
    slug: 'fourColumns',
    interfaceName: 'FourColumnsBlock',
    label: 'Four columns',
    count: 4,
    wide: true,
  },
  {
    slug: 'narrowLeftColumns',
    interfaceName: 'NarrowLeftColumnsBlock',
    label: 'Narrow left, wide right',
    count: 2,
    narrow: 'start',
    wide: true,
  },
  {
    slug: 'narrowRightColumns',
    interfaceName: 'NarrowRightColumnsBlock',
    label: 'Wide left, narrow right',
    count: 2,
    narrow: 'end',
    wide: true,
  },
]

export const FIRST_COLUMNS = 'columns'

const SLUGS: ReadonlySet<unknown> = new Set([
  FIRST_COLUMNS,
  ...COLUMN_LAYOUTS.map(({ slug }) => slug),
])

/** A section that holds other sections, in columns. */
export const isColumns = (blockType: unknown): boolean => SLUGS.has(blockType)

/**
 * What the district's "Add Section" offers: everything but the first Columns — unless this page has one,
 * since Payload refuses to save a section its picker does not allow.
 */
export const offeredSections = (library: readonly string[], current: unknown): string[] => {
  const has =
    Array.isArray(current) &&
    current.some((row) => (row as { blockType?: unknown } | null)?.blockType === FIRST_COLUMNS)
  return library.filter((slug) => slug !== FIRST_COLUMNS || has)
}
