import { Tiles } from '@/components/Tiles'
import type { QuickTilesBlock } from '@/content/types'

import styles from './QuickTiles.module.css'

/**
 * Quick tiles (Jason, 2026-12-14; Bold Plus) — icon tiles that link somewhere: Lunch menu, Bell
 * schedule, Calendar, Enroll. In the school palette (Jason, 2026-12-14). Drawn by `Tiles`.
 *
 * THE HOME PAGE'S TILES GO IN THE PHONE MENU (Jason, 2026-12-14), on every page; so on phones
 * (below 48rem) the home page's own copy leaves the page (`inMenu`) — the tiles are in one place,
 * the menu. From a tablet up they stay on the page, and the menu leaves them out.
 *
 * OVERLAPPING THE HERO is the home page's doing (`HomeLead`), not this component's.
 */
export type QuickTilesProps = {
  readonly block: QuickTilesBlock
  /** These are the home page's tiles, shown in the phone menu: hidden here on phones (below 48rem). */
  readonly inMenu?: boolean
}

export const QuickTiles = ({ block, inMenu = false }: QuickTilesProps) => (
  <div className={styles.section} data-in-menu={inMenu || undefined}>
    <Tiles label={block.heading} tiles={block.tiles} width={block.width} />
  </div>
)
