import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { INTERACTION } from '../generated/tokens'
import { seekMedia } from '../native'
import type { MediaState, SystemSnapshot } from '../types'

const TICK_MS = 250

interface MediaPositionOptions {
  media: MediaState
  /** The media tab is visible (the position only ticks while it is). */
  active: boolean
  setSnapshot: Dispatch<SetStateAction<SystemSnapshot>>
  refresh: () => Promise<void>
  reportError: (message: string) => void
}

/** Displayed playback position: ticks while playing, follows seeks immediately. */
export function useMediaPosition({ media, active, setSnapshot, refresh, reportError }: MediaPositionOptions) {
  const [position, setPosition] = useState(0)
  const seekTimerRef = useRef<number | null>(null)
  const seekGenerationRef = useRef(0)
  const seekPendingRef = useRef(false)

  const queueSeek = useCallback((requested: number) => {
    const duration = Math.max(0, media.durationSeconds)
    const target = Math.min(duration, Math.max(0, requested))
    const generation = seekGenerationRef.current + 1
    seekGenerationRef.current = generation
    seekPendingRef.current = true
    setPosition(target)

    if (seekTimerRef.current !== null) {
      window.clearTimeout(seekTimerRef.current)
    }
    seekTimerRef.current = window.setTimeout(() => {
      seekTimerRef.current = null
      void (async () => {
        try {
          await seekMedia(target)
          if (generation !== seekGenerationRef.current) return
          setSnapshot((current) => ({
            ...current,
            media: { ...current.media, positionSeconds: target },
          }))
        } catch (cause) {
          if (generation === seekGenerationRef.current) {
            reportError(String(cause))
          }
        } finally {
          if (generation === seekGenerationRef.current) {
            seekPendingRef.current = false
            await refresh()
          }
        }
      })()
    }, INTERACTION.seekDebounceMs)
  }, [media.durationSeconds, refresh, reportError, setSnapshot])

  useEffect(() => {
    if (seekPendingRef.current) return
    setPosition(Math.min(Math.max(0, media.durationSeconds), Math.max(0, media.positionSeconds)))
  }, [media.durationSeconds, media.positionSeconds, media.title])

  useEffect(() => {
    if (!active || !media.available || !media.isPlaying || media.durationSeconds <= 0) return

    const startedAt = performance.now()
    const initialPosition = media.positionSeconds
    const updatePosition = () => {
      if (seekPendingRef.current) return
      const elapsed = (performance.now() - startedAt) / 1000
      setPosition(Math.min(media.durationSeconds, initialPosition + elapsed))
    }
    updatePosition()
    const timer = window.setInterval(updatePosition, TICK_MS)
    return () => window.clearInterval(timer)
  }, [active, media.available, media.durationSeconds, media.isPlaying, media.positionSeconds, media.title])

  useEffect(() => () => {
    seekGenerationRef.current += 1
    if (seekTimerRef.current !== null) {
      window.clearTimeout(seekTimerRef.current)
    }
  }, [])

  return { position, queueSeek }
}
