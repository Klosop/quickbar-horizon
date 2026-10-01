import type { ReactNode } from 'react'
import { cx } from '../cx'

interface PickerPanelProps {
  icon: ReactNode
  title: string
  actions: ReactNode
  children: ReactNode
}

/** Inline list under the toggle grid (Wi-Fi networks, paired devices). */
export function PickerPanel({ icon, title, actions, children }: PickerPanelProps) {
  return (
    <div className="connectivity-picker">
      <div className="picker-header">
        <span>{icon}{` ${title}`}</span>
        <span className="picker-actions">{actions}</span>
      </div>
      <div className="connectivity-list">{children}</div>
    </div>
  )
}

interface PickerActionProps {
  label: string
  title: string
  children: ReactNode
  onClick: () => void
}

export function PickerAction({ label, title, children, onClick }: PickerActionProps) {
  return (
    <button type="button" data-focusable aria-label={label} title={title} onClick={onClick}>
      {children}
    </button>
  )
}

interface DeviceRowProps {
  icon: ReactNode
  title: string
  detail: string
  trailing?: ReactNode
  selected: boolean
  disabled?: boolean
  onClick: () => void
}

export function DeviceRow({ icon, title, detail, trailing, selected, disabled, onClick }: DeviceRowProps) {
  return (
    <button
      type="button"
      className={cx('connectivity-device', selected && 'selected')}
      disabled={disabled}
      data-focusable
      onClick={onClick}
    >
      <span className="connectivity-device-icon">{icon}</span>
      <span className="connectivity-device-copy">
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      {trailing}
    </button>
  )
}

export function PickerEmpty({ children }: { children: string }) {
  return <div className="picker-empty">{children}</div>
}
