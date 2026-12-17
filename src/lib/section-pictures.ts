import { COLUMN_LAYOUTS, FIRST_COLUMNS, type ColumnLayout } from './column-layouts'

/**
 * A SMALL DRAWING OF EACH SECTION, for "Add Section" (Jason, 2026-12-16) — Payload shows one gray picture for all of
 * them. Drawn in code, so there are no files to keep: shapes on a 400 x 266 sheet (Payload wants 3:2), in
 * the admin's navy and its lighter blue. For the eye only; the name under it is what it is called.
 *
 * A NEW SECTION NEEDS ONE: `tests/unit/lib/section-pictures.test.ts` fails without it.
 */
const NAVY = '#2b3170'
const BLUE = '#99a1e7'
const PALE = '#c9cde9'
const WHITE = '#ffffff'
const SHEET = '#e6e8f2'

const box = (x: number, y: number, w: number, h: number, fill = NAVY, round = 6): string =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${round}" fill="${fill}"/>`
const dot = (x: number, y: number, r: number, fill = NAVY): string =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`
const shape = (points: string, fill = NAVY): string =>
  `<polygon points="${points}" fill="${fill}"/>`
/** A line of words. */
const line = (x: number, y: number, w: number, fill = BLUE): string => box(x, y, w, 10, fill, 5)
const title = (x: number, y: number, w: number, fill = NAVY): string => box(x, y, w, 18, fill, 5)
const each = (count: number, draw: (i: number) => string): string =>
  Array.from({ length: count }, (_, i) => draw(i)).join('')
/** A person: head and shoulders. */
const person = (x: number, y: number, fill = NAVY): string =>
  dot(x, y, 15, fill) + `<path d="M${x - 26} ${y + 48}a26 26 0 0 1 52 0z" fill="${fill}"/>`
const hills = (x: number, y: number, w: number, h: number, fill = WHITE): string =>
  shape(
    `${x},${y + h} ${x + w * 0.35},${y + h * 0.35} ${x + w * 0.55},${y + h * 0.7} ${x + w * 0.7},${y + h * 0.5} ${x + w},${y + h}`,
    fill,
  )

const columnsDrawing = ({ count, narrow }: Pick<ColumnLayout, 'count' | 'narrow'>): string => {
  const parts = Array.from({ length: count }, (_, i) =>
    narrow === undefined || i === (narrow === 'start' ? 0 : count - 1) ? 1 : 2,
  )
  const unit = (336 - 16 * (count - 1)) / parts.reduce<number>((sum, part) => sum + part, 0)
  let x = 32
  return parts
    .map((part) => {
      const column = box(Math.round(x), 40, Math.round(part * unit), 186)
      x += part * unit + 16
      return column
    })
    .join('')
}

const DRAWINGS: Record<string, string> = {
  richText: title(48, 52, 170) + each(5, (i) => line(48, 94 + i * 26, i === 4 ? 180 : 304)),
  accordion: each(
    4,
    (i) =>
      box(40, 36 + i * 50, 320, 40, i === 0 ? NAVY : WHITE) +
      line(60, 51 + i * 50, 150, i === 0 ? WHITE : BLUE) +
      shape(
        `${322},${50 + i * 50} ${342},${50 + i * 50} ${332},${63 + i * 50}`,
        i === 0 ? WHITE : NAVY,
      ),
  ),
  cardGrid: each(
    3,
    (i) =>
      box(32 + i * 116, 50, 104, 166, WHITE) +
      title(46 + i * 116, 74, 70) +
      each(3, (j) => line(46 + i * 116, 110 + j * 24, j === 2 ? 44 : 76)),
  ),
  callToAction:
    title(100, 62, 200) +
    line(80, 98, 240) +
    box(120, 138, 160, 58, NAVY, 8) +
    line(150, 162, 100, WHITE),
  childPageNav:
    title(60, 40, 150) +
    each(
      4,
      (i) =>
        box(60, 80 + i * 40, 280, 30, i === 0 ? NAVY : WHITE) +
        line(76, 90 + i * 40, 130, i === 0 ? WHITE : BLUE),
    ),
  feed: each(
    3,
    (i) =>
      box(32 + i * 116, 40, 104, 80) +
      hills(32 + i * 116, 60, 104, 60, BLUE) +
      title(32 + i * 116, 134, 92) +
      line(32 + i * 116, 164, 104) +
      line(32 + i * 116, 184, 70),
  ),
  calendar:
    box(70, 36, 260, 194, WHITE) +
    box(70, 36, 260, 40) +
    each(4, (row) =>
      each(7, (day) =>
        box(84 + day * 34, 88 + row * 34, 26, 24, row === 1 && day === 3 ? NAVY : PALE, 3),
      ),
    ),
  staffList: each(
    4,
    (i) => dot(64, 60 + i * 48, 17) + title(96, 46 + i * 48, 130) + line(96, 70 + i * 48, 200),
  ),
  schoolLeaders: each(
    3,
    (i) =>
      box(32 + i * 116, 40, 104, 120, PALE) +
      person(84 + i * 116, 86) +
      title(46 + i * 116, 174, 76) +
      line(54 + i * 116, 204, 60),
  ),
  documentList: each(
    4,
    (i) =>
      box(48, 38 + i * 50, 30, 38, NAVY, 3) +
      each(2, (j) => box(54, 50 + i * 50 + j * 10, 18, 4, WHITE, 2)) +
      line(96, 52 + i * 50, [220, 170, 240, 190][i]!),
  ),
  image: box(48, 36, 304, 194) + dot(294, 86, 20, WHITE) + hills(48, 80, 304, 150, BLUE),
  hero:
    box(0, 30, 400, 206, NAVY, 0) +
    hills(0, 90, 400, 146, BLUE) +
    box(32, 130, 200, 82, WHITE) +
    title(48, 146, 150) +
    line(48, 180, 120),
  quickTiles: each(2, (row) =>
    each(
      4,
      (i) =>
        box(32 + i * 87, 44 + row * 94, 75, 84) +
        dot(69 + i * 87, 76 + row * 94, 14, WHITE) +
        line(48 + i * 87, 104 + row * 94, 43, WHITE),
    ),
  ),
  principalMessage:
    box(0, 40, 400, 186, NAVY, 0) +
    box(32, 64, 110, 138, BLUE) +
    person(87, 116, WHITE) +
    title(166, 78, 170, WHITE) +
    each(3, (i) => line(166, 114 + i * 26, i === 2 ? 120 : 200, WHITE)),
  boardCard:
    box(90, 32, 220, 202, WHITE) +
    box(90, 32, 220, 12, NAVY, 3) +
    title(110, 62, 140) +
    each(3, (i) => dot(122, 108 + i * 36, 9) + line(142, 103 + i * 36, 140)),
  schoolCard:
    box(90, 32, 220, 202) +
    shape('200,52 250,84 150,84', WHITE) +
    box(160, 88, 80, 44, WHITE, 0) +
    box(191, 106, 18, 26, NAVY, 0) +
    each(3, (i) => line(120, 154 + i * 24, i === 2 ? 100 : 160, WHITE)),
  numbersBand:
    box(0, 66, 400, 134, NAVY, 0) +
    each(4, (i) => box(36 + i * 86, 98, 66, 36, WHITE, 5) + line(42 + i * 86, 152, 54)),
  meetingDates: each(
    3,
    (i) =>
      box(48, 36 + i * 68, 52, 56, WHITE) +
      box(48, 36 + i * 68, 52, 16, NAVY, 4) +
      title(64, 62 + i * 68, 20) +
      title(120, 42 + i * 68, 190) +
      line(120, 72 + i * 68, 130),
  ),
  meetings:
    title(48, 36, 190) +
    box(48, 70, 304, 112, WHITE) +
    box(62, 84, 90, 26) +
    line(80, 92, 54, WHITE) +
    box(160, 84, 90, 26, PALE) +
    line(178, 92, 54, NAVY) +
    each(2, (i) => line(62, 128 + i * 24, i === 1 ? 160 : 260)) +
    box(48, 194, 304, 36, WHITE) +
    line(62, 207, 150, NAVY),
  stateRequired:
    title(48, 36, 200) +
    box(48, 66, 304, 30, PALE) +
    line(60, 76, 180) +
    each(
      4,
      (i) => dot(60, 120 + i * 30, 6) + line(76, 115 + i * 30, [200, 160, 230, 180][i]!, NAVY),
    ),
  table:
    box(40, 40, 320, 40) +
    each(3, (c) => line(56 + c * 106, 55, 70, WHITE)) +
    each(
      4,
      (r) =>
        box(40, 80 + r * 37, 320, 37, r % 2 === 0 ? WHITE : PALE, 0) +
        each(3, (c) => line(56 + c * 106, 94 + r * 37, c === 0 ? 70 : 50)),
    ),
  embed: box(48, 36, 304, 194) + dot(200, 133, 38, WHITE) + shape('188,112 188,154 224,133'),
  divider:
    each(2, (i) => line(48, 52 + i * 26, i === 1 ? 220 : 304, PALE)) +
    box(48, 130, 304, 6, NAVY, 3) +
    each(2, (i) => line(48, 176 + i * 26, i === 1 ? 220 : 304, PALE)),
  ...Object.fromEntries(COLUMN_LAYOUTS.map((layout) => [layout.slug, columnsDrawing(layout)])),
  // The first Columns, as two — with what is in them, so it is not "Two columns" over again.
  [FIRST_COLUMNS]:
    columnsDrawing({ count: 2 }) +
    each(2, (i) => each(3, (j) => line(52 + i * 176, 64 + j * 26, 100, WHITE))),
}

/** The drawing's address, made of the drawing itself; null for a section with none. */
export const sectionPicture = (slug: string): string | null => {
  const drawing = DRAWINGS[slug]
  return drawing === undefined
    ? null
    : `data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 266"><rect width="400" height="266" fill="${SHEET}"/>${drawing}</svg>`,
      )}`
}
