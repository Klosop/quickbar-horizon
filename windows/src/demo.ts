// Web demo backend: a simulated PC that answers every native command in the
// browser, so the hosted demo (GitHub Pages) is fully interactive. Enabled only
// when built with VITE_DEMO=1 (`npm run build:demo`); the plain browser preview
// and screenshot harness (preview.ts) are unaffected.

import { sanitizeSettings, type OverlaySettings } from './generated/contract'
import { EMPTY_SNAPSHOT, type BluetoothDeviceInfo, type ControllerAction, type NotificationFeed, type SystemSnapshot, type WifiNetwork } from './types'

export const DEMO = import.meta.env.VITE_DEMO === '1'

const art = (a: string, b: string, ring: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="96" height="96" fill="url(#g)"/><circle cx="48" cy="48" r="26" fill="none" stroke="${ring}" stroke-width="4"/><circle cx="48" cy="48" r="6" fill="${ring}"/></svg>`,
  )}`

const TRACKS = [
  { title: 'Midnight Drive', artist: 'Demo Artist', album: 'Neon Hours', duration: 214, art: art('#f0336a', '#3a1c71', '#ffe066') },
  { title: 'Low Orbit', artist: 'Demo Artist', album: 'Neon Hours', duration: 187, art: art('#00b4db', '#0f2027', '#e0f7ff') },
  { title: 'Paper Lanterns', artist: 'Demo Artist', album: 'Neon Hours', duration: 241, art: art('#f7971e', '#5a3f37', '#fff3d6') },
]

let track = 0
const snapshot: SystemSnapshot = structuredClone(EMPTY_SNAPSHOT)
snapshot.controllerConnected = true
snapshot.batteryCharging = false
snapshot.powerSource = 'battery'
snapshot.powerMode = snapshot.dcPowerMode
snapshot.batteryRemainingSeconds = 3 * 3600 + 25 * 60
setTrack(0, false)

let wifi: WifiNetwork[] = [
  { ssid: 'Home_Network_5G', profileName: 'Home_Network_5G', signalQuality: 92, connected: true, saved: true, secured: true, connectable: true },
  { ssid: 'Office', profileName: 'Office', signalQuality: 64, connected: false, saved: true, secured: true, connectable: true },
  { ssid: 'Cafe_Guest', profileName: 'Cafe_Guest', signalQuality: 41, connected: false, saved: true, secured: false, connectable: true },
]
const bluetooth: BluetoothDeviceInfo[] = [
  { id: 'demo-controller', name: 'Wireless Controller', connected: true, lowEnergy: true },
  { id: 'demo-buds', name: 'Wireless Earbuds', connected: false, lowEnergy: false },
]
let notifications = [
  { id: 1, appName: 'Discord', title: 'New message from Alex', body: 'Are you joining the raid tonight?', createdAt: Date.now() - 4 * 60_000 },
  { id: 2, appName: 'Steam', title: 'Download complete', body: 'Your game is ready to play.', createdAt: Date.now() - 27 * 60_000 },
  { id: 3, appName: 'Windows Update', title: 'Restart required', body: 'Your device will restart outside active hours.', createdAt: Date.now() - 3 * 3600_000 },
]

function setTrack(index: number, playing: boolean) {
  track = (index + TRACKS.length) % TRACKS.length
  const t = TRACKS[track]
  snapshot.media = {
    available: true,
    applicationName: 'Music',
    title: t.title,
    artist: t.artist,
    album: t.album,
    isPlaying: playing,
    canPlay: true,
    canPause: true,
    canPrevious: true,
    canNext: true,
    canSeek: true,
    statusMessage: '',
    positionSeconds: 0,
    durationSeconds: t.duration,
    artworkKey: `demo-art-${track}`,
  }
}

// ---- settings: remembered per browser, no Game Bar onboarding ------------

const SETTINGS_KEY = 'quickbar-demo-settings'

export function demoLoadSettings(defaults: OverlaySettings): OverlaySettings {
  try {
    const saved = window.localStorage.getItem(SETTINGS_KEY)
    if (saved) return sanitizeSettings({ ...defaults, ...JSON.parse(saved), onboardingComplete: true })
  } catch { /* storage unavailable: fall through to defaults */ }
  return { ...defaults, onboardingComplete: true }
}

export function demoSaveSettings(settings: OverlaySettings) {
  try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)) } catch { /* ignore */ }
}

// ---- subscriptions -------------------------------------------------------

type Listener = (state: SystemSnapshot) => void
const listeners = new Set<Listener>()
const emit = () => {
  const copy = structuredClone(snapshot)
  listeners.forEach((listener) => listener(copy))
}

export function demoSubscribe(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const jitter = (value: number, spread: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(value + (Math.random() - 0.5) * spread)))

window.setInterval(() => {
  const t = snapshot.telemetry
  t.cpuPercent = jitter(t.cpuPercent, 10, 6, 72)
  t.gpuPercent = jitter(t.gpuPercent ?? 30, 12, 8, 88)
  t.memoryPercent = jitter(t.memoryPercent, 3, 38, 64)
  t.memoryUsedGb = Math.round((t.memoryTotalGb * t.memoryPercent) / 10) / 10
  if (snapshot.media.isPlaying) {
    snapshot.media.positionSeconds += 1
    if (snapshot.media.positionSeconds >= snapshot.media.durationSeconds) setTrack(track + 1, true)
  }
  emit()
}, 1000)

// ---- toast for actions a browser can't perform --------------------------

function toast(message: string) {
  let host = document.getElementById('demo-toast')
  if (!host) {
    host = document.createElement('div')
    host.id = 'demo-toast'
    document.body.appendChild(host)
  }
  host.textContent = message
  host.classList.add('show')
  window.clearTimeout(Number(host.dataset.timer))
  host.dataset.timer = String(window.setTimeout(() => host?.classList.remove('show'), 2400))
}

const SYSTEM_LABEL: Record<string, string> = {
  lock: 'lock', sleep: 'sleep', hibernate: 'hibernate', restart: 'restart', shutdown: 'shut down',
}

// ---- commands ------------------------------------------------------------

export async function demoCommand<T>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const a = args as Record<string, never>
  switch (name) {
    case 'get_system_snapshot': return structuredClone(snapshot) as T
    case 'set_master_volume': snapshot.volume = a.value; if (a.value > 0) snapshot.muted = false; break
    case 'set_master_mute': snapshot.muted = a.muted; break
    case 'set_microphone_mute': snapshot.microphoneMuted = a.muted; break
    case 'set_brightness': snapshot.brightness = a.value; break
    case 'set_radio_enabled':
      if (a.kind === 'wifi') snapshot.wifiEnabled = a.enabled
      else snapshot.bluetoothEnabled = a.enabled
      if (a.enabled) snapshot.airplaneModeEnabled = false
      break
    case 'set_airplane_mode':
      snapshot.airplaneModeEnabled = a.enabled
      if (a.enabled) { snapshot.wifiEnabled = false; snapshot.bluetoothEnabled = false }
      break
    case 'set_audio_output': snapshot.audioOutputId = a.deviceId; break
    case 'set_power_mode':
      if (a.source === 'ac') snapshot.acPowerMode = a.mode
      else snapshot.dcPowerMode = a.mode
      if (a.source === snapshot.powerSource) snapshot.powerMode = a.mode
      break
    case 'get_wifi_networks': return (snapshot.wifiEnabled ? structuredClone(wifi) : []) as T
    case 'connect_wifi':
      wifi = wifi.map((n) => ({ ...n, connected: n.profileName === a.profileName }))
      break
    case 'disconnect_wifi': wifi = wifi.map((n) => ({ ...n, connected: false })); break
    case 'get_bluetooth_devices': return (snapshot.bluetoothEnabled ? structuredClone(bluetooth) : []) as T
    case 'get_notifications': return demoNotifications() as T
    case 'launch_notification_app': {
      const item = notifications.find((n) => n.id === a.id)
      if (item) toast(`Demo: would open ${item.appName}`)
      notifications = notifications.filter((n) => n.id !== a.id)
      break
    }
    case 'dismiss_notification': notifications = notifications.filter((n) => n.id !== a.id); break
    case 'clear_notifications': notifications = []; break
    case 'perform_system_action': toast(`Demo: the real app would ${SYSTEM_LABEL[a.action] ?? a.action} your PC`); break
    case 'open_onscreen_keyboard': toast('Demo: would open the on-screen keyboard'); break
    case 'open_windows_settings': toast(`Demo: would open Windows Settings → ${a.page}`); break
    case 'control_media':
      if (a.action === 'toggle') snapshot.media.isPlaying = !snapshot.media.isPlaying
      else setTrack(track + (a.action === 'next' ? 1 : -1), snapshot.media.isPlaying)
      break
    case 'seek_media': snapshot.media.positionSeconds = Math.max(0, Math.min(snapshot.media.durationSeconds, a.positionSeconds)); break
    case 'get_media_artwork': {
      const match = /^demo-art-(\d+)$/.exec(String(a.key))
      return (match ? TRACKS[Number(match[1])]?.art ?? null : null) as T
    }
    case 'configure_game_bar': return true as T
    case 'exit_application': toast('Demo: would exit Quickbar'); break
    case 'hide_overlay': break
    default: throw new Error(`Demo: ${name} is not simulated`)
  }
  emit()
  return undefined as T
}

function demoNotifications(): NotificationFeed {
  return { access: 'allowed', statusMessage: '', items: structuredClone(notifications) }
}

// ---- input: keyboard + browser Gamepad API --------------------------------

const KEY_ACTIONS: Record<string, ControllerAction> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  q: 'previous-tab', Q: 'previous-tab', e: 'next-tab', E: 'next-tab',
  Backspace: 'cancel',
}

export function demoSubscribeController(callback: (action: ControllerAction) => void) {
  const onKey = (event: KeyboardEvent) => {
    const action = KEY_ACTIONS[event.key]
    if (!action || event.ctrlKey || event.altKey || event.metaKey) return
    event.preventDefault()
    callback(action)
  }
  window.addEventListener('keydown', onKey)

  // Standard-mapping gamepad: D-pad / left stick, A, B, bumpers.
  const held = new Map<string, number>()
  let frame = 0
  const poll = () => {
    frame = window.requestAnimationFrame(poll)
    const pad = Array.from(navigator.getGamepads?.() ?? []).find(Boolean)
    if (!pad) return
    const [lx = 0, ly = 0] = pad.axes
    const pressed = (i: number) => Boolean(pad.buttons[i]?.pressed)
    const inputs: Array<[string, boolean, ControllerAction]> = [
      ['up', pressed(12) || ly < -0.6, 'up'],
      ['down', pressed(13) || ly > 0.6, 'down'],
      ['left', pressed(14) || lx < -0.6, 'left'],
      ['right', pressed(15) || lx > 0.6, 'right'],
      ['a', pressed(0), 'accept'],
      ['b', pressed(1), 'cancel'],
      ['lb', pressed(4), 'previous-tab'],
      ['rb', pressed(5), 'next-tab'],
    ]
    const now = performance.now()
    for (const [id, down, action] of inputs) {
      const since = held.get(id)
      if (!down) { held.delete(id); continue }
      if (since === undefined) { held.set(id, now); callback(action); continue }
      // Auto-repeat directions after 400 ms, every 120 ms.
      if (['up', 'down', 'left', 'right'].includes(id) && now - since > 400) {
        held.set(id, now - 280)
        callback(action)
      }
    }
    if (pressed(16) || pressed(9)) openRequest()
  }
  frame = window.requestAnimationFrame(poll)

  return () => {
    window.removeEventListener('keydown', onKey)
    window.cancelAnimationFrame(frame)
  }
}

// ---- reopening the overlay after it is closed ----------------------------

const openListeners = new Set<() => void>()
function openRequest() {
  openListeners.forEach((listener) => listener())
}

export function demoSubscribeOpen(callback: () => void) {
  openListeners.add(callback)
  return () => openListeners.delete(callback)
}

if (DEMO) {
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'q') openRequest()
  })

  const style = document.createElement('style')
  style.textContent = `
    html, body { background: radial-gradient(80% 70% at 15% 20%, #5b6fd6 0%, transparent 60%), radial-gradient(70% 60% at 85% 90%, #c0497a 0%, transparent 60%), linear-gradient(160deg, #283255, #141826) fixed; }
    #demo-bar { position: fixed; left: 16px; bottom: 16px; z-index: 9999; max-width: min(420px, calc(100vw - 32px));
      font: 13px/1.45 system-ui, sans-serif; color: #e8eaf0; background: rgba(20,22,28,.82); backdrop-filter: blur(10px);
      border: 1px solid rgba(255,255,255,.12); border-radius: 10px; padding: 12px 14px; }
    #demo-bar strong { display: block; font-size: 14px; margin-bottom: 4px; }
    #demo-bar kbd { font: 12px ui-monospace, monospace; background: rgba(255,255,255,.12); border-radius: 4px; padding: 0 5px; }
    #demo-bar button { margin-top: 8px; font: inherit; color: #fff; background: #1a9fff; border: 0; border-radius: 6px; padding: 6px 12px; cursor: pointer; }
    #demo-bar a { color: #8cc8ff; }
    #demo-toast { position: fixed; left: 50%; top: 24px; transform: translate(-50%, -20px); opacity: 0; z-index: 10000;
      font: 14px system-ui, sans-serif; color: #fff; background: rgba(20,22,28,.92); border: 1px solid rgba(255,255,255,.15);
      border-radius: 8px; padding: 10px 16px; transition: opacity .2s, transform .2s; pointer-events: none; }
    #demo-toast.show { opacity: 1; transform: translate(-50%, 0); }
    @media (max-width: 700px) { #demo-bar { display: none; } }
  `
  document.head.appendChild(style)

  const bar = document.createElement('aside')
  bar.id = 'demo-bar'
  bar.innerHTML = `
    <strong>Quickbar Horizon · web demo</strong>
    The real app is a native Windows overlay (Tauri + Rust). Here a simulated PC stands in for Windows.<br>
    <kbd>↑↓←→</kbd> move · <kbd>Enter</kbd> select · <kbd>Q</kbd>/<kbd>E</kbd> switch tab · <kbd>Esc</kbd> close.
    Plug in a controller to use the D-pad, A/B and bumpers.<br>
    <button type="button" id="demo-open">Open Quickbar</button>`
  document.body.appendChild(bar)
  bar.querySelector('#demo-open')?.addEventListener('click', openRequest)
}
