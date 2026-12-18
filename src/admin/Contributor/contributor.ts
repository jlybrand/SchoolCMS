import type { MenuItem } from '@/admin/Nav/action-menu'
import { SCHOOL_TASKS, type SchoolTask } from '@/admin/SchoolPlane/school-plane'

/**
 * What a CONTRIBUTOR is offered (Jason, 2026-12-18) — PURE. Only what they were given: pages, boards or
 * both. A task that would refuse them is not shown, so one with nothing chosen yet is offered nothing,
 * and the home screen says why.
 */
export type ContributorHas = { pages: boolean; boards: boolean }

const task = (href: string, description?: string): SchoolTask => {
  const found = SCHOOL_TASKS.find((t) => t.href === href)!
  return description === undefined ? found : { ...found, description }
}

const POSTS = '/admin/collections/posts'

export const contributorTasks = ({ pages, boards }: ContributorHas): SchoolTask[] => [
  ...(boards
    ? [
        task('/admin/new-post', 'Share news on one of your boards.'),
        {
          label: 'Update a post',
          description: 'Change a post on one of your boards.',
          href: POSTS,
        },
      ]
    : []),
  ...(pages
    ? [
        task('/admin/update-page', 'Change the words on one of the pages you look after.'),
        task('/admin/new-page', 'Start a new page under one of yours.'),
      ]
    : []),
  ...(pages || boards
    ? [task('/admin/upload-file', 'Add an image or a document to use on the website.')]
    : []),
]

/** Plain links: the panels beside the menu list a whole site, which is not theirs. */
export const contributorMenu = ({ pages, boards }: ContributorHas): MenuItem[] => [
  ...(pages
    ? [
        {
          id: 'nav-menu-pages',
          label: 'Pages',
          href: '/admin/update-page',
          also: ['/admin/new-page', '/admin/collections/pages'],
        },
      ]
    : []),
  ...(boards
    ? [{ id: 'nav-menu-posts', label: 'Posts', href: POSTS, also: ['/admin/new-post'] }]
    : []),
  ...(pages || boards
    ? [{ id: 'nav-menu-upload', label: 'Upload a file', href: '/admin/upload-file' }]
    : []),
]
