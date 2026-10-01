import { cx } from '../cx'
import { DeviceRow, PickerAction, PickerEmpty, PickerPanel } from '../components/Picker'
import { Pill, SplitPill } from '../components/Pill'
import { SliderRow } from '../components/SliderRow'
import {
  Bluetooth,
  Check,
  ChevronRight,
  Mic,
  MicOff,
  Monitor,
  Plane,
  RefreshCw,
  Settings,
  Volume2,
  VolumeX,
  Wifi,
} from '../generated/icons'
import { INTERACTION } from '../generated/tokens'
import type { ConnectivityApi } from '../hooks/useConnectivity'
import type { SystemStateApi } from '../hooks/useSystemState'
import {
  openWindowsSettings,
  setAirplaneMode,
  setAudioOutput,
  setMasterMute,
  setMasterVolume,
  setMicrophoneMute,
  setRadioEnabled,
} from '../native'
import type { WifiNetwork } from '../types'

interface QuickSettingsTabProps {
  system: SystemStateApi
  connectivity: ConnectivityApi
}

function wifiDetail(network: WifiNetwork) {
  if (network.connected) return 'Connected'
  const security = network.secured ? 'Secured' : 'Open'
  return network.saved ? `Saved / ${security}` : `${security} / Windows setup required`
}

export function QuickSettingsTab({ system, connectivity }: QuickSettingsTabProps) {
  const { snapshot, patch, runCommand, queueBrightness, holdVolume } = system
  const { capabilities } = snapshot
  const activeAudioOutput = snapshot.audioOutputs.find((device) => device.id === snapshot.audioOutputId)
  const outputCount = snapshot.audioOutputs.length

  return (
    <>
      <section className="qam-section">
        <div className="sd-toggles-grid">
          <SplitPill
            icon={<Wifi size={18} />}
            label="Wi-Fi"
            active={snapshot.wifiEnabled}
            available={capabilities.wifi}
            expanded={connectivity.wifiOpen}
            expandLabel="Show Wi-Fi networks"
            onToggle={() => {
              const enabled = !snapshot.wifiEnabled
              patch('wifiEnabled', enabled)
              patch('airplaneModeEnabled', !enabled && !snapshot.bluetoothEnabled)
              void runCommand(setRadioEnabled('wifi', enabled))
            }}
            onExpand={connectivity.toggleWifi}
          />
          <SplitPill
            icon={<Bluetooth size={18} />}
            label="Bluetooth"
            active={snapshot.bluetoothEnabled}
            available={capabilities.bluetooth}
            expanded={connectivity.bluetoothOpen}
            expandLabel="Show paired Bluetooth devices"
            onToggle={() => {
              const enabled = !snapshot.bluetoothEnabled
              patch('bluetoothEnabled', enabled)
              patch('airplaneModeEnabled', !enabled && !snapshot.wifiEnabled)
              void runCommand(setRadioEnabled('bluetooth', enabled))
            }}
            onExpand={connectivity.toggleBluetooth}
          />
          <Pill
            icon={<Plane size={18} />}
            label="Airplane Mode"
            active={snapshot.airplaneModeEnabled}
            disabled={!capabilities.wifi && !capabilities.bluetooth}
            onClick={() => {
              const enabled = !snapshot.airplaneModeEnabled
              patch('airplaneModeEnabled', enabled)
              patch('wifiEnabled', !enabled && capabilities.wifi)
              patch('bluetoothEnabled', !enabled && capabilities.bluetooth)
              void runCommand(setAirplaneMode(enabled))
            }}
          />
          <Pill
            icon={snapshot.microphoneMuted ? <MicOff size={18} /> : <Mic size={18} />}
            label="Microphone"
            active={snapshot.microphoneMuted}
            danger
            disabled={!capabilities.microphone}
            ariaLabel={snapshot.microphoneMuted ? 'Unmute microphone' : 'Mute microphone'}
            pressed={snapshot.microphoneMuted}
            onClick={() => {
              const muted = !snapshot.microphoneMuted
              patch('microphoneMuted', muted)
              void runCommand(setMicrophoneMute(muted))
            }}
          />
        </div>

        {connectivity.wifiOpen && (
          <PickerPanel
            icon={<Wifi size={18} />}
            title="Wi-Fi Networks"
            actions={
              <>
                <PickerAction label="Scan for Wi-Fi networks" title="Refresh" onClick={() => void connectivity.loadWifiNetworks(true)}>
                  <RefreshCw className={connectivity.loading === 'wifi' ? 'spin' : ''} size={17} />
                </PickerAction>
                <PickerAction
                  label="Open Windows Wi-Fi settings"
                  title="Windows Wi-Fi settings"
                  onClick={() => void runCommand(openWindowsSettings('wifi'), false)}
                >
                  <Settings size={17} />
                </PickerAction>
              </>
            }
          >
            {connectivity.loading === 'wifi' && connectivity.wifiNetworks.length === 0 && (
              <PickerEmpty>Scanning for networks...</PickerEmpty>
            )}
            {connectivity.loading !== 'wifi' && connectivity.wifiNetworks.length === 0 && (
              <PickerEmpty>No Wi-Fi networks found.</PickerEmpty>
            )}
            {connectivity.wifiNetworks.map((network) => (
              <DeviceRow
                key={network.ssid}
                icon={network.connected ? <Check size={18} /> : <Wifi size={18} />}
                title={network.ssid}
                detail={wifiDetail(network)}
                trailing={<span className="signal-value">{network.signalQuality}%</span>}
                selected={network.connected}
                disabled={connectivity.loading === 'wifi' || (!network.connectable && !network.connected)}
                onClick={() => void connectivity.runWifiAction(network)}
              />
            ))}
          </PickerPanel>
        )}

        {connectivity.bluetoothOpen && (
          <PickerPanel
            icon={<Bluetooth size={18} />}
            title="Paired Devices"
            actions={
              <>
                <PickerAction
                  label="Refresh paired Bluetooth devices"
                  title="Refresh"
                  onClick={() => void connectivity.loadBluetoothDevices()}
                >
                  <RefreshCw className={connectivity.loading === 'bluetooth' ? 'spin' : ''} size={17} />
                </PickerAction>
                <PickerAction
                  label="Pair a Bluetooth device"
                  title="Pair new device"
                  onClick={() => void runCommand(openWindowsSettings('bluetooth'), false)}
                >
                  <Settings size={17} />
                </PickerAction>
              </>
            }
          >
            {connectivity.loading === 'bluetooth' && connectivity.bluetoothDevices.length === 0 && (
              <PickerEmpty>Loading paired devices...</PickerEmpty>
            )}
            {connectivity.loading !== 'bluetooth' && connectivity.bluetoothDevices.length === 0 && (
              <PickerEmpty>No paired Bluetooth devices found.</PickerEmpty>
            )}
            {connectivity.bluetoothDevices.map((device) => (
              <DeviceRow
                key={device.id}
                icon={<Bluetooth size={18} />}
                title={device.name}
                detail={`${device.connected ? 'Connected' : 'Paired'}${device.lowEnergy ? ' / Low Energy' : ''}`}
                trailing={device.connected && <span className="active-dot" />}
                selected={device.connected}
                onClick={() => void runCommand(openWindowsSettings('bluetooth'), false)}
              />
            ))}
          </PickerPanel>
        )}
      </section>

      <section className="qam-section">
        <SliderRow
          icon={<Monitor size={20} />}
          label="Display brightness"
          value={snapshot.brightness ?? 0}
          step={INTERACTION.sliderStep}
          disabled={!capabilities.brightness || snapshot.brightness === null}
          onChange={queueBrightness}
        />
        <SliderRow
          icon={snapshot.muted || snapshot.volume <= 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
          label="Master volume"
          value={snapshot.volume}
          step={INTERACTION.sliderStep}
          disabled={!capabilities.audio}
          iconButtonLabel={snapshot.muted ? 'Unmute system audio' : 'Mute system audio'}
          iconPressed={snapshot.muted}
          onIconClick={() => {
            const muted = !snapshot.muted
            patch('muted', muted)
            void runCommand(setMasterMute(muted), false)
          }}
          onChange={(value) => {
            holdVolume()
            patch('volume', value)
            const tasks: Promise<unknown>[] = [setMasterVolume(value)]
            if (snapshot.muted && value > 0) {
              patch('muted', false)
              tasks.push(setMasterMute(false))
            }
            void runCommand(Promise.all(tasks), false)
          }}
        />
        <div className="audio-output-picker">
          <button
            type="button"
            className={cx('sd-list-item audio-output-trigger', connectivity.audioOpen && 'selected')}
            disabled={!capabilities.audio}
            data-focusable
            aria-expanded={connectivity.audioOpen}
            onClick={() => {
              if (outputCount === 0) {
                void runCommand(openWindowsSettings('sound'), false)
                return
              }
              connectivity.setAudioOpen((open) => !open)
            }}
          >
            <span className="sd-list-left">
              <span className="sd-list-icon"><Volume2 size={20} /></span>
              <span>
                <span className="sd-list-title">{activeAudioOutput?.name || 'Choose audio output'}</span>
                <span className="sd-list-subtitle">
                  {outputCount > 0
                    ? `${outputCount} output${outputCount === 1 ? '' : 's'} available`
                    : 'Open Windows Sound settings'}
                </span>
              </span>
            </span>
            <ChevronRight
              size={18}
              className={connectivity.audioOpen ? 'audio-picker-chevron open' : 'audio-picker-chevron'}
            />
          </button>
          {connectivity.audioOpen && (
            <div className="audio-output-options">
              {snapshot.audioOutputs.map((device) => (
                <button
                  type="button"
                  key={device.id}
                  className={cx('audio-output-option', device.id === snapshot.audioOutputId && 'selected')}
                  data-focusable
                  aria-pressed={device.id === snapshot.audioOutputId}
                  onClick={() => {
                    connectivity.setAudioOpen(false)
                    patch('audioOutputId', device.id)
                    void runCommand(setAudioOutput(device.id))
                  }}
                >
                  <Volume2 size={18} />
                  <span>{device.name}</span>
                  {device.id === snapshot.audioOutputId && <span className="active-dot" />}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  )
}
