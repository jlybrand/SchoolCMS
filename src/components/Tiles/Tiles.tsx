import {
  BookOpen,
  Bus,
  CalendarDays,
  Clock,
  CreditCard,
  FileText,
  GraduationCap,
  HeartPulse,
  Info,
  Laptop,
  Link as LinkIcon,
  Mail,
  MapPin,
  Palette,
  Phone,
  Trophy,
  Users,
  Utensils,
  type LucideIcon,
} from 'lucide-react'

import type { QuickTile, TileIcon } from '@/content/types'
import { ui } from '@/lib/request-ui'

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
}

const ICONS: Record<TileIcon, LucideIcon> = {
  link: LinkIcon,
  lunch: Utensils,
  clock: Clock,
  calendar: CalendarDays,
  enroll: GraduationCap,
  bus: Bus,
  book: BookOpen,
  forms: FileText,
  health: HeartPulse,
  athletics: Trophy,
  arts: Palette,
  phone: Phone,
  email: Mail,
  map: MapPin,
  people: Users,
  laptop: Laptop,
  payments: CreditCard,
  info: Info,
}

export const Tiles = ({ tiles, label = null, variant = 'section' }: TilesProps) => {
  if (tiles.length === 0) return null
  const words = ui()
  return (
    <nav aria-label={label ?? words.quickLinks} className={styles.tiles} data-variant={variant}>
      <ul className={styles.list}>
        {tiles.map((tile, i) => {
          const Icon = ICONS[tile.icon]
          return (
            <li key={`${tile.href}-${i}`}>
              <a
                className={styles.tile}
                href={tile.href}
                {...(tile.newTab ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                <span className={styles.icon}>
                  <Icon aria-hidden="true" focusable="false" />
                </span>
                <span className={styles.label}>
                  {tile.label}
                  {tile.newTab ? (
                    <VisuallyHidden> ({words.opensInNewWindow})</VisuallyHidden>
                  ) : null}
                </span>
              </a>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
