import { useCallback, useEffect, useRef, useState } from 'react'
import { DEFAULT_SETTINGS, type OverlaySettings, type SystemTabPosition } from '../generated/contract'
import { INTERACTION } from '../generated/tokens'
import { configureGameBar, saveSettings } from '../native'

export type UpdateSetting = <K extends keyof OverlaySettings>(key: K, value: OverlaySettings[K]) => void

/** Overlay settings with serialized, debounced persistence to the backend. */
export function useOverlaySettings(reportError: (message: string) => void) {
  const [settings, setSettings] = useState<OverlaySettings>(DEFAULT_SETTINGS)
  const [ready, setReady] = useState(false)
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve())

  // Saves run strictly in order so an older snapshot never overwrites a newer one.
  const persist = useCallback((next: OverlaySettings) => {
    const pending = saveQueueRef.current
      .catch(() => undefined)
      .then(() => saveSettings(next))
    saveQueueRef.current = pending
    return pending
  }, [])

  useEffect(() => {
    if (!ready) return
    const timer = window.setTimeout(() => {
      void persist(settings).catch((cause) => reportError(String(cause)))
    }, INTERACTION.settingsSaveDebounceMs)
    return () => window.clearTimeout(timer)
  }, [persist, ready, reportError, settings])

  const hydrate = useCallback((loaded: OverlaySettings) => {
    setSettings(loaded)
    setReady(true)
  }, [])

  const update = useCallback<UpdateSetting>((key, value) => {
    setSettings((current) => ({ ...current, [key]: value }))
  }, [])

  /** Moves the System Power tab with a view transition and saves immediately. */
  const updateSystemTabPosition = (value: SystemTabPosition) => {
    if (value === settings.systemTabPosition) return
    const next = { ...settings, systemTabPosition: value }
    const applyPosition = () => setSettings(next)
    if (document.startViewTransition) {
      document.startViewTransition(applyPosition)
    } else {
      applyPosition()
    }
    void persist(next).catch((cause) => reportError(String(cause)))
  }

  const reset = async () => {
    try {
      if (settings.gameBarGuideDisabled) {
        await configureGameBar(false)
      }
      const defaults = { ...DEFAULT_SETTINGS, onboardingComplete: true }
      setSettings(defaults)
      await persist(defaults)
    } catch (cause) {
      reportError(String(cause))
    }
  }

  const completeOnboarding = async (reserveGuide: boolean) => {
    try {
      const disabled = reserveGuide ? await configureGameBar(true) : false
      setSettings((current) => ({
        ...current,
        onboardingComplete: true,
        gameBarGuideDisabled: disabled,
      }))
    } catch (cause) {
      reportError(String(cause))
    }
  }

  const toggleGameBarGuide = () => {
    const disable = !settings.gameBarGuideDisabled
    void configureGameBar(disable)
      .then((changed) => update('gameBarGuideDisabled', changed))
      .catch((cause) => reportError(String(cause)))
  }

  return {
    value: settings,
    ready,
    hydrate,
    update,
    updateSystemTabPosition,
    reset,
    completeOnboarding,
    toggleGameBarGuide,
  }
}

export type OverlaySettingsApi = ReturnType<typeof useOverlaySettings>
