import {
  Activity,
  Battery,
  BatteryCharging,
  Bell,
  Bluetooth,
  Check,
  ChevronRight,
  CircleAlert,
  Gamepad2,
  Gauge,
  Keyboard,
  Leaf,
  Lock,
  Mic,
  MicOff,
  Monitor,
  Moon,
  Music,
  Music2,
  Pause,
  Play,
  Plane,
  PlugZap,
  Power,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Settings,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react'
import {
  type CSSProperties,
  type ReactNode,
  type TransitionEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import './App.css'
import { cycleTab, getFocusableElements, moveFocus } from './navigation'
import { previewTab } from './preview'
import {
  CLOSE_FALLBACK_MS,
  transitionMotionState,
  type OverlayMotionState,
} from './motion'
import {
  clearNotifications,
  configureGameBar,
  connectWifi,
  controlMedia,
  dismissNotification,
  disconnectWifi,
  exitApplication,
  getBluetoothDevices,
  getNotifications,
  getSystemSnapshot,
  getWifiNetworks,
  hideOverlay,
  isOverlayVisible,
  loadSettings,
  launchNotificationApp,
  openOnscreenKeyboard,
  openWindowsSettings,
  performSystemAction,
  saveSettings,
  seekMedia,
  setAirplaneMode,
  setAudioOutput,
  setBrightness,
  setEnergySaverAlwaysOn,
  setMasterMute,
  setMasterVolume,
  setMicrophoneMute,
  setPowerMode,
  setRadioEnabled,
  subscribeCloseRequest,
  subscribeController,
  subscribeOpenRequest,
  subscribeSystemState,
} from './native'
import {
  DEFAULT_SETTINGS,
  EMPTY_SNAPSHOT,
  type BluetoothDeviceInfo,
  type ControllerAction,
  type NotificationFeed,
  type OverlaySettings,
  type PowerMode,
  type SystemPowerAction,
  type SystemSnapshot,
  type TabId,
  type WifiNetwork,
} from './types'

interface SwitchProps {
  checked: boolean
  disabled?: boolean
  label: string
  onChange: () => void
}

function Switch({ checked, disabled = false, label, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      className="switch"
      aria-label={label}
      aria-pressed={checked}
      disabled={disabled}
      data-focusable
      onClick={onChange}
    >
      <span className="switch-knob" />
    </button>
  )
}

interface SliderRowProps {
  icon: ReactNode
  label: string
  value: number
  disabled?: boolean
  min?: number
  max?: number
  step?: number
  iconButtonLabel?: string
  iconPressed?: boolean
  onIconClick?: () => void
  onChange: (value: number) => void
}

function SliderRow({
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
    <div className={`sd-slider-container ${disabled ? 'disabled' : ''}`}>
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
        style={{
          background: `linear-gradient(to right, var(--sd-bg-active) ${percentage}%, #3f444c ${percentage}%)`,
        }}
      />
      <span className="slider-value">{Math.round(value)}</span>
    </div>
  )
}

const TAB_LABELS: Record<TabId, string> = {
  notifications: 'Notifications',
  quick: 'Quick Settings',
  performance: 'Performance',
  media: 'Media Controls',
  system: 'System Power',
  settings: 'Overlay Settings',
}

const CATEGORY_TAB_POSITIONS = [
  { value: 'current', label: 'Top' },
  { value: 'lower', label: 'Mid Top' },
  { value: 'middle', label: 'Middle' },
  { value: 'bottom', label: 'Bottom' },
] as const

const SYSTEM_TAB_POSITIONS = [
  { value: 'grouped', label: 'Grouped' },
  { value: 'above-settings', label: 'Above Settings' },
  { value: 'below-settings', label: 'Below Settings' },
] as const

const POWER_LABELS: Record<PowerMode, { title: string; subtitle: string }> = {
  efficiency: { title: 'Efficiency', subtitle: 'Lower power and background activity' },
  balanced: { title: 'Balanced', subtitle: 'Windows recommended power mode' },
  performance: { title: 'Best Performance', subtitle: 'Prioritize foreground performance' },
}

function formatTime(seconds: number) {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

function formatDuration(seconds: number | null) {
  if (seconds === null) return 'Calculating'
  const minutes = Math.max(0, Math.round(seconds / 60))
  const hours = Math.floor(minutes / 60)
  const remainder = minutes % 60
  return hours > 0 ? `${hours}h ${remainder}m remaining` : `${remainder}m remaining`
}

function BatteryLevelIcon({
  percentage,
  pluggedIn,
  size,
}: {
  percentage: number | null
  pluggedIn: boolean
  size: number
}) {
  const level = Math.min(100, Math.max(0, percentage ?? 0))
  const style = {
    width: size,
    height: size,
    '--battery-fill-width': `${level * 0.625}%`,
  } as CSSProperties

  return (
    <span
      className={`battery-level-icon ${pluggedIn ? 'plugged-in' : ''}`}
      style={style}
      aria-hidden="true"
    >
      <span className="battery-level-fill" />
      {pluggedIn ? <BatteryCharging size={size} /> : <Battery size={size} />}
    </span>
  )
}

function formatNotificationTime(timestamp: number) {
  if (!timestamp) return ''
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

const EMPTY_NOTIFICATION_FEED: NotificationFeed = {
  access: 'unspecified',
  items: [],
  statusMessage: '',
}

const INITIAL_TAB: TabId = previewTab() ?? 'quick'

function App() {
  const [activeTab, setActiveTab] = useState<TabId>(INITIAL_TAB)
  const [snapshot, setSnapshot] = useState<SystemSnapshot>(EMPTY_SNAPSHOT)
  const [overlaySettings, setOverlaySettings] = useState<OverlaySettings>(DEFAULT_SETTINGS)
  const [settingsReady, setSettingsReady] = useState(false)
  const [motionState, setMotionState] = useState<OverlayMotionState>('closed')
  const [audioPickerOpen, setAudioPickerOpen] = useState(false)
  const [wifiPickerOpen, setWifiPickerOpen] = useState(false)
  const [bluetoothPickerOpen, setBluetoothPickerOpen] = useState(false)
  const [wifiNetworks, setWifiNetworks] = useState<WifiNetwork[]>([])
  const [bluetoothDevices, setBluetoothDevices] = useState<BluetoothDeviceInfo[]>([])
  const [connectivityLoading, setConnectivityLoading] = useState<'wifi' | 'bluetooth' | null>(null)
  const [notificationFeed, setNotificationFeed] = useState<NotificationFeed>(EMPTY_NOTIFICATION_FEED)
  const [notificationsLoading, setNotificationsLoading] = useState(false)
  const [systemHoldAction, setSystemHoldAction] = useState<SystemPowerAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mediaPosition, setMediaPosition] = useState(0)
  const contentRef = useRef<HTMLDivElement>(null)
  const activeTabRef = useRef<TabId>(INITIAL_TAB)
  const motionStateRef = useRef<OverlayMotionState>('closed')
  const focusMemoryRef = useRef<Partial<Record<TabId, number>>>({})
  const openFrameRef = useRef<number | null>(null)
  const closeFallbackRef = useRef<number | null>(null)
  const hideInFlightRef = useRef(false)
  const mediaSeekTimerRef = useRef<number | null>(null)
  const mediaSeekGenerationRef = useRef(0)
  const mediaSeekPendingRef = useRef(false)
  const brightnessTimerRef = useRef<number | null>(null)
  const brightnessTargetRef = useRef<number | null>(null)
  const brightnessInFlightRef = useRef(false)
  const volumePendingUntilRef = useRef(0)
  const systemHoldTimerRef = useRef<number | null>(null)
  const settingsSaveQueueRef = useRef<Promise<void>>(Promise.resolve())

  const persistSettings = useCallback((settings: OverlaySettings) => {
    const pending = settingsSaveQueueRef.current
      .catch(() => undefined)
      .then(() => saveSettings(settings))
    settingsSaveQueueRef.current = pending
    return pending
  }, [])

  const applyMotionEvent = useCallback((event: Parameters<typeof transitionMotionState>[1]) => {
    const next = transitionMotionState(motionStateRef.current, event)
    motionStateRef.current = next
    setMotionState(next)
    return next
  }, [])

  const clearOpenFrame = useCallback(() => {
    if (openFrameRef.current !== null) {
      window.cancelAnimationFrame(openFrameRef.current)
      openFrameRef.current = null
    }
  }, [])

  const clearCloseFallback = useCallback(() => {
    if (closeFallbackRef.current !== null) {
      window.clearTimeout(closeFallbackRef.current)
      closeFallbackRef.current = null
    }
  }, [])

  const rememberCurrentFocus = useCallback(() => {
    const root = contentRef.current
    if (!root) return
    const elements = getFocusableElements(root)
    const index = elements.indexOf(document.activeElement as HTMLElement)
    if (index >= 0) {
      focusMemoryRef.current[activeTabRef.current] = index
    }
  }, [])

  const focusActiveContent = useCallback(() => {
    const root = contentRef.current
    if (!root) return
    const elements = getFocusableElements(root)
    if (!elements.length) return
    const remembered = focusMemoryRef.current[activeTabRef.current] ?? 0
    const target = elements[Math.min(remembered, elements.length - 1)]
    target.focus()
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [])

  const openMenu = useCallback(() => {
    clearCloseFallback()
    if (motionStateRef.current === 'open') return

    if (motionStateRef.current === 'closed') {
      clearOpenFrame()
      openFrameRef.current = window.requestAnimationFrame(() => {
        openFrameRef.current = null
        applyMotionEvent('open-request')
      })
      return
    }

    applyMotionEvent('open-request')
  }, [applyMotionEvent, clearCloseFallback, clearOpenFrame])

  const finishClose = useCallback(async () => {
    if (motionStateRef.current !== 'closing' || hideInFlightRef.current) return
    clearCloseFallback()
    hideInFlightRef.current = true
    try {
      await hideOverlay()
      applyMotionEvent('close-finished')
    } catch (cause) {
      applyMotionEvent('hide-failed')
      setError(String(cause))
    } finally {
      hideInFlightRef.current = false
    }
  }, [applyMotionEvent, clearCloseFallback])

  const closeMenu = useCallback(() => {
    if (
      motionStateRef.current === 'closed' ||
      motionStateRef.current === 'closing'
    ) return

    rememberCurrentFocus()
    clearOpenFrame()
    applyMotionEvent('close-request')
    clearCloseFallback()
    closeFallbackRef.current = window.setTimeout(() => {
      void finishClose()
    }, CLOSE_FALLBACK_MS)
  }, [
    applyMotionEvent,
    clearCloseFallback,
    clearOpenFrame,
    finishClose,
    rememberCurrentFocus,
  ])

  const selectTab = useCallback((tab: TabId) => {
    if (tab === activeTabRef.current) {
      focusActiveContent()
      return
    }
    rememberCurrentFocus()
    activeTabRef.current = tab
    setActiveTab(tab)
  }, [focusActiveContent, rememberCurrentFocus])

  const switchTab = useCallback((direction: -1 | 1) => {
    const order: readonly TabId[] = overlaySettings.systemTabPosition === 'below-settings'
      ? ['notifications', 'quick', 'performance', 'media', 'settings', 'system']
      : ['notifications', 'quick', 'performance', 'media', 'system', 'settings']
    selectTab(cycleTab(activeTabRef.current, direction, order))
  }, [overlaySettings.systemTabPosition, selectTab])

  const handleControllerAction = useCallback((action: ControllerAction) => {
    if (action === 'cancel') {
      if (motionStateRef.current === 'open' || motionStateRef.current === 'opening') {
        closeMenu()
      }
      return
    }
    if (motionStateRef.current !== 'open') return

    if (action === 'accept-down' || action === 'accept-up') {
      const current = document.activeElement as HTMLElement | null
      if (!current) return
      if (action === 'accept-down' && current.dataset.holdConfirm !== 'true') {
        current.click()
        return
      }
      current.dispatchEvent(new PointerEvent(
        action === 'accept-down' ? 'pointerdown' : 'pointerup',
        { bubbles: true },
      ))
      return
    }

    if (action === 'previous-tab') {
      switchTab(-1)
    } else if (action === 'next-tab') {
      switchTab(1)
    } else {
      moveFocus(action)
    }
  }, [closeMenu, switchTab])

  const handlePanelTransitionEnd = useCallback((event: TransitionEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget || event.propertyName !== 'transform') return

    if (motionStateRef.current === 'opening') {
      applyMotionEvent('open-finished')
      focusActiveContent()
    } else if (motionStateRef.current === 'closing') {
      void finishClose()
    }
  }, [applyMotionEvent, finishClose, focusActiveContent])

  const refresh = useCallback(async () => {
    try {
      setSnapshot(await getSystemSnapshot())
    } catch (cause) {
      setError(String(cause))
    }
  }, [])

  const loadWifiNetworks = useCallback(async (scan = false) => {
    setConnectivityLoading('wifi')
    try {
      setWifiNetworks(await getWifiNetworks(scan))
    } catch (cause) {
      setError(String(cause))
    } finally {
      setConnectivityLoading(null)
    }
  }, [])

  const loadBluetoothDevices = useCallback(async () => {
    setConnectivityLoading('bluetooth')
    try {
      setBluetoothDevices(await getBluetoothDevices())
    } catch (cause) {
      setError(String(cause))
    } finally {
      setConnectivityLoading(null)
    }
  }, [])

  const loadNotificationFeed = useCallback(async (requestAccess = false) => {
    setNotificationsLoading(true)
    try {
      setNotificationFeed(await getNotifications(requestAccess))
    } catch (cause) {
      setError(String(cause))
    } finally {
      setNotificationsLoading(false)
    }
  }, [])

  const cancelSystemHold = useCallback(() => {
    if (systemHoldTimerRef.current !== null) {
      window.clearTimeout(systemHoldTimerRef.current)
      systemHoldTimerRef.current = null
    }
    setSystemHoldAction(null)
  }, [])

  const startSystemHold = useCallback((action: SystemPowerAction) => {
    if (systemHoldTimerRef.current !== null) return
    setSystemHoldAction(action)
    systemHoldTimerRef.current = window.setTimeout(() => {
      systemHoldTimerRef.current = null
      setSystemHoldAction(null)
      void performSystemAction(action).catch((cause) => setError(String(cause)))
    }, 1_200)
  }, [])

  const queueMediaSeek = useCallback((position: number) => {
    const duration = Math.max(0, snapshot.media.durationSeconds)
    const target = Math.min(duration, Math.max(0, position))
    const generation = mediaSeekGenerationRef.current + 1
    mediaSeekGenerationRef.current = generation
    mediaSeekPendingRef.current = true
    setMediaPosition(target)

    if (mediaSeekTimerRef.current !== null) {
      window.clearTimeout(mediaSeekTimerRef.current)
    }
    mediaSeekTimerRef.current = window.setTimeout(() => {
      mediaSeekTimerRef.current = null
      void (async () => {
        try {
          await seekMedia(target)
          if (generation !== mediaSeekGenerationRef.current) return
          setSnapshot((current) => ({
            ...current,
            media: { ...current.media, positionSeconds: target },
          }))
        } catch (cause) {
          if (generation === mediaSeekGenerationRef.current) {
            setError(String(cause))
          }
        } finally {
          if (generation === mediaSeekGenerationRef.current) {
            mediaSeekPendingRef.current = false
            await refresh()
          }
        }
      })()
    }, 140)
  }, [refresh, snapshot.media.durationSeconds])

  useEffect(() => {
    if (mediaSeekPendingRef.current) return
    setMediaPosition(Math.min(
      Math.max(0, snapshot.media.durationSeconds),
      Math.max(0, snapshot.media.positionSeconds),
    ))
  }, [
    snapshot.media.durationSeconds,
    snapshot.media.positionSeconds,
    snapshot.media.title,
  ])

  useEffect(() => {
    if (
      activeTab !== 'media' ||
      !snapshot.media.available ||
      !snapshot.media.isPlaying ||
      snapshot.media.durationSeconds <= 0
    ) return

    const startedAt = performance.now()
    const initialPosition = snapshot.media.positionSeconds
    const updatePosition = () => {
      if (mediaSeekPendingRef.current) return
      const elapsed = (performance.now() - startedAt) / 1000
      setMediaPosition(Math.min(snapshot.media.durationSeconds, initialPosition + elapsed))
    }
    updatePosition()
    const timer = window.setInterval(updatePosition, 250)
    return () => window.clearInterval(timer)
  }, [
    activeTab,
    snapshot.media.available,
    snapshot.media.durationSeconds,
    snapshot.media.isPlaying,
    snapshot.media.positionSeconds,
    snapshot.media.title,
  ])

  const applySystemState = useCallback((state: SystemSnapshot) => {
    setSnapshot((current) => {
      const brightnessPending =
        brightnessTargetRef.current !== null || brightnessInFlightRef.current
      const volumePending = performance.now() < volumePendingUntilRef.current
      if (!brightnessPending && !volumePending) return state

      return {
        ...state,
        brightness: brightnessPending ? current.brightness : state.brightness,
        volume: volumePending ? current.volume : state.volume,
        muted: volumePending ? current.muted : state.muted,
      }
    })
  }, [])

  useEffect(() => () => {
    mediaSeekGenerationRef.current += 1
    brightnessTargetRef.current = null
    if (mediaSeekTimerRef.current !== null) {
      window.clearTimeout(mediaSeekTimerRef.current)
    }
    if (brightnessTimerRef.current !== null) {
      window.clearTimeout(brightnessTimerRef.current)
    }
    if (systemHoldTimerRef.current !== null) {
      window.clearTimeout(systemHoldTimerRef.current)
    }
  }, [])

  useEffect(() => {
    let disposed = false
    const cleanups: Array<() => void> = []

    void Promise.all([loadSettings(), getSystemSnapshot(), isOverlayVisible()])
      .then(([settings, state, visible]) => {
        if (disposed) return
        setOverlaySettings(settings)
        setSnapshot(state)
        setSettingsReady(true)
        if (visible) openMenu()
      })
      .catch((cause) => setError(String(cause)))

    void subscribeSystemState(applySystemState).then((cleanup) => cleanups.push(cleanup))
    void subscribeController(handleControllerAction).then((cleanup) => cleanups.push(cleanup))
    void subscribeCloseRequest(closeMenu).then((cleanup) => cleanups.push(cleanup))
    void subscribeOpenRequest(openMenu).then((cleanup) => cleanups.push(cleanup))

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu()
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      disposed = true
      clearOpenFrame()
      clearCloseFallback()
      cleanups.forEach((cleanup) => cleanup())
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [
    applySystemState,
    clearCloseFallback,
    clearOpenFrame,
    closeMenu,
    handleControllerAction,
    openMenu,
  ])

  useEffect(() => {
    setAudioPickerOpen(false)
    setWifiPickerOpen(false)
    setBluetoothPickerOpen(false)
    cancelSystemHold()
    contentRef.current?.scrollTo({ top: 0 })
    if (motionStateRef.current === 'open') {
      const frame = window.requestAnimationFrame(focusActiveContent)
      return () => window.cancelAnimationFrame(frame)
    }
  }, [activeTab, cancelSystemHold, focusActiveContent])

  useEffect(() => {
    if (activeTab === 'notifications') {
      void loadNotificationFeed(false)
    }
  }, [activeTab, loadNotificationFeed])

  useEffect(() => {
    if (!settingsReady) return
    const timer = window.setTimeout(() => {
      void persistSettings(overlaySettings).catch((cause) => setError(String(cause)))
    }, 180)
    return () => window.clearTimeout(timer)
  }, [overlaySettings, persistSettings, settingsReady])

  const runCommand = async (task: Promise<unknown>, shouldRefresh = true) => {
    try {
      await task
      if (shouldRefresh) await refresh()
    } catch (cause) {
      setError(String(cause))
    }
  }

  const runWifiAction = async (network: WifiNetwork) => {
    if (!network.connected && !network.saved) {
      await runCommand(openWindowsSettings('wifi'), false)
      return
    }

    setConnectivityLoading('wifi')
    try {
      if (network.connected) {
        await disconnectWifi()
      } else {
        await connectWifi(network.profileName)
      }
      await new Promise((resolve) => window.setTimeout(resolve, 750))
      setWifiNetworks(await getWifiNetworks(false))
      await refresh()
    } catch (cause) {
      setError(String(cause))
    } finally {
      setConnectivityLoading(null)
    }
  }

  const updateSettings = <K extends keyof OverlaySettings>(key: K, value: OverlaySettings[K]) => {
    setOverlaySettings((current) => ({ ...current, [key]: value }))
  }

  const updateSystemTabPosition = (value: OverlaySettings['systemTabPosition']) => {
    if (value === overlaySettings.systemTabPosition) return
    const next = { ...overlaySettings, systemTabPosition: value }
    const applyPosition = () => setOverlaySettings(next)
    if (document.startViewTransition) {
      document.startViewTransition(applyPosition)
    } else {
      applyPosition()
    }
    void persistSettings(next).catch((cause) => setError(String(cause)))
  }

  const resetSettings = async () => {
    try {
      if (overlaySettings.gameBarGuideDisabled) {
        await configureGameBar(false)
      }
      const defaults = { ...DEFAULT_SETTINGS, onboardingComplete: true }
      setOverlaySettings(defaults)
      await persistSettings(defaults)
    } catch (cause) {
      setError(String(cause))
    }
  }

  const setLocalSnapshot = <K extends keyof SystemSnapshot>(key: K, value: SystemSnapshot[K]) => {
    setSnapshot((current) => ({ ...current, [key]: value }))
  }

  const flushBrightness = () => {
    const value = brightnessTargetRef.current
    if (value === null || brightnessInFlightRef.current) return

    brightnessTargetRef.current = null
    brightnessInFlightRef.current = true
    void runCommand(setBrightness(value), false).finally(() => {
      brightnessInFlightRef.current = false
      if (brightnessTargetRef.current !== null) {
        brightnessTimerRef.current = window.setTimeout(() => {
          brightnessTimerRef.current = null
          flushBrightness()
        }, 25)
      }
    })
  }

  const queueBrightness = (value: number) => {
    setLocalSnapshot('brightness', value)
    brightnessTargetRef.current = value
    if (brightnessTimerRef.current !== null) {
      window.clearTimeout(brightnessTimerRef.current)
    }
    if (!brightnessInFlightRef.current) {
      brightnessTimerRef.current = window.setTimeout(() => {
        brightnessTimerRef.current = null
        flushBrightness()
      }, 25)
    }
  }

  const activeAudioOutput = snapshot.audioOutputs.find(
    (device) => device.id === snapshot.audioOutputId,
  )
  const mediaDuration = Math.max(0, snapshot.media.durationSeconds)
  const displayedMediaPosition = Math.min(mediaDuration, Math.max(0, mediaPosition))
  const mediaProgressPercent = mediaDuration > 0
    ? (displayedMediaPosition / mediaDuration) * 100
    : 0
  const style = { '--sd-bg-active': overlaySettings.accentColor } as CSSProperties

  const completeOnboarding = async (disableGameBar: boolean) => {
    try {
      const disabled = disableGameBar ? await configureGameBar(true) : false
      setOverlaySettings((current) => ({
        ...current,
        onboardingComplete: true,
        gameBarGuideDisabled: disabled,
      }))
    } catch (cause) {
      setError(String(cause))
    }
  }

  return (
    <main className="app-wrapper" style={style}>
      <div className="app-container">
        <button
          type="button"
          className={`desktop-backdrop ${overlaySettings.backgroundDim ? 'dimmed' : ''}`}
          data-motion={motionState}
          style={{ '--dim-opacity': overlaySettings.dimAmount / 100 } as CSSProperties}
          aria-label="Close Quickbar"
          onClick={() => overlaySettings.autoDismiss && closeMenu()}
        />

        <section
          className={`overlay-menu ${overlaySettings.menuPosition}`}
          data-motion={motionState}
          onTransitionEnd={handlePanelTransitionEnd}
          style={{
            backgroundColor: `rgba(36, 38, 43, ${overlaySettings.menuOpacity / 100})`,
            backdropFilter: overlaySettings.menuOpacity < 100 ? 'blur(24px) saturate(140%)' : 'none',
            WebkitBackdropFilter: overlaySettings.menuOpacity < 100 ? 'blur(24px) saturate(140%)' : 'none',
          }}
        >
          <nav
            className={`qam-sidebar tabs-${overlaySettings.categoryTabsPosition} system-tab-${overlaySettings.systemTabPosition}`}
            aria-label="Quickbar sections"
          >
            <div className="qam-category-tabs">
              <button
                type="button"
                className={`qam-tab ${activeTab === 'notifications' ? 'active' : ''}`}
                onClick={() => selectTab('notifications')}
                data-focusable
                title="Notifications"
              >
                <Bell size={25} />
              </button>
              <button
                type="button"
                className={`qam-tab ${activeTab === 'quick' ? 'active' : ''}`}
                onClick={() => selectTab('quick')}
                data-focusable
                title="Quick Settings"
              >
                <SlidersHorizontal size={25} />
              </button>
              <button
                type="button"
                className={`qam-tab ${activeTab === 'performance' ? 'active' : ''}`}
                onClick={() => selectTab('performance')}
                data-focusable
                title="Performance"
              >
                <Gauge size={25} />
              </button>
              <button
                type="button"
                className={`qam-tab ${activeTab === 'media' ? 'active' : ''}`}
                onClick={() => selectTab('media')}
                data-focusable
                title="Media"
              >
                <Music2 size={25} />
              </button>
              {overlaySettings.systemTabPosition === 'grouped' && (
                <button
                  type="button"
                  className={`qam-tab system-power-tab ${activeTab === 'system' ? 'active' : ''}`}
                  onClick={() => selectTab('system')}
                  data-focusable
                  title="System Power"
                >
                  <Power size={25} />
                </button>
              )}
            </div>
            <div className="qam-sidebar-footer">
              <div className="sidebar-divider" />
              {overlaySettings.systemTabPosition === 'above-settings' && (
                <button
                  type="button"
                  className={`qam-tab footer-tab system-power-tab ${activeTab === 'system' ? 'active' : ''}`}
                  onClick={() => selectTab('system')}
                  data-focusable
                  title="System Power"
                >
                  <Power size={25} />
                </button>
              )}
              <button
                type="button"
                className={`qam-tab settings-tab ${activeTab === 'settings' ? 'active' : ''}`}
                onClick={() => selectTab('settings')}
                data-focusable
                title="Quickbar Settings"
              >
                <Settings size={25} />
              </button>
              {overlaySettings.systemTabPosition === 'below-settings' && (
                <button
                  type="button"
                  className={`qam-tab footer-tab system-power-tab ${activeTab === 'system' ? 'active' : ''}`}
                  onClick={() => selectTab('system')}
                  data-focusable
                  title="System Power"
                >
                  <Power size={25} />
                </button>
              )}
            </div>
          </nav>

          <div className="qam-content" ref={contentRef}>
            <header className="qam-header-container">
              <h1 className="qam-header">{TAB_LABELS[activeTab]}</h1>
              <div className="qam-battery">
                {snapshot.controllerConnected && <Gamepad2 size={18} color="var(--sd-bg-active)" />}
                {snapshot.batteryPercent !== null && (
                  <>
                    <BatteryLevelIcon
                      percentage={snapshot.batteryPercent}
                      pluggedIn={snapshot.powerSource === 'ac'}
                      size={20}
                    />
                    <span>{Math.round(snapshot.batteryPercent)}%</span>
                  </>
                )}
              </div>
            </header>

            {activeTab === 'quick' && (
              <>
                <section className="qam-section">
                  <div className="sd-toggles-grid">
                    <div className={`sd-pill-split ${snapshot.wifiEnabled ? 'active' : ''} ${!snapshot.capabilities.wifi ? 'disabled' : ''}`}>
                      <button
                        type="button"
                        className="sd-pill-split-left"
                        disabled={!snapshot.capabilities.wifi}
                        data-focusable
                        onClick={() => {
                          const enabled = !snapshot.wifiEnabled
                          setLocalSnapshot('wifiEnabled', enabled)
                          setLocalSnapshot(
                            'airplaneModeEnabled',
                            !enabled && !snapshot.bluetoothEnabled,
                          )
                          void runCommand(setRadioEnabled('wifi', enabled))
                        }}
                      >
                        <Wifi size={18} /> Wi-Fi
                      </button>
                      <span className="sd-pill-split-divider" />
                      <button
                        type="button"
                        className="sd-pill-split-right"
                        data-focusable
                        aria-label="Show Wi-Fi networks"
                        aria-expanded={wifiPickerOpen}
                        onClick={() => {
                          const open = !wifiPickerOpen
                          setWifiPickerOpen(open)
                          setBluetoothPickerOpen(false)
                          if (open) void loadWifiNetworks(true)
                        }}
                      >
                        <ChevronRight className={wifiPickerOpen ? 'picker-chevron open' : 'picker-chevron'} size={18} />
                      </button>
                    </div>

                    <div className={`sd-pill-split ${snapshot.bluetoothEnabled ? 'active' : ''} ${!snapshot.capabilities.bluetooth ? 'disabled' : ''}`}>
                      <button
                        type="button"
                        className="sd-pill-split-left"
                        disabled={!snapshot.capabilities.bluetooth}
                        data-focusable
                        onClick={() => {
                          const enabled = !snapshot.bluetoothEnabled
                          setLocalSnapshot('bluetoothEnabled', enabled)
                          setLocalSnapshot(
                            'airplaneModeEnabled',
                            !enabled && !snapshot.wifiEnabled,
                          )
                          void runCommand(setRadioEnabled('bluetooth', enabled))
                        }}
                      >
                        <Bluetooth size={18} /> Bluetooth
                      </button>
                      <span className="sd-pill-split-divider" />
                      <button
                        type="button"
                        className="sd-pill-split-right"
                        data-focusable
                        aria-label="Show paired Bluetooth devices"
                        aria-expanded={bluetoothPickerOpen}
                        onClick={() => {
                          const open = !bluetoothPickerOpen
                          setBluetoothPickerOpen(open)
                          setWifiPickerOpen(false)
                          if (open) void loadBluetoothDevices()
                        }}
                      >
                        <ChevronRight className={bluetoothPickerOpen ? 'picker-chevron open' : 'picker-chevron'} size={18} />
                      </button>
                    </div>

                    <button
                      type="button"
                      className={`sd-pill ${snapshot.airplaneModeEnabled ? 'active' : ''}`}
                      disabled={!snapshot.capabilities.wifi && !snapshot.capabilities.bluetooth}
                      data-focusable
                      onClick={() => {
                        const enabled = !snapshot.airplaneModeEnabled
                        setLocalSnapshot('airplaneModeEnabled', enabled)
                        setLocalSnapshot(
                          'wifiEnabled',
                          !enabled && snapshot.capabilities.wifi,
                        )
                        setLocalSnapshot(
                          'bluetoothEnabled',
                          !enabled && snapshot.capabilities.bluetooth,
                        )
                        void runCommand(setAirplaneMode(enabled))
                      }}
                    >
                      <Plane size={18} />
                      Airplane Mode
                    </button>

                    <button
                      type="button"
                      className={`sd-pill ${snapshot.microphoneMuted ? 'active danger' : ''}`}
                      disabled={!snapshot.capabilities.microphone}
                      data-focusable
                      aria-label={snapshot.microphoneMuted ? 'Unmute microphone' : 'Mute microphone'}
                      aria-pressed={snapshot.microphoneMuted}
                      onClick={() => {
                        const muted = !snapshot.microphoneMuted
                        setLocalSnapshot('microphoneMuted', muted)
                        void runCommand(setMicrophoneMute(muted))
                      }}
                    >
                      {snapshot.microphoneMuted ? <MicOff size={18} /> : <Mic size={18} />}
                      Microphone
                    </button>
                  </div>

                  {wifiPickerOpen && (
                    <div className="connectivity-picker">
                      <div className="picker-header">
                        <span><Wifi size={18} /> Wi-Fi Networks</span>
                        <span className="picker-actions">
                          <button
                            type="button"
                            data-focusable
                            aria-label="Scan for Wi-Fi networks"
                            title="Refresh"
                            onClick={() => void loadWifiNetworks(true)}
                          >
                            <RefreshCw className={connectivityLoading === 'wifi' ? 'spin' : ''} size={17} />
                          </button>
                          <button
                            type="button"
                            data-focusable
                            aria-label="Open Windows Wi-Fi settings"
                            title="Windows Wi-Fi settings"
                            onClick={() => void runCommand(openWindowsSettings('wifi'), false)}
                          >
                            <Settings size={17} />
                          </button>
                        </span>
                      </div>
                      <div className="connectivity-list">
                        {connectivityLoading === 'wifi' && wifiNetworks.length === 0 && (
                          <div className="picker-empty">Scanning for networks...</div>
                        )}
                        {connectivityLoading !== 'wifi' && wifiNetworks.length === 0 && (
                          <div className="picker-empty">No Wi-Fi networks found.</div>
                        )}
                        {wifiNetworks.map((network) => (
                          <button
                            type="button"
                            key={network.ssid}
                            className={`connectivity-device ${network.connected ? 'selected' : ''}`}
                            disabled={connectivityLoading === 'wifi' || (!network.connectable && !network.connected)}
                            data-focusable
                            onClick={() => void runWifiAction(network)}
                          >
                            <span className="connectivity-device-icon">
                              {network.connected ? <Check size={18} /> : <Wifi size={18} />}
                            </span>
                            <span className="connectivity-device-copy">
                              <strong>{network.ssid}</strong>
                              <small>
                                {network.connected
                                  ? 'Connected'
                                  : network.saved
                                    ? `Saved / ${network.secured ? 'Secured' : 'Open'}`
                                    : `${network.secured ? 'Secured' : 'Open'} / Windows setup required`}
                              </small>
                            </span>
                            <span className="signal-value">{network.signalQuality}%</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {bluetoothPickerOpen && (
                    <div className="connectivity-picker">
                      <div className="picker-header">
                        <span><Bluetooth size={18} /> Paired Devices</span>
                        <span className="picker-actions">
                          <button
                            type="button"
                            data-focusable
                            aria-label="Refresh paired Bluetooth devices"
                            title="Refresh"
                            onClick={() => void loadBluetoothDevices()}
                          >
                            <RefreshCw className={connectivityLoading === 'bluetooth' ? 'spin' : ''} size={17} />
                          </button>
                          <button
                            type="button"
                            data-focusable
                            aria-label="Pair a Bluetooth device"
                            title="Pair new device"
                            onClick={() => void runCommand(openWindowsSettings('bluetooth'), false)}
                          >
                            <Settings size={17} />
                          </button>
                        </span>
                      </div>
                      <div className="connectivity-list">
                        {connectivityLoading === 'bluetooth' && bluetoothDevices.length === 0 && (
                          <div className="picker-empty">Loading paired devices...</div>
                        )}
                        {connectivityLoading !== 'bluetooth' && bluetoothDevices.length === 0 && (
                          <div className="picker-empty">No paired Bluetooth devices found.</div>
                        )}
                        {bluetoothDevices.map((device) => (
                          <button
                            type="button"
                            key={device.id}
                            className={`connectivity-device ${device.connected ? 'selected' : ''}`}
                            data-focusable
                            onClick={() => void runCommand(openWindowsSettings('bluetooth'), false)}
                          >
                            <span className="connectivity-device-icon"><Bluetooth size={18} /></span>
                            <span className="connectivity-device-copy">
                              <strong>{device.name}</strong>
                              <small>
                                {device.connected ? 'Connected' : 'Paired'}
                                {device.lowEnergy ? ' / Low Energy' : ''}
                              </small>
                            </span>
                            {device.connected && <span className="active-dot" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </section>

                <section className="qam-section">
                  <SliderRow
                    icon={<Monitor size={20} />}
                    label="Display brightness"
                    value={snapshot.brightness ?? 0}
                    step={2}
                    disabled={!snapshot.capabilities.brightness || snapshot.brightness === null}
                    onChange={queueBrightness}
                  />
                  <SliderRow
                    icon={snapshot.muted || snapshot.volume <= 0
                      ? <VolumeX size={20} />
                      : <Volume2 size={20} />}
                    label="Master volume"
                    value={snapshot.volume}
                    step={2}
                    disabled={!snapshot.capabilities.audio}
                    iconButtonLabel={snapshot.muted ? 'Unmute system audio' : 'Mute system audio'}
                    iconPressed={snapshot.muted}
                    onIconClick={() => {
                      const muted = !snapshot.muted
                      setLocalSnapshot('muted', muted)
                      void runCommand(setMasterMute(muted), false)
                    }}
                    onChange={(value) => {
                      volumePendingUntilRef.current = performance.now() + 750
                      setLocalSnapshot('volume', value)
                      const tasks: Promise<unknown>[] = [setMasterVolume(value)]
                      if (snapshot.muted && value > 0) {
                        setLocalSnapshot('muted', false)
                        tasks.push(setMasterMute(false))
                      }
                      void runCommand(Promise.all(tasks), false)
                    }}
                  />
                  <div className="audio-output-picker">
                      <button
                        type="button"
                        className={`sd-list-item audio-output-trigger ${audioPickerOpen ? 'selected' : ''}`}
                        disabled={!snapshot.capabilities.audio}
                        data-focusable
                        aria-expanded={audioPickerOpen}
                        onClick={() => {
                          if (snapshot.audioOutputs.length === 0) {
                            void runCommand(openWindowsSettings('sound'), false)
                            return
                          }
                          setAudioPickerOpen((open) => !open)
                        }}
                      >
                        <span className="sd-list-left">
                          <span className="sd-list-icon"><Volume2 size={20} /></span>
                          <span>
                            <span className="sd-list-title">
                              {activeAudioOutput?.name || 'Choose audio output'}
                            </span>
                            <span className="sd-list-subtitle">
                              {snapshot.audioOutputs.length > 0
                                ? `${snapshot.audioOutputs.length} output${snapshot.audioOutputs.length === 1 ? '' : 's'} available`
                                : 'Open Windows Sound settings'}
                            </span>
                          </span>
                        </span>
                        <ChevronRight
                          size={18}
                          className={audioPickerOpen ? 'audio-picker-chevron open' : 'audio-picker-chevron'}
                        />
                      </button>
                    {audioPickerOpen && (
                      <div className="audio-output-options">
                        {snapshot.audioOutputs.map((device) => (
                          <button
                            type="button"
                            key={device.id}
                            className={`audio-output-option ${device.id === snapshot.audioOutputId ? 'selected' : ''}`}
                            data-focusable
                            aria-pressed={device.id === snapshot.audioOutputId}
                            onClick={() => {
                              setAudioPickerOpen(false)
                              setLocalSnapshot('audioOutputId', device.id)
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
            )}

            {activeTab === 'performance' && (
              <>
                <section className="qam-section">
                  <h2 className="qam-section-title">Power Mode</h2>
                  <div className="power-preference-list">
                    {([
                      { source: 'ac' as const, title: 'Plugged In', icon: <PlugZap size={19} />, value: snapshot.acPowerMode },
                      { source: 'battery' as const, title: 'On Battery', icon: <Battery size={19} />, value: snapshot.dcPowerMode },
                    ]).map(({ source, title, icon, value }) => (
                      <div
                        key={source}
                        className={`power-source-block ${snapshot.powerSource === source ? 'active-source' : ''}`}
                      >
                        <div className="power-source-heading">
                          <span>{icon}{title}</span>
                          {snapshot.powerSource === source && <small>Active</small>}
                        </div>
                        <div className="power-mode-segmented">
                          {(Object.keys(POWER_LABELS) as PowerMode[]).map((mode) => (
                            <button
                              type="button"
                              key={mode}
                              className={value === mode ? 'active' : ''}
                              disabled={
                                !snapshot.capabilities.powerModes ||
                                (source === 'battery' && !snapshot.capabilities.battery)
                              }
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
                    {snapshot.capabilities.battery ? (
                      <div className="battery-summary">
                        <span className="battery-summary-icon">
                          <BatteryLevelIcon
                            percentage={snapshot.batteryPercent}
                            pluggedIn={snapshot.powerSource === 'ac'}
                            size={26}
                          />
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
                    {snapshot.capabilities.energySaver && (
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
                          onChange={() => {
                            void runCommand(
                              setEnergySaverAlwaysOn(!snapshot.energySaverAlwaysOn),
                            )
                          }}
                        />
                      </div>
                    )}
                  </div>
                </section>

                <section className="qam-section">
                  <h2 className="qam-section-title">Live Telemetry</h2>
                  <div className="telemetry-grid">
                    <TelemetryMeter label="CPU" value={snapshot.telemetry.cpuPercent} />
                    <TelemetryMeter label="GPU" value={snapshot.telemetry.gpuPercent} />
                    <TelemetryMeter
                      label="RAM"
                      value={snapshot.telemetry.memoryPercent}
                      detail={`${snapshot.telemetry.memoryUsedGb.toFixed(1)} / ${snapshot.telemetry.memoryTotalGb.toFixed(1)} GB`}
                    />
                  </div>
                </section>

              </>
            )}

            {activeTab === 'media' && (
              <section className="qam-section media-section">
                <h2 className="qam-section-title">Currently Playing</h2>
                <div className="media-now-playing">
                  <div className="media-art">
                    {snapshot.media.thumbnailDataUrl
                      ? <img src={snapshot.media.thumbnailDataUrl} alt="" />
                      : <Music size={40} />}
                  </div>
                  <div className="media-copy">
                    {snapshot.media.available && snapshot.media.applicationName && (
                      <small className="media-app-name">{snapshot.media.applicationName}</small>
                    )}
                    <strong>
                      {snapshot.media.available
                        ? snapshot.media.title || 'Untitled media'
                        : 'Nothing playing'}
                    </strong>
                    <span>
                      {snapshot.media.available
                        ? snapshot.media.artist || 'Unknown artist'
                        : 'Open a media application'}
                    </span>
                    {snapshot.media.available && snapshot.media.album && (
                      <small>{snapshot.media.album}</small>
                    )}
                  </div>
                </div>

                <div className="media-progress">
                  <span>{formatTime(displayedMediaPosition)}</span>
                  <input
                    type="range"
                    className="media-seek"
                    aria-label="Media position"
                    min={0}
                    max={mediaDuration || 1}
                    step={1}
                    data-controller-step={5}
                    value={displayedMediaPosition}
                    disabled={!snapshot.media.canSeek || mediaDuration <= 0}
                    data-focusable
                    onChange={(event) => queueMediaSeek(Number(event.target.value))}
                    style={{
                      background: `linear-gradient(to right, var(--sd-bg-active) ${mediaProgressPercent}%, #3f444c ${mediaProgressPercent}%)`,
                    }}
                  />
                  <span>{formatTime(mediaDuration)}</span>
                </div>

                {snapshot.media.available && snapshot.media.statusMessage && (
                  <p className="media-status">{snapshot.media.statusMessage}</p>
                )}

                <div className="media-controls">
                  <button
                    type="button"
                    className="media-button"
                    disabled={!snapshot.media.available || !snapshot.media.canPrevious}
                    data-focusable
                    aria-label="Previous track"
                    onClick={() => void runCommand(controlMedia('previous'))}
                  >
                    <SkipBack size={20} fill="currentColor" />
                  </button>
                  <button
                    type="button"
                    className="media-button"
                    disabled={
                      !snapshot.media.available ||
                      (snapshot.media.isPlaying ? !snapshot.media.canPause : !snapshot.media.canPlay)
                    }
                    data-focusable
                    aria-label={snapshot.media.isPlaying ? 'Pause' : 'Play'}
                    onClick={() => void runCommand(controlMedia('toggle'))}
                  >
                    {snapshot.media.isPlaying
                      ? <Pause size={20} fill="currentColor" />
                      : <Play size={20} fill="currentColor" />}
                  </button>
                  <button
                    type="button"
                    className="media-button"
                    disabled={!snapshot.media.available || !snapshot.media.canNext}
                    data-focusable
                    aria-label="Next track"
                    onClick={() => void runCommand(controlMedia('next'))}
                  >
                    <SkipForward size={20} fill="currentColor" />
                  </button>
                </div>
              </section>
            )}

            {activeTab === 'system' && (
              <>
                <section className="qam-section">
                  <h2 className="qam-section-title">Session</h2>
                  <div className="system-action-grid">
                    <button
                      type="button"
                      className="system-action"
                      data-focusable
                      onClick={() => void runCommand(performSystemAction('lock'), false)}
                    >
                      <Lock size={21} />
                      <span><strong>Lock</strong><small>Lock this session</small></span>
                    </button>
                    <button
                      type="button"
                      className="system-action"
                      disabled={!snapshot.capabilities.sleep}
                      data-focusable
                      onClick={() => void runCommand(performSystemAction('sleep'), false)}
                    >
                      <Moon size={21} />
                      <span><strong>Sleep</strong><small>Suspend to memory</small></span>
                    </button>
                    <button
                      type="button"
                      className="system-action"
                      disabled={!snapshot.capabilities.hibernate}
                      data-focusable
                      onClick={() => void runCommand(performSystemAction('hibernate'), false)}
                    >
                      <Battery size={21} />
                      <span><strong>Hibernate</strong><small>Save session to disk</small></span>
                    </button>
                    <button
                      type="button"
                      className="system-action"
                      data-focusable
                      onClick={() => void runCommand(openOnscreenKeyboard(), false)}
                    >
                      <Keyboard size={21} />
                      <span><strong>Keyboard</strong><small>Open Windows OSK</small></span>
                    </button>
                  </div>
                </section>

                <section className="qam-section">
                  <h2 className="qam-section-title">Power</h2>
                  <div className="system-action-grid destructive-actions">
                    {([
                      { action: 'restart' as const, title: 'Restart', detail: 'Hold to restart Windows', icon: <RotateCw size={21} /> },
                      { action: 'shutdown' as const, title: 'Shut Down', detail: 'Hold to power off', icon: <Power size={21} /> },
                    ]).map(({ action, title, detail, icon }) => (
                      <button
                        type="button"
                        key={action}
                        className={`system-action destructive ${systemHoldAction === action ? 'confirming' : ''}`}
                        data-focusable
                        data-hold-confirm="true"
                        onClick={(event) => event.preventDefault()}
                        onPointerDown={() => startSystemHold(action)}
                        onPointerUp={cancelSystemHold}
                        onPointerCancel={cancelSystemHold}
                        onPointerLeave={cancelSystemHold}
                        onKeyDown={(event) => {
                          if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
                            event.preventDefault()
                            startSystemHold(action)
                          }
                        }}
                        onKeyUp={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') cancelSystemHold()
                        }}
                      >
                        {icon}
                        <span>
                          <strong>{systemHoldAction === action ? 'Keep Holding' : title}</strong>
                          <small>{detail}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}

            {activeTab === 'notifications' && (
              <section className="qam-section notifications-section">
                <div className="section-toolbar">
                  <span className="notification-access">
                    <Bell size={18} />
                    {notificationFeed.access === 'allowed' ? 'Windows Notifications' : 'Notification Access'}
                  </span>
                  <span className="picker-actions">
                    <button
                      type="button"
                      data-focusable
                      aria-label="Refresh notifications"
                      title="Refresh"
                      onClick={() => void loadNotificationFeed(false)}
                    >
                      <RefreshCw className={notificationsLoading ? 'spin' : ''} size={17} />
                    </button>
                    {notificationFeed.access === 'allowed' && notificationFeed.items.length > 0 && (
                      <button
                        type="button"
                        data-focusable
                        aria-label="Clear all notifications"
                        title="Clear all"
                        onClick={() => {
                          void clearNotifications()
                            .then(() => setNotificationFeed((current) => ({ ...current, items: [] })))
                            .catch((cause) => setError(String(cause)))
                        }}
                      >
                        <Trash2 size={17} />
                      </button>
                    )}
                  </span>
                </div>

                {notificationFeed.access === 'allowed' ? (
                  <div className="notification-list">
                    {notificationFeed.items.length === 0 && (
                      <div className="inline-unavailable notification-empty">
                        <Bell size={24} />
                        <span>
                          <strong>You're all caught up</strong>
                          <small>{notificationFeed.statusMessage || 'No current Windows notifications.'}</small>
                        </span>
                      </div>
                    )}
                    {notificationFeed.items.map((item) => (
                      <article
                        className="notification-item"
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        data-focusable
                        aria-label={`Open ${item.appName}`}
                        onClick={() => {
                          void launchNotificationApp(item.id)
                            .then(closeMenu)
                            .catch((cause) => setError(String(cause)))
                        }}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault()
                            event.currentTarget.click()
                          }
                        }}
                      >
                        <div className="notification-heading">
                          <span>{item.appName}</span>
                          <time>{formatNotificationTime(item.createdAt)}</time>
                        </div>
                        <strong>{item.title}</strong>
                        {item.body && <p>{item.body}</p>}
                        <button
                          type="button"
                          className="notification-dismiss"
                          data-focusable
                          aria-label={`Dismiss notification from ${item.appName}`}
                          title="Dismiss"
                          onClick={(event) => {
                            event.stopPropagation()
                            void dismissNotification(item.id)
                              .then(() => setNotificationFeed((current) => ({
                                ...current,
                                items: current.items.filter((entry) => entry.id !== item.id),
                              })))
                              .catch((cause) => setError(String(cause)))
                          }}
                        >
                          <X size={16} />
                        </button>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="notification-permission">
                    {notificationFeed.access === 'denied' || notificationFeed.access === 'package-required'
                      ? <CircleAlert size={32} />
                      : <Bell size={32} />}
                    <strong>
                      {notificationFeed.access === 'package-required'
                        ? 'Packaged build required'
                        : notificationFeed.access === 'denied'
                          ? 'Notification access denied'
                          : 'Allow notification access'}
                    </strong>
                    <span>
                      {notificationFeed.statusMessage ||
                        'Quickbar needs Windows permission to read the notification feed.'}
                    </span>
                    {notificationFeed.access === 'unspecified' ? (
                      <button
                        type="button"
                        className="primary-action"
                        data-focusable
                        onClick={() => void loadNotificationFeed(true)}
                      >
                        Allow Access
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="secondary-action"
                        data-focusable
                        onClick={() => void runCommand(openWindowsSettings('notifications'), false)}
                      >
                        <Settings size={17} /> Windows Settings
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {activeTab === 'settings' && (
              <section className="qam-section">
                <SettingToggle
                  title="Background Dim"
                  subtitle="Darken the game behind Quickbar"
                  checked={overlaySettings.backgroundDim}
                  onChange={() => updateSettings('backgroundDim', !overlaySettings.backgroundDim)}
                />
                <SliderRow
                  icon={<Monitor size={20} />}
                  label="Background dim amount"
                  value={overlaySettings.dimAmount}
                  step={5}
                  disabled={!overlaySettings.backgroundDim}
                  onChange={(value) => updateSettings('dimAmount', value)}
                />
                <SliderRow
                  icon={<Activity size={20} />}
                  label="Menu opacity"
                  min={20}
                  max={100}
                  step={5}
                  value={overlaySettings.menuOpacity}
                  onChange={(value) => updateSettings('menuOpacity', value)}
                />
                <SettingToggle
                  title="Auto-Dismiss"
                  subtitle="Click outside the panel to close"
                  checked={overlaySettings.autoDismiss}
                  onChange={() => updateSettings('autoDismiss', !overlaySettings.autoDismiss)}
                />
                <SettingToggle
                  title="Start at Login"
                  subtitle="Keep GUIDE detection ready after sign-in"
                  checked={overlaySettings.startAtLogin}
                  onChange={() => updateSettings('startAtLogin', !overlaySettings.startAtLogin)}
                />
                <SettingToggle
                  title="Reserve GUIDE for Quickbar"
                  subtitle={overlaySettings.gameBarGuideDisabled ? 'Xbox Game Bar GUIDE binding disabled' : 'Xbox Game Bar may also open'}
                  checked={overlaySettings.gameBarGuideDisabled}
                  onChange={() => {
                    const disable = !overlaySettings.gameBarGuideDisabled
                    void configureGameBar(disable)
                      .then((changed) => updateSettings('gameBarGuideDisabled', changed))
                      .catch((cause) => setError(String(cause)))
                  }}
                />

                <div className="sd-list-item setting-block">
                  <div className="setting-heading">
                    <span className="sd-list-title">Menu Position</span>
                    <div className="segmented">
                      {(['left', 'right'] as const).map((position) => (
                        <button
                          type="button"
                          key={position}
                          className={overlaySettings.menuPosition === position ? 'active' : ''}
                          data-focusable
                          onClick={() => updateSettings('menuPosition', position)}
                        >
                          {position}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="sd-list-item setting-block">
                  <div className="setting-heading category-tabs-setting">
                    <span className="sd-list-title">Category Tabs</span>
                    <div className="segmented">
                      {CATEGORY_TAB_POSITIONS.map(({ value, label }) => (
                        <button
                          type="button"
                          key={value}
                          className={overlaySettings.categoryTabsPosition === value ? 'active' : ''}
                          data-focusable
                          onClick={() => updateSettings('categoryTabsPosition', value)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="sd-list-item setting-block">
                  <div className="setting-heading category-tabs-setting">
                    <span className="sd-list-title">System Power Tab</span>
                    <div className="segmented system-tab-position-setting">
                      {SYSTEM_TAB_POSITIONS.map(({ value, label }) => (
                        <button
                          type="button"
                          key={value}
                          className={overlaySettings.systemTabPosition === value ? 'active' : ''}
                          data-focusable
                          onClick={() => updateSystemTabPosition(value)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="sd-list-item setting-block">
                  <div className="setting-heading">
                    <span>
                      <span className="sd-list-title">GUIDE Activation</span>
                      <span className="sd-list-subtitle">Choose press or hold to toggle Quickbar</span>
                    </span>
                    <div className="segmented">
                      {(['press', 'hold'] as const).map((mode) => (
                        <button
                          type="button"
                          key={mode}
                          className={overlaySettings.guideActivationMode === mode ? 'active' : ''}
                          data-focusable
                          onClick={() => updateSettings('guideActivationMode', mode)}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div
                  className={`sd-list-item setting-block guide-hold-setting ${overlaySettings.guideActivationMode === 'press' ? 'disabled' : ''}`}
                >
                  <div className="setting-heading">
                    <span>
                      <span className="sd-list-title">GUIDE Hold</span>
                      <span className="sd-list-subtitle">
                        {overlaySettings.guideActivationMode === 'press'
                          ? 'Available when GUIDE Activation is set to Hold'
                          : 'Hold to toggle Quickbar'}
                      </span>
                    </span>
                    <strong>{overlaySettings.guideHoldMs} ms</strong>
                  </div>
                  <SliderRow
                    icon={<Gamepad2 size={20} />}
                    label="Guide hold duration"
                    min={50}
                    max={1000}
                    step={50}
                    value={overlaySettings.guideHoldMs}
                    disabled={overlaySettings.guideActivationMode === 'press'}
                    onChange={(value) => updateSettings('guideHoldMs', value)}
                  />
                </div>

                <div className="sd-list-item setting-block">
                  <span className="sd-list-title">Accent Color</span>
                  <div className="color-swatches">
                    {['#1a9fff', '#4ade80', '#e7a438', '#ef4444', '#e8e8e8'].map((color) => (
                      <button
                        type="button"
                        key={color}
                        className={overlaySettings.accentColor === color ? 'selected' : ''}
                        style={{ backgroundColor: color }}
                        aria-label={`Use ${color} accent`}
                        data-focusable
                        onClick={() => updateSettings('accentColor', color)}
                      />
                    ))}
                  </div>
                </div>

                <div className="settings-actions">
                  <button
                    type="button"
                    className="secondary-action"
                    data-focusable
                    onClick={() => void resetSettings()}
                  >
                    <RotateCcw size={18} /> Reset Defaults
                  </button>
                  <button
                    type="button"
                    className="danger-action"
                    data-focusable
                    onClick={() => void exitApplication()}
                  >
                    <Power size={18} /> Exit Quickbar
                  </button>
                </div>
              </section>
            )}
          </div>
        </section>

        {!overlaySettings.onboardingComplete && settingsReady && (
          <div className="modal-backdrop">
            <section className="onboarding-dialog" role="dialog" aria-modal="true">
              <Gamepad2 size={34} color="var(--sd-bg-active)" />
              <h2>Use GUIDE for Quickbar Horizon</h2>
              <p>Quickbar can disable only Xbox Game Bar's controller launch binding. Game Bar stays installed and its keyboard shortcut is unchanged.</p>
              <div className="dialog-actions">
                <button
                  type="button"
                  className="secondary-action"
                  data-focusable
                  onClick={() => void completeOnboarding(false)}
                >
                  Not Now
                </button>
                <button
                  type="button"
                  className="primary-action"
                  data-focusable
                  onClick={() => void completeOnboarding(true)}
                >
                  Enable Quickbar GUIDE
                </button>
              </div>
            </section>
          </div>
        )}

        {error && (
          <button type="button" className="error-toast" onClick={() => setError(null)}>
            {error}
          </button>
        )}
      </div>
    </main>
  )
}

function TelemetryMeter({
  label,
  value,
  detail,
}: {
  label: string
  value: number | null
  detail?: string
}) {
  const safe = Math.max(0, Math.min(100, value ?? 0))
  return (
    <div className="telemetry-row">
      <div className="telemetry-label">
        <strong>{label}</strong>
        <span>{value === null ? 'N/A' : detail ?? `${Math.round(value)}%`}</span>
      </div>
      <div className="telemetry-track"><span style={{ width: `${safe}%` }} /></div>
    </div>
  )
}

function SettingToggle({
  title,
  subtitle,
  checked,
  disabled = false,
  onChange,
}: {
  title: string
  subtitle: string
  checked: boolean
  disabled?: boolean
  onChange: () => void
}) {
  return (
    <div className="sd-list-item">
      <span className="sd-list-left">
        <span>
          <span className="sd-list-title">{title}</span>
          <span className="sd-list-subtitle">{subtitle}</span>
        </span>
      </span>
      <Switch checked={checked} disabled={disabled} label={title} onChange={onChange} />
    </div>
  )
}

export default App
