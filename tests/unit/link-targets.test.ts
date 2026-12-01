import { describe, expect, it } from 'vitest'

import {
  fileOptions,
  pageOptions,
  parseTargetValue,
  targetValue,
} from '@/admin/LinkTarget/link-targets'

const pad = (depth: number) => '   '.repeat(depth)

describe('the link dialog’s choices', () => {
  it('lists pages in site order, each under its parent, A–Z, with its address', () => {
    expect(
      pageOptions([
        { id: 3, title: 'Staff', slug: 'staff', parent: 2 },
        { id: 2, title: 'About', slug: 'about', parent: null },
        { id: 1, title: 'Home', slug: 'home', parent: null },
        { id: 4, title: 'Board', slug: 'board', parent: { id: 2 } },
      ]),
    ).toEqual([
      { value: 'pages:2', label: 'About (/about)' },
      { value: 'pages:4', label: `${pad(1)}Board (/about/board)` },
      { value: 'pages:3', label: `${pad(1)}Staff (/about/staff)` },
      { value: 'pages:1', label: 'Home (/)' },
    ])
  })

  it('lists a page whose parent is not in the list at the top, never losing it', () => {
    expect(pageOptions([{ id: 5, title: 'Orphan', slug: 'orphan', parent: 99 }])).toEqual([
      { value: 'pages:5', label: 'Orphan (/orphan)' },
    ])
  })

  it('lists files A–Z with what kind each is', () => {
    expect(
      fileOptions([
        { id: 8, title: 'Supply list', mimeType: 'application/pdf' },
        { id: 9, title: 'Playground', mimeType: 'image/png' },
        { id: 7, title: 'Budget', mimeType: 'application/vnd.ms-excel' },
      ]),
    ).toEqual([
      { value: 'resources:7', label: 'Budget (Excel)' },
      { value: 'resources:9', label: 'Playground (Image)' },
      { value: 'resources:8', label: 'Supply list (PDF)' },
    ])
  })

  it('reads its own values back, and nothing else', () => {
    expect(parseTargetValue(targetValue('pages', 12))).toEqual({ relationTo: 'pages', value: 12 })
    expect(parseTargetValue('resources:7')).toEqual({ relationTo: 'resources', value: 7 })
    expect(parseTargetValue('users:1')).toBeNull()
    expect(parseTargetValue('')).toBeNull()
  })
})
