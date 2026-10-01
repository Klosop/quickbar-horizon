import type { CSSProperties } from 'react'
import { cx } from '../cx'
import { Battery, BatteryCharging } from '../generated/icons'

interface BatteryLevelIconProps {
  percentage: number | null
  pluggedIn: boolean
  size: number
}

/** Lucide battery glyph with a fill bar sized to the charge level. */
export function BatteryLevelIcon({ percentage, pluggedIn, size }: BatteryLevelIconProps) {
  const level = Math.min(100, Math.max(0, percentage ?? 0))
  const style = {
    width: size,
    height: size,
    // The glyph's inner body spans 62.5% of its width.
    '--battery-fill-width': `${level * 0.625}%`,
  } as CSSProperties

  return (
    <span className={cx('battery-level-icon', pluggedIn && 'plugged-in')} style={style} aria-hidden="true">
      <span className="battery-level-fill" />
      {pluggedIn ? <BatteryCharging size={size} /> : <Battery size={size} />}
    </span>
  )
}
