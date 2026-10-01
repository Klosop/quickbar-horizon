import type { ReactNode } from 'react'
import { cx } from '../cx'

interface ActionTileProps {
  icon: ReactNode
  title: string
  detail: string
  disabled?: boolean
  onClick: () => void
}

export function ActionTile({ icon, title, detail, disabled, onClick }: ActionTileProps) {
  return (
    <button type="button" className="system-action" disabled={disabled} data-focusable onClick={onClick}>
      {icon}
      <span><strong>{title}</strong><small>{detail}</small></span>
    </button>
  )
}

interface HoldTileProps {
  icon: ReactNode
  title: string
  detail: string
  holding: boolean
  onHoldStart: () => void
  onHoldEnd: () => void
}

/**
 * Destructive action that fires only after a sustained hold from pointer,
 * keyboard (Enter/Space) or controller (accept-down/up become pointer events).
 */
export function HoldTile({ icon, title, detail, holding, onHoldStart, onHoldEnd }: HoldTileProps) {
  return (
    <button
      type="button"
      className={cx('system-action destructive', holding && 'confirming')}
      data-focusable
      data-hold-confirm="true"
      onClick={(event) => event.preventDefault()}
      onPointerDown={onHoldStart}
      onPointerUp={onHoldEnd}
      onPointerCancel={onHoldEnd}
      onPointerLeave={onHoldEnd}
      onKeyDown={(event) => {
        if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
          event.preventDefault()
          onHoldStart()
        }
      }}
      onKeyUp={(event) => {
        if (event.key === 'Enter' || event.key === ' ') onHoldEnd()
      }}
    >
      {icon}
      <span>
        <strong>{holding ? 'Keep Holding' : title}</strong>
        <small>{detail}</small>
      </span>
    </button>
  )
}
