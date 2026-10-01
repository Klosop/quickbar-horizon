import { useCallback, useEffect, useRef, useState } from 'react'
import { INTERACTION } from '../generated/tokens'
import { useLatest } from './useLatest'

/** Hold-to-confirm: `onConfirm` fires only after an uninterrupted hold. */
export function useHoldAction<T extends string>(onConfirm: (action: T) => void) {
  const [holding, setHolding] = useState<T | null>(null)
  const timerRef = useRef<number | null>(null)
  const confirmRef = useLatest(onConfirm)

  const cancel = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    setHolding(null)
  }, [])

  const start = useCallback((action: T) => {
    if (timerRef.current !== null) return
    setHolding(action)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setHolding(null)
      confirmRef.current(action)
    }, INTERACTION.holdConfirmMs)
  }, [confirmRef])

  useEffect(() => () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }
  }, [])

  return { holding, start, cancel }
}
