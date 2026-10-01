import { Gamepad2 } from '../generated/icons'
import { BatteryLevelIcon } from './BatteryLevelIcon'

interface HeaderProps {
  title: string
  controllerConnected: boolean
  batteryPercent: number | null
  pluggedIn: boolean
}

/** Tab title with controller and battery status, like the SteamOS QAM header. */
export function Header({ title, controllerConnected, batteryPercent, pluggedIn }: HeaderProps) {
  return (
    <header className="qam-header-container">
      <h1 className="qam-header">{title}</h1>
      <div className="qam-battery">
        {controllerConnected && <Gamepad2 size={18} color="var(--sd-bg-active)" />}
        {batteryPercent !== null && (
          <>
            <BatteryLevelIcon percentage={batteryPercent} pluggedIn={pluggedIn} size={20} />
            <span>{Math.round(batteryPercent)}%</span>
          </>
        )}
      </div>
    </header>
  )
}
