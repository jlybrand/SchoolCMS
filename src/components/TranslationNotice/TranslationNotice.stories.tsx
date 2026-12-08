import type { Meta, StoryObj } from '@storybook/nextjs-vite'

import { TranslationNotice } from './TranslationNotice'

/** The notice at the top of a machine-translated page (`08` §6). */
const meta = {
  title: 'Components/TranslationNotice',
  component: TranslationNotice,
} satisfies Meta<typeof TranslationNotice>

export default meta

type Story = StoryObj<typeof meta>

export const Spanish: Story = {
  args: {
    text: 'Esta página se tradujo automáticamente, por lo que algunas palabras pueden no ser correctas. La página en inglés es la versión oficial.',
    linkLabel: 'Leer esta página en inglés',
    englishHref: '/enrollment',
  },
}

/** Right to left: the bar sits at the start of the line, which is the right. */
export const Arabic: Story = {
  args: {
    text: 'تمت ترجمة هذه الصفحة تلقائيًا، لذلك قد لا تكون بعض الكلمات صحيحة. الصفحة الإنجليزية هي النسخة الرسمية.',
    linkLabel: 'اقرأ هذه الصفحة باللغة الإنجليزية',
    englishHref: '/enrollment',
  },
}
