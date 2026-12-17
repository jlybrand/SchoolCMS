import { describe, expect, it } from 'vitest'

import {
  ACCEPTED_MIME_TYPES,
  folderLabel,
  folderProblems,
  GENERAL_FOLDER,
  folderMovesUnder,
  kindOf,
  mimeTypesFor,
  svgUploadProblems,
  parseTags,
  planLooseFiles,
  replacementProblems,
  resourceProblems,
} from '@/lib/resources'

/**
 * The Resources library's rules (Jason, 2026-11-13). One library, two kinds of file, each with
 * its own rule: an IMAGE needs alt text unless it is marked decorative (CLAUDE.md rule 7); a
 * DOCUMENT needs its accessibility attestation (`07` §5 — the platform records it, it does not
 * remediate). No video (YouTube only, Jason) and no SVG (it can carry script).
 */

describe('kindOf', () => {
  it('images — an SVG too (Jason, 2026-12-17)', () => {
    for (const t of ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml']) {
      expect(kindOf(t)).toBe('image')
    }
  })

  it('documents', () => {
    for (const t of [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/msword',
    ]) {
      expect(kindOf(t)).toBe('document')
    }
  })

  it('nothing else — no video, no executables', () => {
    for (const t of ['video/mp4', 'text/vtt', 'application/x-msdownload', '', null]) {
      expect(kindOf(t as string)).toBeNull()
    }
  })

  it('the upload allowlist is exactly what kindOf accepts', () => {
    expect(ACCEPTED_MIME_TYPES.every((t) => kindOf(t) !== null)).toBe(true)
    expect(ACCEPTED_MIME_TYPES).toContain('image/svg+xml')
  })
})

describe('SVG: the district’s alone (Jason, 2026-12-11)', () => {
  it('a school manager’s new SVG is refused in words; the district’s is not', () => {
    expect(svgUploadProblems({ mimeType: 'image/svg+xml', mayUploadSvg: false })).toEqual([
      {
        path: 'file',
        message: 'Only the district can upload an SVG. Upload a PNG or JPEG of it instead.',
      },
    ])
    expect(svgUploadProblems({ mimeType: 'image/svg+xml', mayUploadSvg: true })).toEqual([])
    expect(svgUploadProblems({ mimeType: 'image/png', mayUploadSvg: false })).toEqual([])
    expect(svgUploadProblems({ mimeType: undefined, mayUploadSvg: false })).toEqual([])
  })

  it('a school’s file picker does not offer one', () => {
    expect(mimeTypesFor('image', { svg: false })).not.toContain('image/svg+xml')
    expect(mimeTypesFor('image', { svg: true })).toContain('image/svg+xml')
    expect(mimeTypesFor('document', { svg: true })).not.toContain('image/svg+xml')
  })
})

describe('resourceProblems', () => {
  it('an image needs alt text, unless it is decorative', () => {
    expect(resourceProblems({ mimeType: 'image/png', alt: '  ' })).toEqual([
      {
        path: 'alt',
        message: 'Describe the image for people who can’t see it, or mark it decorative.',
      },
    ])
    expect(
      resourceProblems({ mimeType: 'image/png', alt: 'Students at the science fair' }),
    ).toEqual([])
    expect(resourceProblems({ mimeType: 'image/png', isDecorative: true })).toEqual([])
  })

  it('a document needs its accessibility attestation', () => {
    expect(resourceProblems({ mimeType: 'application/pdf' })).toEqual([
      {
        path: 'remediationStatus',
        message: 'Say whether this document has been checked for accessibility.',
      },
    ])
    for (const remediationStatus of ['attested', 'not-attested']) {
      expect(resourceProblems({ mimeType: 'application/pdf', remediationStatus })).toEqual([])
    }
  })

  /** Jason, 2026-11-16: no "Not needed" — a document is checked, or not checked yet. */
  it('"not needed" is not an answer: it is refused like no answer', () => {
    expect(
      resourceProblems({ mimeType: 'application/pdf', remediationStatus: 'not-applicable' }),
    ).toEqual([
      {
        path: 'remediationStatus',
        message: 'Say whether this document has been checked for accessibility.',
      },
    ])
  })

  it('a document needs no alt text; an image no attestation', () => {
    expect(
      resourceProblems({ mimeType: 'application/pdf', remediationStatus: 'attested' }),
    ).toEqual([])
    expect(resourceProblems({ mimeType: 'image/jpeg', alt: 'A bus' })).toEqual([])
  })

  it('a file of any other kind is refused', () => {
    expect(resourceProblems({ mimeType: 'video/mp4' })).toEqual([
      {
        path: 'file',
        message:
          'That kind of file can’t go in the library. Upload an image or a document; put video on YouTube.',
      },
    ])
  })
})

describe('parseTags', () => {
  it('splits on commas, trims, drops empties and repeats (any case)', () => {
    expect(parseTags(' Forms, lunch ,,forms, Lunch, Athletics ')).toEqual([
      'Forms',
      'lunch',
      'Athletics',
    ])
    expect(parseTags('')).toEqual([])
    expect(parseTags(undefined)).toEqual([])
  })
})

describe('folders', () => {
  const tree = new Map<string, string | null>([
    ['1', null],
    ['2', '1'],
    ['3', '2'],
    ['4', null],
  ])
  const parentOf = (id: string) => tree.get(id) ?? null

  it('a folder can’t go inside itself or anything inside it', () => {
    expect(folderMovesUnder('1', '3', parentOf)).toBe(false)
    expect(folderMovesUnder('2', '2', parentOf)).toBe(false)
    expect(folderMovesUnder('3', '4', parentOf)).toBe(true)
    expect(folderMovesUnder('3', null, parentOf)).toBe(true)
  })

  it('a folder is named with its path', () => {
    expect(folderLabel(['Forms'])).toBe('Forms')
    expect(folderLabel(['Forms', 'Enrollment', '2026'])).toBe('Forms › Enrollment › 2026')
  })
})

/** Replace a file (Jason, 2026-11-16): an image for an image, a document for a document. */
describe('replacementProblems', () => {
  it('the same kind is fine — any image for an image, any document for a document', () => {
    expect(replacementProblems('image/png', 'image/jpeg')).toEqual([])
    expect(replacementProblems('application/pdf', 'application/msword')).toEqual([])
  })

  it('a different kind is refused, at the file', () => {
    const refused = [
      { path: 'file', message: 'Replace an image with an image, or a document with a document.' },
    ]
    expect(replacementProblems('image/png', 'application/pdf')).toEqual(refused)
    expect(replacementProblems('application/pdf', 'image/webp')).toEqual(refused)
  })

  it('a type the library doesn’t take is left to the usual refusal', () => {
    expect(replacementProblems('image/png', 'video/mp4')).toEqual([])
  })
})

describe('folderProblems — every file is in a folder (Jason, 2026-12-07)', () => {
  it('refused with no folder, in words', () => {
    for (const folder of [undefined, null, ''])
      expect(folderProblems({ folder })).toEqual([
        { path: 'folder', message: 'Choose a folder for this file.' },
      ])
  })

  it('kept with one, as an id or a populated folder', () => {
    expect(folderProblems({ folder: 4 })).toEqual([])
    expect(folderProblems({ folder: '4' })).toEqual([])
    expect(folderProblems({ folder: { id: 4 } })).toEqual([])
  })
})

describe('planLooseFiles — the files with no folder, filed in "General" (Jason, 2026-12-07)', () => {
  it('per site with loose files: its top-level General (any case) if it has one, else a new one', () => {
    const plan = planLooseFiles(
      [
        { id: 1, tenant: 1, folder: null },
        { id: 2, tenant: 1, folder: null },
        { id: 3, tenant: 3, folder: null },
        { id: 4, tenant: 4, folder: 3 },
        { id: 5, tenant: 4, folder: { id: 3 } },
      ],
      [
        { id: 3, tenant: 4, name: 'SHS', parent: null },
        { id: 8, tenant: 1, name: 'general', parent: null },
        // A "General" INSIDE another folder is not the one.
        { id: 9, tenant: 3, name: 'General', parent: 2 },
      ],
    )
    expect(plan).toEqual([
      { site: '1', folder: '8', files: ['1', '2'] },
      { site: '3', folder: null, files: ['3'] },
    ])
    expect(GENERAL_FOLDER).toBe('General')
  })

  it('nothing to do when every file has a folder', () => {
    expect(planLooseFiles([{ id: 4, tenant: 4, folder: 3 }], [])).toEqual([])
  })
})
