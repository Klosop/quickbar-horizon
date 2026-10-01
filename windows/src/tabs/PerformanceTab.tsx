import { BatteryLevelIcon } from '../components/BatteryLevelIcon'
import { Switch } from '../components/Switch'
import { TelemetryMeter } from '../components/TelemetryMeter'
import { cx } from '../cx'
import { formatDuration } from '../format'
import { Battery, Leaf, PlugZap } from '../generated/icons'
import type { SystemStateApi } from '../hooks/useSystemState'
import { setEnergySaverAlwaysOn, setPowerMode } from '../native'
import type { PowerMode } from '../types'

const POWER_LABELS: Record<PowerMode, { title: string; subtitle: string }> = {
  efficiency: { title: 'Efficiency', subtitle: 'Lower power and background activity' },
  balanced: { title: 'Balanced', subtitle: 'Windows recommended power mode' },
  performance: { title: 'Best Performance', subtitle: 'Prioritize foreground performance' },
}

const POWER_MODES = Object.keys(POWER_LABELS) as PowerMode[]

export function PerformanceTab({ system }: { system: SystemStateApi }) {
  const { snapshot, setSnapshot, runCommand } = system
  const { capabilities, telemetry } = snapshot
  const sources = [
    { source: 'ac' as const, title: 'Plugged In', icon: <PlugZap size={19} />, value: snapshot.acPowerMode },
    { source: 'battery' as const, title: 'On Battery', icon: <Battery size={19} />, value: snapshot.dcPowerMode },
  ]

  return (
    <>
      <section className="qam-section">
        <h2 className="qam-section-title">Power Mode</h2>
        <div className="power-preference-list">
          {sources.map(({ source, title, icon, value }) => (
            <div key={source} className={cx('power-source-block', snapshot.powerSource === source && 'active-source')}>
              <div className="power-source-heading">
                <span>{icon}{title}</span>
                {snapshot.powerSource === source && <small>Active</small>}
              </div>
              <div className="power-mode-segmented">
                {POWER_MODES.map((mode) => (
                  <button
                    type="button"
                    key={mode}
                    className={value === mode ? 'active' : undefined}
                    disabled={!capabilities.powerModes || (source === 'battery' && !capabilities.battery)}
                    data-focusable
                    title={POWER_LABELS[mode].subtitle}
                    onClick={() => {
                      setSnapshot((current) => ({
                        ...current,
                        [source === 'ac' ? 'acPowerMode' : 'dcPowerMode']: mode,
                        powerMode: current.powerSource === source ? mode : current.powerMode,
                      }))
                      void runCommand(setPowerMode(source, mode))
                    }}
                  >
                    {POWER_LABELS[mode].title}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="qam-section">
        <h2 className="qam-section-title">Battery & Energy</h2>
        <div className="battery-details">
          {capabilities.battery ? (
            <div className="battery-summary">
              <span className="battery-summary-icon">
                <BatteryLevelIcon percentage={snapshot.batteryPercent} pluggedIn={snapshot.powerSource === 'ac'} size={26} />
              </span>
              <span>
                <strong>{Math.round(snapshot.batteryPercent ?? 0)}%</strong>
                <small>
                  {snapshot.powerSource === 'ac'
                    ? snapshot.batteryCharging ? 'Charging' : 'Plugged in'
                    : formatDuration(snapshot.batteryRemainingSeconds)}
                </small>
              </span>
            </div>
          ) : (
            <div className="inline-unavailable">
              <Battery size={24} />
              <span>
                <strong>No battery detected</strong>
                <small>Energy Saver remains available while plugged in.</small>
              </span>
            </div>
          )}
          {capabilities.energySaver && (
            <div className="sd-list-item battery-saver-row">
              <span className="sd-list-left">
                <Leaf size={20} />
                <span>
                  <span className="sd-list-title">Always use Energy Saver</span>
                  <span className="sd-list-subtitle">
                    {snapshot.energySaverEnabled
                      ? 'Energy Saver is currently active'
                      : 'Use Energy Saver on battery and while plugged in'}
                  </span>
                </span>
              </span>
              <Switch
                checked={snapshot.energySaverAlwaysOn}
                label="Always use Energy Saver"
                onChange={() => void runCommand(setEnergySaverAlwaysOn(!snapshot.energySaverAlwaysOn))}
              />
            </div>
          )}
        </div>
      </section>

      <section className="qam-section">
        <h2 className="qam-section-title">Live Telemetry</h2>
        <div className="telemetry-grid">
          <TelemetryMeter label="CPU" value={telemetry.cpuPercent} />
          <TelemetryMeter label="GPU" value={telemetry.gpuPercent} />
          <TelemetryMeter
            label="RAM"
            value={telemetry.memoryPercent}
            detail={`${telemetry.memoryUsedGb.toFixed(1)} / ${telemetry.memoryTotalGb.toFixed(1)} GB`}
          />
        </div>
      </section>
    </>
  )
}
