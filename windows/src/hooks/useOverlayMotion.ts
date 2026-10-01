import { useCallback, useEffect, useRef, useState, type TransitionEvent } from 'react'
import { CLOSE_FALLBACK_MS, transitionMotionState, type OverlayMotionEvent, type OverlayMotionState } from '../motion'
import { hideOverlay } from '../native'
import { useLatest } from './useLatest'

interface OverlayMotionOptions {
  /** The panel finished sliding in. */
  onOpened: () => void
  /** A close was accepted (before the panel starts sliding out). */
  onClosing: () => void
  onError: (message: string) => void
}

/**
 * Drives the panel slide: closed → opening → open → closing → closed. The native
 * window is hidden only after the closing transform ends (or a fallback timer),
 * so the overlay never flashes back for a frame.
 */
export function useOverlayMotion(options: OverlayMotionOptions) {
  const [motionState, setMotionState] = useState<OverlayMotionState>('closed')
  const stateRef = useRef<OverlayMotionState>('closed')
  const openFrameRef = useRef<number | null>(null)
  const closeFallbackRef = useRef<number | null>(null)
  const hideInFlightRef = useRef(false)
  const callbacks = useLatest(options)

  const apply = useCallback((event: OverlayMotionEvent) => {
    const next = transitionMotionState(stateRef.current, event)
    stateRef.current = next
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

  const finishClose = useCallback(async () => {
    if (stateRef.current !== 'closing' || hideInFlightRef.current) return
    clearCloseFallback()
    hideInFlightRef.current = true
    try {
      await hideOverlay()
      apply('close-finished')
    } catch (cause) {
      apply('hide-failed')
      callbacks.current.onError(String(cause))
    } finally {
      hideInFlightRef.current = false
    }
  }, [apply, callbacks, clearCloseFallback])

  const open = useCallback(() => {
    clearCloseFallback()
    if (stateRef.current === 'open') return

    if (stateRef.current === 'closed') {
      // Start from the closed transform for one frame so the slide animates.
      clearOpenFrame()
      openFrameRef.current = window.requestAnimationFrame(() => {
        openFrameRef.current = null
        apply('open-request')
      })
      return
    }

    apply('open-request')
  }, [apply, clearCloseFallback, clearOpenFrame])

  const close = useCallback(() => {
    if (stateRef.current === 'closed' || stateRef.current === 'closing') return

    callbacks.current.onClosing()
    clearOpenFrame()
    apply('close-request')
    clearCloseFallback()
    closeFallbackRef.current = window.setTimeout(() => {
      void finishClose()
    }, CLOSE_FALLBACK_MS)
  }, [apply, callbacks, clearCloseFallback, clearOpenFrame, finishClose])

  const onTransitionEnd = useCallback((event: TransitionEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget || event.propertyName !== 'transform') return

    if (stateRef.current === 'opening') {
      apply('open-finished')
      callbacks.current.onOpened()
    } else if (stateRef.current === 'closing') {
      void finishClose()
    }
  }, [apply, callbacks, finishClose])

  useEffect(() => () => {
    clearOpenFrame()
    clearCloseFallback()
  }, [clearCloseFallback, clearOpenFrame])

  return { motionState, stateRef, open, close, onTransitionEnd }
}
