// Typed bridge to the Rust backend. In the browser preview every read returns
// harness data (preview.ts) and every write rejects, like an unsupported command.
import { invoke } from '@tauri-apps/api/core'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { OverlaySettings } from './generated/contract'
import {
  previewArtwork,
  previewBluetoothDevices,
  previewNotifications,
  previewSettings,
  previewSnapshot,
  previewWifiNetworks,
} from './preview'
import type {
  BluetoothDeviceInfo,
  ControllerAction,
  MediaAction,
  NotificationFeed,
  PowerMode,
  PowerSource,
  RadioKind,
  SystemPowerAction,
  SystemSnapshot,
  WifiNetwork,
} from './types'
import { DEMO, demoCommand, demoLoadSettings, demoSaveSettings, demoSubscribe, demoSubscribeController, demoSubscribeOpen } from './demo'

export type WindowsSettingsPage =
  | 'wifi'
  | 'bluetooth'
  | 'sound'
  | 'display'
  | 'battery-saver'
  | 'notifications'

const isTauri = () => '__TAURI_INTERNALS__' in window

async function command<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) {
    if (DEMO) return demoCommand<T>(name, args)
    throw new Error('Native command unavailable in browser preview')
  }
  return invoke<T>(name, args)
}

export async function getSystemSnapshot(): Promise<SystemSnapshot> {
  return isTauri() || DEMO ? command<SystemSnapshot>('get_system_snapshot') : previewSnapshot()
}

export async function loadSettings(): Promise<OverlaySettings> {
  if (isTauri()) return command<OverlaySettings>('load_settings')
  return DEMO ? demoLoadSettings(previewSettings()) : previewSettings()
}

export async function saveSettings(settings: OverlaySettings): Promise<void> {
  if (isTauri()) {
    await command<void>('save_settings', { settings })
  } else if (DEMO) {
    demoSaveSettings(settings)
  }
}

export const setMasterVolume = (value: number) =>
  command<void>('set_master_volume', { value })

export const setMasterMute = (muted: boolean) =>
  command<void>('set_master_mute', { muted })

export const setMicrophoneMute = (muted: boolean) =>
  command<void>('set_microphone_mute', { muted })

export const setBrightness = (value: number) =>
  command<void>('set_brightness', { value })

export const setRadioEnabled = (kind: RadioKind, enabled: boolean) =>
  command<void>('set_radio_enabled', { kind, enabled })

export const setAirplaneMode = (enabled: boolean) =>
  command<void>('set_airplane_mode', { enabled })

export const setAudioOutput = (deviceId: string) =>
  command<void>('set_audio_output', { deviceId })

export const setPowerMode = (source: Exclude<PowerSource, 'unknown'>, mode: PowerMode) =>
  command<void>('set_power_mode', { source, mode })

export const getWifiNetworks = (scan = false) =>
  isTauri() || DEMO ? command<WifiNetwork[]>('get_wifi_networks', { scan }) : Promise.resolve(previewWifiNetworks())

export const connectWifi = (profileName: string) =>
  command<void>('connect_wifi', { profileName })

export const disconnectWifi = () =>
  command<void>('disconnect_wifi')

export const getBluetoothDevices = () =>
  isTauri() || DEMO ? command<BluetoothDeviceInfo[]>('get_bluetooth_devices') : Promise.resolve(previewBluetoothDevices())

export const getNotifications = (requestAccess = false) =>
  isTauri() || DEMO
    ? command<NotificationFeed>('get_notifications', { requestAccess })
    : Promise.resolve(previewNotifications())

export const launchNotificationApp = (id: number) =>
  command<void>('launch_notification_app', { id })

export const dismissNotification = (id: number) =>
  command<void>('dismiss_notification', { id })

export const clearNotifications = () =>
  command<void>('clear_notifications')

export const performSystemAction = (action: SystemPowerAction) =>
  command<void>('perform_system_action', { action })

export const openOnscreenKeyboard = () =>
  command<void>('open_onscreen_keyboard')

export const controlMedia = (action: MediaAction) =>
  command<void>('control_media', { action })

export const seekMedia = (positionSeconds: number) =>
  command<void>('seek_media', { positionSeconds })

/** Artwork data URL for MediaState.artworkKey, or null once the track changed. */
export const getMediaArtwork = (key: string) =>
  isTauri() || DEMO ? command<string | null>('get_media_artwork', { key }) : Promise.resolve(previewArtwork(key))

export const openWindowsSettings = (page: WindowsSettingsPage) =>
  command<void>('open_windows_settings', { page })

export const hideOverlay = () =>
  isTauri() ? command<void>('hide_overlay') : Promise.resolve()

export const isOverlayVisible = () =>
  isTauri() ? getCurrentWindow().isVisible() : Promise.resolve(true)

export const exitApplication = () => command<void>('exit_application')

export async function configureGameBar(disableGuide: boolean): Promise<boolean> {
  return command<boolean>('configure_game_bar', { disableGuide })
}

export async function subscribeSystemState(
  callback: (snapshot: SystemSnapshot) => void,
): Promise<UnlistenFn> {
  if (!isTauri()) {
    if (DEMO) return demoSubscribe(callback)
    return () => undefined
  }
  return listen<SystemSnapshot>('system-state', (event) => callback(event.payload))
}

export async function subscribeController(
  callback: (action: ControllerAction) => void,
): Promise<UnlistenFn> {
  if (!isTauri()) {
    if (DEMO) return demoSubscribeController(callback)
    return () => undefined
  }
  return listen<ControllerAction>('controller-action', (event) => callback(event.payload))
}

export async function subscribeCloseRequest(callback: () => void): Promise<UnlistenFn> {
  if (!isTauri()) {
    return () => undefined
  }
  return listen('request-overlay-close', callback)
}

export async function subscribeOpenRequest(callback: () => void): Promise<UnlistenFn> {
  if (!isTauri()) {
    if (DEMO) return demoSubscribeOpen(callback)
    return () => undefined
  }
  return listen('request-overlay-open', callback)
}
