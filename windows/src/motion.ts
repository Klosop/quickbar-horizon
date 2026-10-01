import { MOTION } from './generated/tokens'

export type OverlayMotionState = 'closed' | 'opening' | 'open' | 'closing'
export type OverlayMotionEvent =
  | 'open-request'
  | 'open-finished'
  | 'close-request'
  | 'close-finished'
  | 'hide-failed'

export const OPEN_DURATION_MS = MOTION.duration.open
export const CLOSE_DURATION_MS = MOTION.duration.close
export const CLOSE_FALLBACK_MS = MOTION.duration.closeFallback

export function transitionMotionState(
  current: OverlayMotionState,
  event: OverlayMotionEvent,
): OverlayMotionState {
  if (event === 'open-request') {
    return current === 'open' ? 'open' : 'opening'
  }
  if (event === 'open-finished') {
    return current === 'opening' ? 'open' : current
  }
  if (event === 'close-request') {
    return current === 'closed' || current === 'closing' ? current : 'closing'
  }
  if (event === 'close-finished') {
    return current === 'closing' ? 'closed' : current
  }
  if (event === 'hide-failed') {
    return current === 'closing' ? 'open' : current
  }
  return current
}
