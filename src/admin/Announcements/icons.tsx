/**
 * The post toolbar's icons (Jason, 2026-12-02: icon and word on each button). Drawn, not emoji:
 * an emoji's look depends on the device, and a screen reader reads it out. Each is
 * `aria-hidden` — the button's word names it.
 */
const Icon = ({ children }: { children: React.ReactNode }) => (
  <svg
    aria-hidden="true"
    fill="none"
    focusable="false"
    height="18"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth="1.8"
    viewBox="0 0 24 24"
    width="18"
  >
    {children}
  </svg>
)

export const CopyIcon = () => (
  <Icon>
    <rect height="12" rx="2" width="12" x="8" y="8" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </Icon>
)

export const MoveIcon = () => (
  <Icon>
    <path d="M3 7h6l2 2h10v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z" />
    <path d="M10 14h7M14 11l3 3-3 3" />
  </Icon>
)

export const TrashIcon = () => (
  <Icon>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
  </Icon>
)
