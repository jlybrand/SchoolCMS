import type { ReactNode } from 'react'

import type { BoxLook } from '@/lib/box-look'

import styles from './Box.module.css'

/**
 * A box around words (Jason, 2026-12-17): a background and a border from fixed choices, in the site's colors
 * (`src/lib/box-look.ts`). Two elements: the outer paints the box; the inner turns the words in it — text, links,
 * the focus ring — to what reads on a full color, which it cannot do on the element whose background IS that
 * color. No `className` prop, as `Container`: the look is the choice, never a class.
 */
export type BoxProps = {
  readonly look: BoxLook
  readonly children: ReactNode
}

export const Box = ({ look, children }: BoxProps) => (
  <div className={styles.box} data-background={look.background} data-border={look.border}>
    <div className={styles.inside}>{children}</div>
  </div>
)
