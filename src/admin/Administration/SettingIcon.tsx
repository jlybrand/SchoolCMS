import {
  BellRing,
  CalendarCog,
  History,
  Languages,
  Quote,
  School,
  SpellCheck,
  Users,
  type LucideIcon,
} from 'lucide-react'

import type { AdminGroup, SettingIconName } from './administration'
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
}

/** A setting's icon on its group's color (Jason, 2026-12-16). For the eye: its name is beside it. */
export const SettingIcon = ({
  icon,
  tone,
}: {
  readonly icon: SettingIconName
  readonly tone: AdminGroup['id']
}) => {
  const Icon = ICONS[icon]
  return (
    <span aria-hidden="true" className={styles.icon} data-tone={tone}>
      <Icon size={24} />
    </span>
  )
}
