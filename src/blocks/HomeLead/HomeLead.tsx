import type { HeadingLevel } from '@/components/Heading'
import type { QuickTilesBlock, ResolvedHeroBlock, ResolvedPageBlock } from '@/content/types'

import { Hero, heroHasWords } from '../Hero/Hero'
import { QuickTiles } from '../QuickTiles'
import styles from './HomeLead.module.css'

/**
 * The top of a home page in Bold Plus (Jason, 2026-12-14): its opening hero edge to edge,
 * straight under the header, and — when quick tiles come next — the tiles overlapping the bottom
 * of its photos. Only when the hero has no words under it: tiles over a heading would hide it.
 *
 * The PAGE decides this (`leadOf`), never the editor: a home page whose first section is a hero.
 * Every other page shows its hero as a section, below its title.
 */
export type HomeLeadParts = {
  readonly hero: ResolvedHeroBlock
  readonly tiles: QuickTilesBlock | null
}

/**
 * A home page's lead, and the sections after it — or null, when the page has none (not the home
 * page, or not opening with a hero). PURE.
 */
export const leadOf = (
  isHome: boolean,
  blocks: readonly ResolvedPageBlock[],
): { lead: HomeLeadParts; rest: ResolvedPageBlock[] } | null => {
  const [first, second, ...after] = blocks
  if (!isHome || first?.kind !== 'hero') return null
  if (second?.kind === 'quickTiles') {
    return { lead: { hero: first, tiles: second }, rest: after }
  }
  return { lead: { hero: first, tiles: null }, rest: blocks.slice(1) }
}

/**
 * The home page's Quick tiles for the phone menu (Jason, 2026-12-14): its FIRST Quick tiles
 * section, wherever it sits; null when it has none. PURE — over stored or resolved blocks alike.
 */
export const homeTilesOf = <B extends { kind: string }>(
  blocks: readonly B[],
): Extract<B, { kind: 'quickTiles' }> | null =>
  (blocks.find((block) => block.kind === 'quickTiles') as
    Extract<B, { kind: 'quickTiles' }> | undefined) ?? null

export type HomeLeadProps = HomeLeadParts & {
  /** The hero's heading level: the page title is the h1, so this is 2. */
  readonly baseLevel: HeadingLevel
  /** The tiles are the home page's, shown in the phone menu: hidden here on phones (below 48rem). */
  readonly tilesInMenu?: boolean
}

export const HomeLead = ({ hero, tiles, baseLevel, tilesInMenu = false }: HomeLeadProps) => {
  const overlap = tiles !== null && !heroHasWords(hero)
  return (
    <div
      className={styles.lead}
      data-lead=""
      data-overlap={overlap || undefined}
      data-tiles-in-menu={(tiles !== null && tilesInMenu) || undefined}
    >
      <Hero baseLevel={baseLevel} block={hero} lead />
      {tiles ? (
        <div className={styles.tiles}>
          <QuickTiles block={tiles} inMenu={tilesInMenu} />
        </div>
      ) : null}
    </div>
  )
}
