import {
  Award,
  BellRing,
  CalendarCog,
  ChartColumn,
  CalendarClock,
  ClipboardList,
  Contact,
  History,
  IdCard,
  Image,
  Languages,
  Menu,
  Network,
  Palette,
  PanelTop,
  Phone,
  Quote,
  School,
  Share2,
  SpellCheck,
  Tags,
  Users,
  type LucideIcon,
} from 'lucide-react'

import type { SettingIconName, SettingTone } from './administration'
import styles from './Administration.module.css'

const ICONS: Record<SettingIconName, LucideIcon> = {
  users: Users,
  school: School,
  languages: Languages,
  'spell-check': SpellCheck,
  quote: Quote,
  'bell-ring': BellRing,
  'calendar-cog': CalendarCog,
  history: History,
  image: Image,
  palette: Palette,
  'panel-top': PanelTop,
  phone: Phone,
  'id-card': IdCard,
  'chart-column': ChartColumn,
  'share-2': Share2,
  award: Award,
  menu: Menu,
  'clipboard-list': ClipboardList,
  'calendar-clock': CalendarClock,
  network: Network,
  contact: Contact,
  tags: Tags,
}

/** A setting's icon on its group's color (Jason, 2026-12-16). For the eye: its name is beside it. */
export const SettingIcon = ({
  icon,
  tone,
}: {
  readonly icon: SettingIconName
  readonly tone: SettingTone
}) => {
  const Icon = ICONS[icon]
  return (
    <span aria-hidden="true" className={styles.icon} data-tone={tone}>
      <Icon size={24} />
    </span>
  )
}
