'use client'

import { toast, useConfig } from '@payloadcms/ui'
import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'

import dialogs from '@/admin/Announcements/PostToolbar.module.css'
import { checkNewPage, explainCreateError, schoolEditPath } from '@/admin/SchoolPlane/school-plane'
import {
  ancestorsOf,
  moveChoices,
  moveRequest,
  pageSettingsHref,
  type PageNode,
  type SiteChoice,
} from '@/admin/SitePages/site-pages'

import panel from './BoardsPanel.module.css'
import nav from './Nav.module.css'
import styles from './PagesPanel.module.css'
import { asId, Dialog, messageOf } from './PanelDialog'

/**
 * A site's pages in the panel (Jason, 2026-12-16), as Finalsite's Pages panel works: COLLAPSED, an arrow
 * on each page with child pages, open down to the page on the screen. A page is a LINK to its form and
 * the panel STAYS beside it (`onStay`), as a board's posts and a folder's files do.
 *
 * The district's pages each have a ⋯ button, which opens a dialog of what can be done to it, as a
 * board's does (`BoardsPanel`): Add a child page · Move · Clone · Page settings · Unpublish · Delete.
 * The front page has only Clone and Page settings: nothing sits under it, and a site needs one. A
 * school manager's ⋯ offers only Add a child page (Jason, 2026-12-16), not on the front page: moving a
 * page, and whether it is on the site, are the district's. The server decides on every route anyway.
 *
 * What is open is this page load's own memory (`toggled`), as the menu is built again on each screen.
 */
type View = 'menu' | 'add' | 'move' | 'unpublish' | 'delete'
/** `page: null` is the top level: "Add a page" over the list. */
type Open = { view: View; page: PageNode | null }

const ADD_ID = 'pages-add'
const TITLE_ID = 'site-flyout-title'
const GENERIC = 'That did not work. Please try again.'
const moreId = (page: PageNode | null): string => (page ? `more-page-${page.id}` : ADD_ID)

let toggledBefore: Readonly<Record<string, boolean>> = {}

export const PagesPanel = ({
  tree,
  site,
  district,
  currentPage,
  onStay,
  onLeave,
  onChanged,
}: {
  tree: readonly PageNode[]
  site: SiteChoice
  district: boolean
  /** The page whose form is on the screen, marked in the list. */
  currentPage: string | null
  onStay: () => void
  onLeave: () => void
  /** Something was added, moved or removed: read the list again. */
  onChanged: () => void
}) => {
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const router = useRouter()
  const [toggled, setToggled] = useState(toggledBefore)
  const [open, setOpen] = useState<Open | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** Where focus goes once the dialog has left the page. */
  const returnTo = useRef<string | null>(null)

  const toPage = ancestorsOf(tree, currentPage)
  const isOpen = (id: string) => toggled[id] ?? toPage.has(id)
  const toggle = (id: string, to: boolean) => setToggled((was) => ({ ...was, [id]: to }))
  useEffect(() => {
    toggledBefore = toggled
  }, [toggled])

  useEffect(() => {
    if (open !== null || returnTo.current === null) return
    ;(document.getElementById(returnTo.current) ?? document.getElementById(TITLE_ID))?.focus()
    returnTo.current = null
  }, [open])

  const show = (view: View, page: PageNode | null) => {
    setError(null)
    setBusy(false)
    setOpen({ view, page })
  }
  const close = (focus?: string) => {
    returnTo.current = focus ?? (open ? moreId(open.page) : null)
    setOpen(null)
    setError(null)
    setBusy(false)
  }

  /** One write as the user; its body, or an error in words. */
  const send = async (
    path: string,
    method: 'PATCH' | 'POST' | 'DELETE',
    data?: object,
    explain: (body: unknown) => string = (body) => messageOf(body, GENERIC),
  ): Promise<unknown> => {
    const res = await fetch(`${api}/${path}`, {
      method,
      credentials: 'include',
      ...(data
        ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
        : {}),
    }).catch(() => null)
    const body: unknown = await res?.json().catch(() => null)
    if (res?.ok) return body
    throw new Error(explain(body))
  }

  const run = async (work: () => Promise<{ said: string; go?: string }>, focus?: string) => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const { said, go } = await work()
      toast.success(said)
      close(focus)
      onChanged()
      if (go) {
        onStay()
        router.push(go)
        // Only when it is the page on the screen: reading that again replaces its whole form, so another
        // page moved or unpublished must not lose what is being written in this one.
      } else if (open?.page?.id === currentPage) router.refresh()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const alert = error ? (
    <p className={panel.error} id="page-dialog-error" role="alert">
      {error}
    </p>
  ) : null

  const actions = (submit: string) => (
    <div className={dialogs.actions}>
      <button className={dialogs.primary} disabled={busy} type="submit">
        {submit}
      </button>
      <button className={dialogs.button} onClick={() => close()} type="button">
        Cancel
      </button>
    </div>
  )

  const clone = (page: PageNode) =>
    run(async () => {
      const made = (await send(`pages/${page.id}/duplicate?depth=0`, 'POST')) as {
        doc?: { id?: unknown }
      } | null
      return {
        said: 'Copied. You are now editing the copy.',
        go: schoolEditPath('pages', String(made?.doc?.id)),
      }
    })

  const menu = (page: PageNode): ReactNode => {
    const item = (label: string, view: View) => (
      <li>
        <button className={dialogs.button} onClick={() => show(view, page)} type="button">
          {label}
        </button>
      </li>
    )
    return (
      <Dialog heading={`Page: ${page.title}`} id="page-menu-dialog" onClose={() => close()}>
        <p className={dialogs.hint}>{[site.name, ...page.labels].join(' · ')}</p>
        <ul className={panel.menu}>
          {page.frontPage ? null : item('Add a child page', 'add')}
          {district ? (
            <>
              {page.frontPage ? null : item('Move', 'move')}
              <li>
                <button
                  className={dialogs.button}
                  disabled={busy}
                  onClick={() => void clone(page)}
                  type="button"
                >
                  Clone
                </button>
              </li>
              <li>
                <Link
                  className={dialogs.button}
                  href={pageSettingsHref(page.id)}
                  onClick={() => {
                    close()
                    onStay()
                  }}
                  prefetch={false}
                >
                  Page settings
                </Link>
              </li>
              {page.live && !page.frontPage ? item('Unpublish', 'unpublish') : null}
              {page.frontPage ? null : item('Delete', 'delete')}
            </>
          ) : null}
        </ul>
        {alert}
        <div className={dialogs.actions}>
          <button className={dialogs.button} onClick={() => close()} type="button">
            Cancel
          </button>
        </div>
      </Dialog>
    )
  }

  /** Why something cannot be done, with nothing to do but close it. */
  const refusal = (id: string, heading: string, why: string) => (
    <Dialog heading={heading} id={id} onClose={() => close()}>
      <p className={dialogs.hint}>{why}</p>
      <div className={dialogs.actions}>
        <button className={dialogs.primary} onClick={() => close()} type="button">
          Close
        </button>
      </div>
    </Dialog>
  )

  const add = (parent: PageNode | null): ReactNode => {
    const submit = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const check = checkNewPage({
        title: new FormData(event.currentTarget).get('title'),
        school: site.id,
        schools: [site.id],
      })
      if (!check.ok) {
        setError(check.errors.title ?? GENERIC)
        document.getElementById('page-add-title')?.focus()
        return
      }
      void run(async () => {
        const made = (await send(
          'pages?draft=true&depth=0',
          'POST',
          {
            title: check.title,
            tenant: asId(site.id),
            ...(parent ? { parent: asId(parent.id) } : {}),
            _status: 'draft',
          },
          explainCreateError,
        )) as { doc?: { id?: unknown } } | null
        if (parent) toggle(parent.id, true)
        return {
          said: district
            ? `“${check.title}” was added. It is not on the site until you publish it.`
            : `“${check.title}” was added. It goes on your site once the district approves it.`,
          go: schoolEditPath('pages', String(made?.doc?.id)),
        }
      })
    }
    return (
      <Dialog
        heading={parent ? `Add a page under “${parent.title}”` : 'Add a page'}
        id="page-add-dialog"
        onClose={() => close()}
      >
        {parent ? null : (
          <p className={dialogs.hint}>
            At the top level of {site.name}. To put it under another page, use that page’s ⋯ button.
          </p>
        )}
        <form noValidate onSubmit={submit}>
          <label className={panel.label} htmlFor="page-add-title">
            What is this page called?
          </label>
          <input
            aria-describedby={error ? 'page-dialog-error' : undefined}
            aria-invalid={error ? true : undefined}
            autoComplete="off"
            className={panel.input}
            id="page-add-title"
            name="title"
          />
          {alert}
          {actions('Create the page')}
        </form>
      </Dialog>
    )
  }

  const move = (page: PageNode): ReactNode => {
    if (page.pending)
      return refusal(
        'page-move-dialog',
        'This page can’t be moved yet',
        `“${page.title}” is in the approval process. Finish that first, then move it.`,
      )
    const submit = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault()
      const to = new FormData(event.currentTarget).get('parent')
      if (typeof to !== 'string') return setError('Choose where the page goes.')
      const { query, data } = moveRequest(page, to)
      void run(async () => {
        await send(`pages/${page.id}?${query}`, 'PATCH', data)
        if (to !== '') toggle(to, true)
        return {
          said: data._status
            ? `“${page.title}” was moved.`
            : page.live
              ? `“${page.title}” was moved here. The site changes when you publish it.`
              : `“${page.title}” was moved.`,
        }
      })
    }
    return (
      <Dialog heading={`Move “${page.title}”`} id="page-move-dialog" onClose={() => close()}>
        <p className={dialogs.hint}>
          {page.children.length > 0 ? 'Its child pages go with it. ' : ''}
          {page.live
            ? page.changed
              ? 'It has changes not published yet, so its address on the site changes when you publish them.'
              : 'Its address on the site changes at once. Links chosen as pages follow it; addresses typed by hand do not.'
            : 'It is not on the site yet.'}
        </p>
        <form noValidate onSubmit={submit}>
          <label className={panel.label} htmlFor="page-move-parent">
            Put it under
          </label>
          <select
            aria-describedby={error ? 'page-dialog-error' : undefined}
            aria-invalid={error ? true : undefined}
            className={panel.input}
            defaultValue="choose"
            id="page-move-parent"
            name="parent"
          >
            <option disabled value="choose">
              Choose a page
            </option>
            {moveChoices(tree, page.id).map((choice) => (
              <option key={choice.id} value={choice.id}>
                {choice.label}
              </option>
            ))}
          </select>
          {alert}
          {actions('Move the page')}
        </form>
      </Dialog>
    )
  }

  const unpublish = (page: PageNode): ReactNode => (
    <Dialog
      heading="Take this page off the site?"
      id="page-unpublish-dialog"
      onClose={() => close()}
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          // As the page toolbar's: a plain save as a draft (`PageToolbar`).
          void run(async () => {
            await send(`pages/${page.id}?depth=0`, 'PATCH', { _status: 'draft' })
            return { said: `“${page.title}” is no longer on the site. It is kept as a draft.` }
          })
        }}
      >
        <p className={dialogs.hint}>
          “{page.title}” leaves the site now and is kept as a draft. Publish it again to bring it
          back.
        </p>
        {alert}
        {actions('Unpublish the page')}
      </form>
    </Dialog>
  )

  const remove = (page: PageNode): ReactNode => {
    const count = page.children.length
    if (count > 0)
      return refusal(
        'page-delete-dialog',
        'This page can’t be deleted',
        `“${page.title}” has ${count} child ${count === 1 ? 'page' : 'pages'}. Move or delete ${count === 1 ? 'it' : 'them'} first, then this page can be deleted.`,
      )
    return (
      <Dialog heading="Delete this page?" id="page-delete-dialog" onClose={() => close()}>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void run(async () => {
              await send(`pages/${page.id}`, 'DELETE')
              // Its form was on the screen: nothing is there now.
              if (page.id === currentPage) {
                onLeave()
                router.push('/admin/collections/pages')
              }
              return { said: `“${page.title}” was deleted.` }
            }, TITLE_ID)
          }}
        >
          <p className={dialogs.hint}>
            “{page.title}” and its history are removed for good. Links to it will stop working.
          </p>
          {alert}
          {actions('Delete the page')}
        </form>
      </Dialog>
    )
  }

  const dialog = (): ReactNode => {
    if (open === null) return null
    if (open.view === 'add') return add(open.page)
    if (open.page === null) return null
    if (open.view === 'move') return move(open.page)
    if (open.view === 'unpublish') return unpublish(open.page)
    return open.view === 'delete' ? remove(open.page) : menu(open.page)
  }

  const list = (nodes: readonly PageNode[], id?: string): ReactNode => (
    <ul className={id ? `${nav.sites} ${nav.nested}` : nav.sites} id={id}>
      {nodes.map((page) => {
        const children = `pages-under-${page.id}`
        const shown = isOpen(page.id)
        // "Live" on every row is noise: only what is not simply live is said.
        const notes = [
          ...(page.frontPage ? ['Front page'] : []),
          ...(page.orphan ? ['Its parent page is missing'] : []),
          ...page.labels.filter((label) => label !== 'Live'),
        ]
        return (
          <li key={page.id}>
            <div className={`${panel.row} ${styles.row}`}>
              {page.children.length > 0 ? (
                <button
                  aria-controls={shown ? children : undefined}
                  aria-expanded={shown}
                  aria-label={`Child pages of ${page.title}`}
                  className={styles.arrow}
                  onClick={() => toggle(page.id, !shown)}
                  type="button"
                >
                  <ChevronRight aria-hidden="true" size={18} />
                </button>
              ) : (
                <span className={styles.noArrow} />
              )}
              <Link
                aria-current={page.id === currentPage ? 'page' : undefined}
                className={`${nav.site} ${styles.page}`}
                href={schoolEditPath('pages', page.id)}
                onClick={onStay}
                prefetch={false}
              >
                <span className={styles.title}>{page.title}</span>
                {notes.length > 0 ? (
                  <span className={`${nav.siteNote} ${styles.note}`}> {notes.join(' · ')}</span>
                ) : null}
              </Link>
              {district || !page.frontPage ? (
                <button
                  aria-haspopup="dialog"
                  aria-label={`Page ${page.title}: actions`}
                  className={panel.more}
                  id={moreId(page)}
                  onClick={() => show('menu', page)}
                  type="button"
                >
                  <span aria-hidden="true">⋯</span>
                </button>
              ) : null}
            </div>
            {page.children.length > 0 && shown ? list(page.children, children) : null}
          </li>
        )
      })}
    </ul>
  )

  return (
    <>
      {district ? (
        <button
          className={`${nav.flyoutAction} ${nav.siteButton}`}
          id={ADD_ID}
          onClick={() => show('add', null)}
          type="button"
        >
          Add a page
        </button>
      ) : (
        <Link
          className={nav.flyoutAction}
          href="/admin/new-page"
          onClick={onLeave}
          prefetch={false}
        >
          Add a page
        </Link>
      )}
      {tree.length === 0 ? (
        <p className={nav.flyoutFor}>This site has no pages yet.</p>
      ) : (
        list(tree)
      )}
      {dialog()}
    </>
  )
}
