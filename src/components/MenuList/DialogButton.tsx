'use client'

import type { ReactNode } from 'react'

/**
 * A menu entry that OPENS A DIALOG rather than going anywhere — the "Our schools" quick link
 * (Jason, 2026-12-10). A `<button>`, because it does not navigate (4.1.2), announcing that it
 * opens a dialog. The dialog is a native `<dialog>` opened with `showModal()` (see the header's
 * `Overlay`), so focus comes back here when it closes.
 */
export const DialogButton = ({
  dialogId,
  className,
  children,
}: {
  dialogId: string
  className?: string | undefined
  children: ReactNode
}) => (
  <button
    aria-haspopup="dialog"
    className={className}
    onClick={() => (document.getElementById(dialogId) as HTMLDialogElement | null)?.showModal()}
    type="button"
  >
    {children}
  </button>
)
