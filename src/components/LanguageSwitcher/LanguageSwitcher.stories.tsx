import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { LanguageSwitcher } from './LanguageSwitcher'

const meta = {
  title: 'Site/LanguageSwitcher',
  component: LanguageSwitcher,
  args: { locales: ['en', 'es'], locale: 'en', currentPath: '/about' },
} satisfies Meta<typeof LanguageSwitcher>

export default meta

type Story = StoryObj<typeof meta>

/** English and Spanish — the common case. "English" is current. */
export const Default: Story = {}

/**
 * Every platform language, read in Arabic — the button names Arabic in Arabic, and the list opens
 * from the end of the line, which is the left. Each link has its own `lang`.
 */
export const EveryLanguage: Story = {
  args: {
    locales: ['en', 'es', 'zh-Hans', 'ko', 'pt', 'ar', 'fr', 'it', 'ru', 'tl', 'ja'],
    locale: 'ar',
  },
}

/** Open, as a visitor sees it after pressing the button. */
export const Open: Story = {
  args: {
    locales: ['en', 'es', 'zh-Hans', 'ko', 'pt', 'ar', 'fr', 'it', 'ru', 'tl', 'ja'],
    locale: 'es',
  },
  play: async ({ canvasElement }) => {
    canvasElement.querySelector('summary')?.click()
  },
}
