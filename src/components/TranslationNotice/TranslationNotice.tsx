import { Link } from '@/components/Link'

import styles from './TranslationNotice.module.css'

/**
 * A translated page says so (`08` §6: machine translation "carries a visible, translated
 * disclosure"), in the page's own language, and offers the English — the official version.
 *
 * The words arrive translated (`translatePage`, `src/content/translate.ts`); this only renders
 * them. A `note`, at the top of the page's content, so a screen-reader user meets it before the
 * page's words. The link's words are in the page's language too, so it needs no `lang`; `hrefLang`
 * says where it leads.
 */
export type TranslationNoticeProps = {
  readonly text: string
  /** Empty for a page held in English (Phase 7 PR 4): it is the English already. */
  readonly linkLabel?: string
  /** The English page: the same page without its language prefix. */
  readonly englishHref?: string
}

export const TranslationNotice = ({ text, linkLabel, englishHref }: TranslationNoticeProps) => (
  <div className={styles.notice} role="note">
    <p className={styles.text}>
      {text}
      {linkLabel && englishHref ? (
        <>
          {' '}
          <Link href={englishHref} hrefLang="en">
            {linkLabel}
          </Link>
        </>
      ) : null}
    </p>
  </div>
)
