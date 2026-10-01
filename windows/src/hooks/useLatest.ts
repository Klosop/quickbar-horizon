import { useLayoutEffect, useRef } from 'react'

/**
 * Ref that always holds the latest value. Lets long-lived callbacks (event
 * subscriptions, timers) call current handlers without re-subscribing.
 */
export function useLatest<T>(value: T) {
  const ref = useRef(value)
  useLayoutEffect(() => {
    ref.current = value
  })
  return ref
}
