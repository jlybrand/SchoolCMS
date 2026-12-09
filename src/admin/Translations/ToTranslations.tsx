import { redirect } from 'next/navigation'

/**
 * "Translations" under Administration (Jason, 2026-12-09) is the district's corrections collection
 * standing in for the Translations screen: its list and its records open the screen itself,
 * "Site words and menus" (`TranslationsView`), where corrections are made.
 */
export const ToTranslations = () => redirect('/admin/translations')
