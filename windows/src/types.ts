export type TabId = 'notifications' | 'quick' | 'performance' | 'media' | 'system' | 'settings'
export type RadioKind = 'wifi' | 'bluetooth'
export type PowerMode = 'efficiency' | 'balanced' | 'performance'
export type PowerSource = 'ac' | 'battery' | 'unknown'
export type SystemPowerAction = 'lock' | 'sleep' | 'hibernate' | 'restart' | 'shutdown'
export type NotificationAccess =
  | 'allowed'
  | 'denied'
  | 'unspecified'
  | 'package-required'
  | 'unavailable'
export type MediaAction = 'previous' | 'toggle' | 'next'

export interface Capabilities {
  audio: boolean
  microphone: boolean
  brightness: boolean
  wifi: boolean
  bluetooth: boolean
  battery: boolean
  energySaver: boolean
  powerModes: boolean
  wifiNetworks: boolean
  bluetoothDevices: boolean
  notifications: boolean
  sleep: boolean
  hibernate: boolean
  media: boolean
  gameInput: boolean
}

export interface MediaState {
  available: boolean
  applicationName: string
  title: string
  artist: string
  album: string
  isPlaying: boolean
  canPlay: boolean
  canPause: boolean
  canPrevious: boolean
  canNext: boolean
  canSeek: boolean
  statusMessage: string
  positionSeconds: number
  durationSeconds: number
  thumbnailDataUrl: string | null
}

export interface AudioOutputDevice {
  id: string
  name: string
}

export interface WifiNetwork {
  ssid: string
  profileName: string
  signalQuality: number
  connected: boolean
  saved: boolean
  secured: boolean
  connectable: boolean
}

export interface BluetoothDeviceInfo {
  id: string
  name: string
  connected: boolean
  lowEnergy: boolean
}

export interface NotificationItem {
  id: number
  appName: string
  title: string
  body: string
  createdAt: number
}

export interface NotificationFeed {
  access: NotificationAccess
  items: NotificationItem[]
  statusMessage: string
}

export interface Telemetry {
  cpuPercent: number
  gpuPercent: number | null
  memoryPercent: number
  memoryUsedGb: number
  memoryTotalGb: number
}

export interface SystemSnapshot {
  capabilities: Capabilities
  volume: number
  muted: boolean
  microphoneMuted: boolean
  brightness: number | null
  wifiEnabled: boolean
  bluetoothEnabled: boolean
  airplaneModeEnabled: boolean
  powerMode: PowerMode
  acPowerMode: PowerMode
  dcPowerMode: PowerMode
  powerSource: PowerSource
  batteryPercent: number | null
  batteryCharging: boolean
  energySaverEnabled: boolean
  energySaverAlwaysOn: boolean
  batteryRemainingSeconds: number | null
  controllerConnected: boolean
  audioOutputId: string | null
  audioOutputs: AudioOutputDevice[]
  telemetry: Telemetry
  media: MediaState
}

export interface OverlaySettings {
  version: number
  backgroundDim: boolean
  dimAmount: number
  menuOpacity: number
  menuPosition: 'left' | 'right'
  categoryTabsPosition: 'current' | 'lower' | 'middle' | 'bottom'
  systemTabPosition: 'grouped' | 'above-settings' | 'below-settings'
  autoDismiss: boolean
  accentColor: string
  startAtLogin: boolean
  guideActivationMode: 'press' | 'hold'
  guideHoldMs: number
  gameBarGuideDisabled: boolean
  onboardingComplete: boolean
}

export type ControllerAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'accept'
  | 'accept-down'
  | 'accept-up'
  | 'cancel'
  | 'previous-tab'
  | 'next-tab'

export const DEFAULT_SETTINGS: OverlaySettings = {
  version: 5,
  backgroundDim: true,
  dimAmount: 30,
  menuOpacity: 100,
  menuPosition: 'right',
  categoryTabsPosition: 'lower',
  systemTabPosition: 'above-settings',
  autoDismiss: true,
  accentColor: '#1a9fff',
  startAtLogin: false,
  guideActivationMode: 'hold',
  guideHoldMs: 250,
  gameBarGuideDisabled: false,
  onboardingComplete: false,
}

export const EMPTY_SNAPSHOT: SystemSnapshot = {
  capabilities: {
    audio: true,
    microphone: true,
    brightness: true,
    wifi: true,
    bluetooth: true,
    battery: true,
    energySaver: true,
    powerModes: true,
    wifiNetworks: true,
    bluetoothDevices: true,
    notifications: true,
    sleep: true,
    hibernate: true,
    media: true,
    gameInput: false,
  },
  volume: 65,
  muted: false,
  microphoneMuted: false,
  brightness: 80,
  wifiEnabled: true,
  bluetoothEnabled: true,
  airplaneModeEnabled: false,
  powerMode: 'balanced',
  acPowerMode: 'balanced',
  dcPowerMode: 'efficiency',
  powerSource: 'ac',
  batteryPercent: 82,
  batteryCharging: true,
  energySaverEnabled: false,
  energySaverAlwaysOn: false,
  batteryRemainingSeconds: 7_200,
  controllerConnected: false,
  audioOutputId: 'preview-speakers',
  audioOutputs: [
    { id: 'preview-speakers', name: 'Speakers' },
    { id: 'preview-headset', name: 'Headset' },
  ],
  telemetry: {
    cpuPercent: 18,
    gpuPercent: 34,
    memoryPercent: 46,
    memoryUsedGb: 7.4,
    memoryTotalGb: 16,
  },
  media: {
    available: true,
    applicationName: 'Media preview',
    title: 'Nothing playing',
    artist: 'Open a media application',
    album: '',
    isPlaying: false,
    canPlay: true,
    canPause: true,
    canPrevious: true,
    canNext: true,
    canSeek: false,
    statusMessage: 'Seeking is unavailable from Media preview.',
    positionSeconds: 0,
    durationSeconds: 0,
    thumbnailDataUrl: null,
  },
}
