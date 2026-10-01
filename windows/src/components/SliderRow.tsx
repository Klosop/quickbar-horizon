import type { ReactNode } from 'react'
import { cx } from '../cx'
import { COLOR } from '../generated/tokens'

/** Accent fill up to `percent`, inactive track after it (range inputs). */
export function trackFill(percent: number): string {
  return `linear-gradient(to right, var(--sd-bg-active) ${percent}%, ${COLOR.track} ${percent}%)`
}

interface SliderRowProps {
  icon: ReactNode
  label: string
  value: number
  disabled?: boolean
  min?: number
  max?: number
  step?: number
  /** When set with onIconClick, the icon becomes a toggle button (e.g. mute). */
  iconButtonLabel?: string
  iconPressed?: boolean
  onIconClick?: () => void
  onChange: (value: number) => void
}

export function SliderRow({
  icon,
  label,
  value,
  disabled = false,
  min = 0,
  max = 100,
  step = 1,
  iconButtonLabel,
  iconPressed = false,
  onIconClick,
  onChange,
}: SliderRowProps) {
  const percentage = ((value - min) / Math.max(1, max - min)) * 100
  return (
    <div className={cx('sd-slider-container', disabled && 'disabled')}>
      {onIconClick && iconButtonLabel ? (
        <button
          type="button"
          className="sd-slider-icon sd-slider-icon-button"
          disabled={disabled}
          data-focusable
          aria-label={iconButtonLabel}
          aria-pressed={iconPressed}
          title={iconButtonLabel}
          onClick={onIconClick}
        >
          {icon}
        </button>
      ) : (
        <span className="sd-slider-icon" title={label}>{icon}</span>
      )}
      <input
        type="range"
        className="sd-slider"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        data-controller-step={step}
        value={value}
        disabled={disabled}
        data-focusable
        onChange={(event) => onChange(Number(event.target.value))}
        style={{ background: trackFill(percentage) }}
      />
      <span className="slider-value">{Math.round(value)}</span>
    </div>
  )
}
