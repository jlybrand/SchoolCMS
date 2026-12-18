import type { Payload } from 'payload'
import type { CSSProperties } from 'react'

import { PLATFORM_COLORS } from './brand'
import { getAdminBrand } from './brand-data'
import { menuColors } from './menu-colors'
import styles from './Brand.module.css'

/**
 * The band atop the admin's dashboards, both planes (Jason, 2026-11-18: white-label the platform, not
 * per school): the district site's logo (its Settings) and the platform's name. On a school manager's it
 * is their school's (`school`; Jason, 2026-11-18 and 2026-11-19): its name, its own logo, its two colors.
 *
 * LIKE THE LEADER'S MESSAGE on the public site (Jason, 2026-12-18; `PrincipalMessage`): WHITE words on a deep
 * shade of the site's color, the side menu's own (`menuColors`). The logo is at the start, on white: logos
 * are made for a white page. Not a heading: each screen's own `h1` follows it.
 */
export const BrandBand = async ({
  payload,
  school,
}: {
  payload: Payload
  school?: { id: number | string; name: string }
}) => {
  const brand = await getAdminBrand(payload, school)
  const { primary, secondary } = brand.rule ?? PLATFORM_COLORS
  const colors = {
    '--band-base': menuColors(primary, secondary).base,
    '--band-stripe': secondary,
  } as CSSProperties
  return (
    <div className={styles.band} id="brand-band" style={colors}>
      {brand.logo ? (
        <span className={styles.plate}>
          {/* A library image of any size: held to the band's height, its width following. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt={brand.logo.alt}
            className={styles.logo}
            src={brand.logo.src}
            {...(brand.logo.width ? { width: brand.logo.width } : {})}
            {...(brand.logo.height ? { height: brand.logo.height } : {})}
          />
        </span>
      ) : null}
      <span className={styles.name}>{brand.name}</span>
    </div>
  )
}
