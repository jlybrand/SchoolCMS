'use client'

import { useRowLabel } from '@payloadcms/ui'

/**
 * Each state-required item folded under its own name — "Annual budget", not "Item 01" (Jason, 2026-12-17): sixteen
 * items or more, found at a glance. An item not named yet reads "Item" and its number.
 */
export const ItemRowLabel = () => {
  const { data, rowNumber } = useRowLabel<{ label?: unknown }>()
  const name = typeof data?.label === 'string' ? data.label.trim() : ''
  return <span>{name === '' ? `Item ${String(rowNumber ?? '')}`.trim() : name}</span>
}
