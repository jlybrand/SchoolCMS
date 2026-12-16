'use client'

import { useFormFields } from '@payloadcms/ui'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'

import { partFrom, partOf, SETTING_PARTS } from './site-settings'
import './setting-part.css'

/**
 * One PART of a site's settings (Jason, 2026-12-16): the form shows only the part its card asked for (`?part=`),
 * named over the fields. The form is whole underneath — the same record, saved as one — so nothing
 * here can lose another part's values; the rest are only not shown (`setting-part.css`).
 *
 * A save refused for a field in another part would be an error nobody can see, so then every part shows.
 */
export const SettingPartHeader = () => {
  const asked = partFrom(useSearchParams().get('part'))
  const pathname = usePathname()
  const elsewhere = useFormFields(([fields]) =>
    Object.entries(fields).some(
      ([path, field]) => field.valid === false && partOf(path) !== null && partOf(path) !== asked,
    ),
  )
  const part = asked !== null && !elsewhere ? asked : null
  const here = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const form = here.current?.closest<HTMLElement>('.document-fields')
    if (!form) return
    if (part === null) delete form.dataset.sitePart
    else form.dataset.sitePart = part
    return () => {
      delete form.dataset.sitePart
    }
  }, [part])

  return (
    <div className="dd2-site-part-header" ref={here}>
      {part !== null ? (
        <>
          <h2>{SETTING_PARTS[part].label}</h2>
          <p>
            <Link href={pathname}>Show every setting on one page</Link>
          </p>
        </>
      ) : asked !== null ? (
        <p role="alert">Something in another part needs fixing first, so every setting is shown.</p>
      ) : null}
    </div>
  )
}
