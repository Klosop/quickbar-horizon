import { useCallback, useEffect, useRef, useState } from 'react'
import { INTERACTION } from '../generated/tokens'
import { getSystemSnapshot, setBrightness } from '../native'
import { EMPTY_SNAPSHOT, type SystemSnapshot } from '../types'
import { useLatest } from './useLatest'

export type RunCommand = (task: Promise<unknown>, shouldRefresh?: boolean) => Promise<void>
export type PatchSnapshot = <K extends keyof SystemSnapshot>(key: K, value: SystemSnapshot[K]) => void

/**
 * Latest system snapshot plus optimistic local edits. Pushed snapshots never
 * overwrite a brightness or volume value the user is still dragging.
 */
export function useSystemState(reportError: (message: string) => void) {
  const [snapshot, setSnapshot] = useState<SystemSnapshot>(EMPTY_SNAPSHOT)
  const brightnessTimerRef = useRef<number | null>(null)
  const brightnessTargetRef = useRef<number | null>(null)
  const brightnessInFlightRef = useRef(false)
  const volumePendingUntilRef = useRef(0)

  const refresh = useCallback(async () => {
    try {
      setSnapshot(await getSystemSnapshot())
    } catch (cause) {
      reportError(String(cause))
    }
  }, [reportError])

  /** Awaits a command, reports failures, then re-reads state (never assume success). */
  const runCommand = useCallback<RunCommand>(async (task, shouldRefresh = true) => {
    try {
      await task
      if (shouldRefresh) await refresh()
    } catch (cause) {
      reportError(String(cause))
    }
  }, [refresh, reportError])
  const runCommandRef = useLatest(runCommand)

  const patch = useCallback<PatchSnapshot>((key, value) => {
    setSnapshot((current) => ({ ...current, [key]: value }))
  }, [])

  const applySystemState = useCallback((state: SystemSnapshot) => {
    setSnapshot((current) => {
      const brightnessPending = brightnessTargetRef.current !== null || brightnessInFlightRef.current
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

  // Brightness changes are coalesced: one request in flight, the latest value queued.
  const flushBrightness = useCallback(() => {
    const value = brightnessTargetRef.current
    if (value === null || brightnessInFlightRef.current) return

    brightnessTargetRef.current = null
    brightnessInFlightRef.current = true
    void runCommandRef.current(setBrightness(value), false).finally(() => {
      brightnessInFlightRef.current = false
      if (brightnessTargetRef.current !== null) {
        brightnessTimerRef.current = window.setTimeout(() => {
          brightnessTimerRef.current = null
          flushBrightness()
        }, INTERACTION.brightnessDebounceMs)
      }
    })
  }, [runCommandRef])

  const queueBrightness = useCallback((value: number) => {
    patch('brightness', value)
    brightnessTargetRef.current = value
    if (brightnessTimerRef.current !== null) {
      window.clearTimeout(brightnessTimerRef.current)
    }
    if (!brightnessInFlightRef.current) {
      brightnessTimerRef.current = window.setTimeout(() => {
        brightnessTimerRef.current = null
        flushBrightness()
      }, INTERACTION.brightnessDebounceMs)
    }
  }, [flushBrightness, patch])

  /** Keeps pushed snapshots from reverting the volume while it settles. */
  const holdVolume = useCallback(() => {
    volumePendingUntilRef.current = performance.now() + INTERACTION.volumeSettleMs
  }, [])

  useEffect(() => () => {
    brightnessTargetRef.current = null
    if (brightnessTimerRef.current !== null) {
      window.clearTimeout(brightnessTimerRef.current)
    }
  }, [])

  return { snapshot, setSnapshot, patch, refresh, runCommand, applySystemState, queueBrightness, holdVolume }
}

export type SystemStateApi = ReturnType<typeof useSystemState>
