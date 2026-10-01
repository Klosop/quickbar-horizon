// Browser-preview harness: deterministic data for design review and screenshots.
// Active only outside Tauri (`npm run dev`, scripts/capture.mjs). Without URL
// parameters it returns exactly the defaults the preview always used.
//
//   ?tab=<TabId>          initial tab
//   ?settings=<json>      partial OverlaySettings merged over the defaults
//   ?fixture=<name>       'populated' | 'unsupported' system data

import {
  DEFAULT_SETTINGS,
  TABS,
  sanitizeSettings,
  type OverlaySettings,
  type TabId,
} from './generated/contract'
import {
  EMPTY_SNAPSHOT,
  type BluetoothDeviceInfo,
  type NotificationFeed,
  type SystemSnapshot,
  type WifiNetwork,
} from './types'

type Fixture = 'default' | 'populated' | 'unsupported'

const params = () => new URLSearchParams(window.location.search)

function fixture(): Fixture {
  const value = params().get('fixture')
  return value === 'populated' || value === 'unsupported' ? value : 'default'
}

export function previewTab(): TabId | null {
  const value = params().get('tab')
  return TABS.find((tab) => tab.id === value)?.id ?? null
}

/** Defaults merged with `?settings=`, validated exactly like stored settings. */
export function previewSettings(): OverlaySettings {
  const raw = params().get('settings')
  let overrides: unknown = null
  try {
    overrides = raw ? JSON.parse(raw) : null
  } catch {
    overrides = null
  }
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
  return sanitizeSettings(isRecord(overrides) ? { ...DEFAULT_SETTINGS, ...overrides } : DEFAULT_SETTINGS)
}

const ARTWORK = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">' +
    '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#f0336a"/><stop offset="1" stop-color="#3a1c71"/>' +
    '</linearGradient></defs>' +
    '<rect width="96" height="96" fill="url(#g)"/>' +
    '<circle cx="48" cy="48" r="26" fill="none" stroke="#ffe066" stroke-width="4"/>' +
    '<circle cx="48" cy="48" r="6" fill="#ffe066"/>' +
    '</svg>',
)}`

const PREVIEW_ARTWORK_KEY = 'preview-artwork'

/** Mirrors the native get_media_artwork command for the preview fixture. */
export function previewArtwork(key: string): string | null {
  return key === PREVIEW_ARTWORK_KEY ? ARTWORK : null
}

export function previewSnapshot(): SystemSnapshot {
  const snapshot = structuredClone(EMPTY_SNAPSHOT)
  const kind = fixture()

  if (kind === 'populated') {
    snapshot.controllerConnected = true
    snapshot.media = {
      available: true,
      applicationName: 'Spotify',
      title: 'Night City',
      artist: 'R E L, Artemis Delta',
      album: 'Cyberpunk 2077: Radio, Vol. 2',
      isPlaying: false,
      canPlay: true,
      canPause: true,
      canPrevious: true,
      canNext: true,
      canSeek: true,
      statusMessage: '',
      positionSeconds: 83,
      durationSeconds: 245,
      artworkKey: PREVIEW_ARTWORK_KEY,
    }
  }

  if (kind === 'unsupported') {
    for (const key of Object.keys(snapshot.capabilities) as Array<keyof SystemSnapshot['capabilities']>) {
      snapshot.capabilities[key] = key === 'audio'
    }
    snapshot.brightness = null
    snapshot.batteryPercent = null
    snapshot.batteryCharging = false
    snapshot.batteryRemainingSeconds = null
    snapshot.powerSource = 'ac'
    snapshot.wifiEnabled = false
    snapshot.bluetoothEnabled = false
    snapshot.telemetry.gpuPercent = null
    snapshot.media = {
      ...snapshot.media,
      available: false,
      applicationName: '',
      title: '',
      artist: '',
      album: '',
      canPlay: false,
      canPause: false,
      canPrevious: false,
      canNext: false,
      canSeek: false,
      statusMessage: '',
    }
  }

  return snapshot
}

export function previewWifiNetworks(): WifiNetwork[] {
  if (fixture() !== 'populated') return []
  return [
    { ssid: 'Home_Network_5G', profileName: 'Home_Network_5G', signalQuality: 92, connected: true, saved: true, secured: true, connectable: true },
    { ssid: 'Office', profileName: 'Office', signalQuality: 64, connected: false, saved: true, secured: true, connectable: true },
    { ssid: 'Guest_WiFi', profileName: '', signalQuality: 41, connected: false, saved: false, secured: false, connectable: true },
  ]
}

export function previewBluetoothDevices(): BluetoothDeviceInfo[] {
  if (fixture() !== 'populated') return []
  return [
    { id: 'preview-controller', name: 'Xbox Wireless Controller', connected: true, lowEnergy: true },
    { id: 'preview-buds', name: 'Galaxy Buds Pro', connected: false, lowEnergy: false },
  ]
}

export function previewNotifications(): NotificationFeed {
  if (fixture() !== 'populated') {
    return {
      access: 'unavailable',
      items: [],
      statusMessage: 'Notifications require the native Windows application.',
    }
  }
  return {
    access: 'allowed',
    statusMessage: '',
    items: [
      { id: 1, appName: 'Discord', title: 'New message from Alex', body: 'Are you joining the raid tonight?', createdAt: Date.UTC(2026, 9, 1, 14, 5) },
      { id: 2, appName: 'Steam', title: 'Download complete', body: 'Cyberpunk 2077 is ready to play.', createdAt: Date.UTC(2026, 9, 1, 13, 42) },
      { id: 3, appName: 'Windows Update', title: 'Restart required', body: 'Your device will restart outside active hours.', createdAt: Date.UTC(2026, 9, 1, 9, 30) },
    ],
  }
}
