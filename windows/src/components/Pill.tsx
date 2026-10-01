import type { ReactNode } from 'react'
import { cx } from '../cx'
import { ChevronRight } from '../generated/icons'

interface PillProps {
  icon: ReactNode
  label: string
  active: boolean
  /** Active fill turns red (e.g. a muted microphone). */
  danger?: boolean
  disabled?: boolean
  ariaLabel?: string
  pressed?: boolean
  onClick: () => void
}

/** Quick-toggle tile in the two-column toggle grid. */
export function Pill({ icon, label, active, danger = false, disabled, ariaLabel, pressed, onClick }: PillProps) {
  return (
    <button
      type="button"
      className={cx('sd-pill', active && 'active', active && danger && 'danger')}
      disabled={disabled}
      data-focusable
      aria-label={ariaLabel}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {icon}
      {label}
    </button>
  )
}

interface SplitPillProps {
  icon: ReactNode
  label: string
  active: boolean
  /** False hides the capability: the toggle half is disabled. */
  available: boolean
  expanded: boolean
  expandLabel: string
  onToggle: () => void
  onExpand: () => void
}

/** Toggle on the left, chevron on the right that opens an inline list. */
export function SplitPill({ icon, label, active, available, expanded, expandLabel, onToggle, onExpand }: SplitPillProps) {
  return (
    <div className={cx('sd-pill-split', active && 'active', !available && 'disabled')}>
      <button
        type="button"
        className="sd-pill-split-left"
        disabled={!available}
        data-focusable
        onClick={onToggle}
      >
        {icon}{` ${label}`}
      </button>
      <span className="sd-pill-split-divider" />
      <button
        type="button"
        className="sd-pill-split-right"
        data-focusable
        aria-label={expandLabel}
        aria-expanded={expanded}
        onClick={onExpand}
      >
        <ChevronRight className={expanded ? 'picker-chevron open' : 'picker-chevron'} size={18} />
      </button>
    </div>
  )
}
