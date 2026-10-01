import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { ErrorToast, OnboardingDialog } from './components/Dialogs'
import { Header } from './components/Header'
import { Sidebar } from './components/Sidebar'
import { cx } from './cx'
import { DEFAULT_TAB, TAB_TITLES, tabOrder, type TabId } from './generated/contract'
import { COLOR, MATERIAL } from './generated/tokens'
import { useConnectivity } from './hooks/useConnectivity'
import { useFocusMemory } from './hooks/useFocusMemory'
import { useHoldAction } from './hooks/useHoldAction'
import { useLatest } from './hooks/useLatest'
import { useMediaArtwork } from './hooks/useMediaArtwork'
import { useMediaPosition } from './hooks/useMediaPosition'
import { useNotificationFeed } from './hooks/useNotificationFeed'
import { useOverlayMotion } from './hooks/useOverlayMotion'
import { useOverlaySettings } from './hooks/useOverlaySettings'
import { useSystemState } from './hooks/useSystemState'
import {
  getSystemSnapshot,
  isOverlayVisible,
  loadSettings,
  performSystemAction,
  subscribeCloseRequest,
  subscribeController,
  subscribeOpenRequest,
  subscribeSystemState,
} from './native'
import { cycleTab, moveFocus } from './navigation'
import { previewTab } from './preview'
import { MediaTab } from './tabs/MediaTab'
import { NotificationsTab } from './tabs/NotificationsTab'
import { PerformanceTab } from './tabs/PerformanceTab'
import { QuickSettingsTab } from './tabs/QuickSettingsTab'
import { SettingsTab } from './tabs/SettingsTab'
import { SystemTab } from './tabs/SystemTab'
import type { ControllerAction, SystemPowerAction } from './types'

const INITIAL_TAB: TabId = previewTab() ?? DEFAULT_TAB

const PANEL_RGB = [1, 3, 5].map((offset) => parseInt(COLOR.bgContent.slice(offset, offset + 2), 16)).join(', ')
const PANEL_BLUR = `blur(${MATERIAL.blurRadius}px) saturate(${Math.round(MATERIAL.blurSaturation * 100)}%)`

/** Panel fill at the configured opacity; translucent panels get the frosted blur. */
function panelStyle(menuOpacity: number): CSSProperties {
  const blur = menuOpacity < 100 ? PANEL_BLUR : 'none'
  return {
    backgroundColor: `rgba(${PANEL_RGB}, ${menuOpacity / 100})`,
    backdropFilter: blur,
    WebkitBackdropFilter: blur,
  }
}

function App() {
  const [error, setError] = useState<string | null>(null)
  const reportError = useCallback((message: string) => setError(message), [])
  const [activeTab, setActiveTab] = useState<TabId>(INITIAL_TAB)
  const activeTabRef = useRef<TabId>(INITIAL_TAB)
  const contentRef = useRef<HTMLDivElement>(null)

  const system = useSystemState(reportError)
  const settings = useOverlaySettings(reportError)
  const focus = useFocusMemory(contentRef, activeTabRef)
  const motion = useOverlayMotion({ onOpened: focus.restore, onClosing: focus.remember, onError: reportError })
  const connectivity = useConnectivity({ refresh: system.refresh, runCommand: system.runCommand, reportError })
  const notifications = useNotificationFeed(reportError)
  const hold = useHoldAction<SystemPowerAction>((action) => {
    void performSystemAction(action).catch((cause) => reportError(String(cause)))
  })
  const media = useMediaPosition({
    media: system.snapshot.media,
    active: activeTab === 'media',
    setSnapshot: system.setSnapshot,
    refresh: system.refresh,
    reportError,
  })

  const selectTab = useCallback((tab: TabId) => {
    if (tab === activeTabRef.current) {
      focus.restore()
      return
    }
    focus.remember()
    activeTabRef.current = tab
    setActiveTab(tab)
  }, [focus])

  const handleControllerAction = (action: ControllerAction) => {
    const state = motion.stateRef.current
    if (action === 'cancel') {
      if (state === 'open' || state === 'opening') motion.close()
      return
    }
    if (state !== 'open') return

    if (action === 'accept-down' || action === 'accept-up') {
      const current = document.activeElement as HTMLElement | null
      if (!current) return
      // Hold-to-confirm controls receive press/release as pointer events.
      if (action === 'accept-down' && current.dataset.holdConfirm !== 'true') {
        current.click()
        return
      }
      current.dispatchEvent(new PointerEvent(action === 'accept-down' ? 'pointerdown' : 'pointerup', { bubbles: true }))
      return
    }

    if (action === 'previous-tab' || action === 'next-tab') {
      const order = tabOrder(settings.value.systemTabPosition)
      selectTab(cycleTab(activeTabRef.current, action === 'next-tab' ? 1 : -1, order))
    } else {
      moveFocus(action)
    }
  }
  const controllerRef = useLatest(handleControllerAction)

  // Load once and subscribe once. Handlers read the latest state through refs,
  // so changing settings never re-runs this (which used to reload settings).
  const { hydrate } = settings
  const { applySystemState, setSnapshot } = system
  const { open, close } = motion
  useEffect(() => {
    let disposed = false
    const cleanups: Array<() => void> = []
    const keep = (subscription: Promise<() => void>) => {
      void subscription.then((cleanup) => {
        if (disposed) cleanup()
        else cleanups.push(cleanup)
      })
    }

    void Promise.all([loadSettings(), getSystemSnapshot(), isOverlayVisible()])
      .then(([loaded, state, visible]) => {
        if (disposed) return
        hydrate(loaded)
        setSnapshot(state)
        if (visible) open()
      })
      .catch((cause) => reportError(String(cause)))

    keep(subscribeSystemState(applySystemState))
    keep(subscribeController((action) => controllerRef.current(action)))
    keep(subscribeCloseRequest(close))
    keep(subscribeOpenRequest(open))

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKeyDown)

    return () => {
      disposed = true
      cleanups.forEach((cleanup) => cleanup())
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [applySystemState, close, controllerRef, hydrate, open, reportError, setSnapshot])

  // Switching tabs closes inline pickers, cancels holds and restores focus.
  const { closePickers } = connectivity
  const { cancel: cancelHold } = hold
  const { stateRef: motionStateRef } = motion
  useEffect(() => {
    closePickers()
    cancelHold()
    contentRef.current?.scrollTo({ top: 0 })
    if (motionStateRef.current === 'open') {
      const frame = window.requestAnimationFrame(focus.restore)
      return () => window.cancelAnimationFrame(frame)
    }
  }, [activeTab, cancelHold, closePickers, focus.restore, motionStateRef])

  const { load: loadNotifications } = notifications
  useEffect(() => {
    if (activeTab === 'notifications') {
      void loadNotifications(false)
    }
  }, [activeTab, loadNotifications])

  const overlay = settings.value
  const { snapshot } = system
  const artwork = useMediaArtwork(snapshot.media.artworkKey)

  return (
    <main className="app-wrapper" style={{ '--sd-bg-active': overlay.accentColor } as CSSProperties}>
      <div className="app-container">
        <button
          type="button"
          className={cx('desktop-backdrop', overlay.backgroundDim && 'dimmed')}
          data-motion={motion.motionState}
          style={{ '--dim-opacity': overlay.dimAmount / 100 } as CSSProperties}
          aria-label="Close Quickbar"
          onClick={() => overlay.autoDismiss && motion.close()}
        />

        <section
          className={`overlay-menu ${overlay.menuPosition}`}
          data-motion={motion.motionState}
          onTransitionEnd={motion.onTransitionEnd}
          style={panelStyle(overlay.menuOpacity)}
        >
          <Sidebar
            activeTab={activeTab}
            categoryTabsPosition={overlay.categoryTabsPosition}
            systemTabPosition={overlay.systemTabPosition}
            onSelect={selectTab}
          />

          <div className="qam-content" ref={contentRef}>
            <Header
              title={TAB_TITLES[activeTab]}
              controllerConnected={snapshot.controllerConnected}
              batteryPercent={snapshot.batteryPercent}
              pluggedIn={snapshot.powerSource === 'ac'}
            />

            {activeTab === 'quick' && <QuickSettingsTab system={system} connectivity={connectivity} />}
            {activeTab === 'performance' && <PerformanceTab system={system} />}
            {activeTab === 'media' && (
              <MediaTab
                media={snapshot.media}
                artwork={artwork}
                position={media.position}
                onSeek={media.queueSeek}
                runCommand={system.runCommand}
              />
            )}
            {activeTab === 'system' && (
              <SystemTab
                capabilities={snapshot.capabilities}
                runCommand={system.runCommand}
                holding={hold.holding}
                onHoldStart={hold.start}
                onHoldEnd={hold.cancel}
              />
            )}
            {activeTab === 'notifications' && (
              <NotificationsTab
                notifications={notifications}
                runCommand={system.runCommand}
                onLaunched={motion.close}
                reportError={reportError}
              />
            )}
            {activeTab === 'settings' && <SettingsTab settings={settings} />}
          </div>
        </section>

        {!overlay.onboardingComplete && settings.ready && (
          <OnboardingDialog onChoose={(reserveGuide) => void settings.completeOnboarding(reserveGuide)} />
        )}

        {error && <ErrorToast message={error} onDismiss={() => setError(null)} />}
      </div>
    </main>
  )
}

export default App
