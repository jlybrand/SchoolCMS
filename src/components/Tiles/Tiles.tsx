import type { QuickTile, SectionWidth } from '@/content/types'
import { ui } from '@/lib/request-ui'

import { SiteIcon } from '../SiteIcon'
import { VisuallyHidden } from '../VisuallyHidden'
import styles from './Tiles.module.css'

/**
 * Icon tiles that link somewhere (Jason, 2026-12-14; Bold Plus) — drawn the same wherever they
 * appear: as a page's Quick tiles section (`src/blocks/QuickTiles`), and in the phone menu, where
 * the home page's tiles also go (`SiteHeader`).
 *
 * A NAVIGATION LANDMARK OF LINKS: each tile one link named by its words; the icon is decoration
 * (`aria-hidden`).
 *
 * `variant`:
 *   - `section` — by the room it has: one to a row with the words beside the icon when narrow, two
 *     and then four to a row (three for 3, 5 or 6) as it widens, never wider than --measure-wide.
 *   - `menu` — the open phone menu: always two to a row, the icon above the words.
 *
 * THE DETAIL RULES (Jason, 2026-12-14): tappable, so a shadow that lifts on hover (off under
 * reduced motion) and the larger radius; no arrow — a tile goes where its words say.
 */
export type TilesProps = {
  readonly tiles: readonly QuickTile[]
  /** The landmark's name; "Quick links" when not given. */
  readonly label?: string | null
  readonly variant?: 'section' | 'menu'
  /** `full`: across the screen, keeping the page's gutter (Jason, 2026-12-15). */
  readonly width?: SectionWidth | undefined
}

export const Tiles = ({ tiles, label = null, variant = 'section', width }: TilesProps) => {
  if (tiles.length === 0) return null
  const words = ui()
  return (
    <nav
      aria-label={label ?? words.quickLinks}
      className={styles.tiles}
      data-variant={variant}
      data-width={width}
    >
      <ul className={styles.list}>
        {tiles.map((tile, i) => (
          <li key={`${tile.href}-${i}`}>
            <a
              className={styles.tile}
              href={tile.href}
              {...(tile.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            >
              <span className={styles.icon}>
                <SiteIcon name={tile.icon} />
              </span>
              <span className={styles.label}>
                {tile.label}
                {tile.newTab ? <VisuallyHidden> ({words.opensInNewWindow})</VisuallyHidden> : null}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
