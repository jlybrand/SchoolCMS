'use client'

import { useConfig, useField, useFormFields } from '@payloadcms/ui'
import type { RelationshipFieldClientComponent } from 'payload'
import { useEffect, useState, type ReactNode } from 'react'

import { relationshipIdOf } from '@/access/predicates'
import { pageTree, type PageNode, type PageRow } from '@/admin/SitePages/site-pages'

import { boardRows, coveredBy, keepOnly, toggleBoard, togglePage, type Choice } from './picks'
import styles from './PicksField.module.css'

/**
 * A contributor's pages and boards on their user form (Jason, 2026-12-18): checkboxes, from the site
 * chosen above them. They store what Payload's own field stores — the relationship's ids — and its
 * multi-select fails axe, as `GrantScopesField` and `CalendarsField` found.
 *
 * Choosing another site drops what is not on it; a list that could not be read drops nothing.
 *
 * Built, then locked with Playwright + axe (CLAUDE.md's exception for admin views):
 * `tests/e2e/contributors.spec.ts`.
 */

/** Back to the stored id type: Postgres ids are numbers. */
const stored = (id: string): number | string => (/^\d+$/.test(id) ? Number(id) : id)

type Loaded<T> = { site: string; items: T } | 'failed' | null

const usePicks = <T,>(
  path: string,
  collection: 'pages' | 'post-boards',
  fields: readonly string[],
  read: (docs: unknown[]) => { items: T; ids: string[] },
) => {
  const { value, setValue, disabled, showError, errorMessage } = useField<unknown[] | null>({
    potentiallyStalePath: path,
  })
  const {
    config: {
      routes: { api },
    },
  } = useConfig()
  const site = useFormFields(([form]) => relationshipIdOf(form['tenants.0.tenant']?.value as never))
  const [loaded, setLoaded] = useState<Loaded<T>>(null)
  const chosen = (Array.isArray(value) ? value : [])
    .map((ref) => relationshipIdOf(ref as never))
    .filter((id): id is string => id !== null)

  useEffect(() => {
    if (site === null) return
    let live = true
    const query = new URLSearchParams({
      limit: '0',
      depth: '0',
      'where[tenant][equals]': site,
      ...(collection === 'pages' ? { draft: 'true' } : {}),
      ...Object.fromEntries(fields.map((name) => [`select[${name}]`, 'true'])),
    })
    fetch(`${api}/${collection}?${query.toString()}`, { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status))
        const { items, ids } = read(((await res.json()) as { docs: unknown[] }).docs)
        if (!live) return
        setLoaded({ site, items })
        const kept = keepOnly(chosen, ids)
        if (kept.length !== chosen.length) setValue(kept.map(stored))
      })
      .catch(() => {
        if (live) setLoaded('failed')
      })
    return () => {
      live = false
    }
    // Read again when the site changes, and only then: `chosen` is what is ticked at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, site])

  return {
    chosen,
    choose: (ids: string[]) => setValue(ids.map(stored)),
    disabled,
    error: showError && errorMessage ? errorMessage : null,
    items: loaded !== null && loaded !== 'failed' && loaded.site === site ? loaded.items : null,
    message:
      site === null
        ? 'Choose the site first.'
        : loaded === 'failed'
          ? 'The list could not be read. Reload the page to try again.'
          : 'Loading…',
  }
}

const Frame = ({
  children,
  description,
  error,
  id,
  label,
}: {
  children: ReactNode
  description: string
  error: string | null
  id: string
  label: string
}) => (
  <fieldset
    aria-describedby={`${id}-description`}
    aria-invalid={error ? true : undefined}
    className={styles.field}
    id={id}
  >
    <legend className={styles.legend}>{label}</legend>
    <p className={styles.description} id={`${id}-description`}>
      {description}
    </p>
    {error ? (
      <p className={styles.error} role="alert">
        {error}
      </p>
    ) : null}
    {children}
  </fieldset>
)

const readPages = (docs: unknown[]) => {
  const rows = docs as PageRow[]
  return { items: pageTree(rows), ids: rows.map(({ id }) => String(id)) }
}

export const PageSectionsField: RelationshipFieldClientComponent = ({ path, readOnly }) => {
  const picks = usePicks<PageNode[]>(path, 'pages', ['title', 'slug', 'parent'], readPages)
  const tree = picks.items
  const covered = tree ? coveredBy(tree, picks.chosen) : new Map<string, string>()
  const id = `field-${path}`

  const list = (nodes: readonly PageNode[]): ReactNode => (
    <ul className={styles.list}>
      {nodes
        // The home page is the front of the whole site, and nobody's section.
        .filter((node) => !node.frontPage)
        .map((node) => {
          const by = covered.get(node.id)
          return (
            <li key={node.id}>
              <div className={styles.option}>
                <input
                  checked={by !== undefined || picks.chosen.includes(node.id)}
                  disabled={Boolean(readOnly || picks.disabled || by !== undefined)}
                  id={`${id}-${node.id}`}
                  onChange={(event) =>
                    picks.choose(
                      togglePage(tree ?? [], picks.chosen, node.id, event.currentTarget.checked),
                    )
                  }
                  type="checkbox"
                />
                <label htmlFor={`${id}-${node.id}`}>
                  {node.title}
                  {by === undefined ? null : (
                    <span className={styles.note}> · included with {by}</span>
                  )}
                </label>
              </div>
              {node.children.length > 0 ? list(node.children) : null}
            </li>
          )
        })}
    </ul>
  )

  return (
    <Frame
      description="They can change these pages and every page under them, and add new ones there. The district approves each change."
      error={picks.error}
      id={id}
      label="Pages they look after"
    >
      {tree === null ? (
        <p className={styles.description}>{picks.message}</p>
      ) : tree.some((node) => !node.frontPage) ? (
        list(tree)
      ) : (
        <p className={styles.description}>This site has no pages to choose yet.</p>
      )}
    </Frame>
  )
}

const readBoards = (docs: unknown[]) => {
  const items = boardRows(docs as { id: unknown; title?: unknown }[])
  return { items, ids: items.map(({ id }) => id) }
}

export const PostBoardsField: RelationshipFieldClientComponent = ({ path, readOnly }) => {
  const picks = usePicks<Choice[]>(path, 'post-boards', ['title'], readBoards)
  const id = `field-${path}`
  return (
    <Frame
      description="They can write posts on these boards and change any post there. The district approves each one."
      error={picks.error}
      id={id}
      label="Boards they post on"
    >
      {picks.items === null ? (
        <p className={styles.description}>{picks.message}</p>
      ) : picks.items.length === 0 ? (
        <p className={styles.description}>This site has no boards yet.</p>
      ) : (
        <ul className={styles.list}>
          {picks.items.map((board) => (
            <li className={styles.option} key={board.id}>
              <input
                checked={picks.chosen.includes(board.id)}
                disabled={Boolean(readOnly || picks.disabled)}
                id={`${id}-${board.id}`}
                onChange={(event) =>
                  picks.choose(toggleBoard(picks.chosen, board.id, event.currentTarget.checked))
                }
                type="checkbox"
              />
              <label htmlFor={`${id}-${board.id}`}>{board.label}</label>
            </li>
          ))}
        </ul>
      )}
    </Frame>
  )
}
