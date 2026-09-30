import type { ControllerAction, TabId } from './types'

export type FocusDirection = 'up' | 'down' | 'left' | 'right'

export interface RectLike {
  left: number
  right: number
  top: number
  bottom: number
  width: number
  height: number
}

const selector = '[data-focusable]:not([disabled]):not([aria-disabled="true"])'

export const TAB_ORDER: readonly TabId[] = [
  'notifications',
  'quick',
  'performance',
  'media',
  'system',
  'settings',
]

export function getFocusableElements(root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((element) => {
    const style = window.getComputedStyle(element)
    return style.display !== 'none' && style.visibility !== 'hidden'
  })
}

export function cycleTab(
  current: TabId,
  direction: -1 | 1,
  order: readonly TabId[] = TAB_ORDER,
): TabId {
  const index = Math.max(0, order.indexOf(current))
  return order[(index + direction + order.length) % order.length]
}

export function steppedValue(
  value: number,
  min: number,
  max: number,
  step: number,
  direction: -1 | 1,
): number {
  const next = value + step * direction
  return Math.min(max, Math.max(min, Math.round(next * 1000) / 1000))
}

export function findSpatialIndex(
  rectangles: readonly RectLike[],
  currentIndex: number,
  direction: FocusDirection,
): number {
  if (currentIndex < 0 || currentIndex >= rectangles.length) return rectangles.length ? 0 : -1

  const current = rectangles[currentIndex]
  const currentX = current.left + current.width / 2
  const currentY = current.top + current.height / 2
  let bestIndex = -1
  let bestScore = Number.POSITIVE_INFINITY

  rectangles.forEach((candidate, index) => {
    if (index === currentIndex) return
    const candidateX = candidate.left + candidate.width / 2
    const candidateY = candidate.top + candidate.height / 2
    const deltaX = candidateX - currentX
    const deltaY = candidateY - currentY
    const horizontal = direction === 'left' || direction === 'right'
    const primary = horizontal ? Math.abs(deltaX) : Math.abs(deltaY)
    const secondary = horizontal ? Math.abs(deltaY) : Math.abs(deltaX)
    const isForward =
      direction === 'left' ? deltaX < -1
        : direction === 'right' ? deltaX > 1
          : direction === 'up' ? deltaY < -1
            : deltaY > 1

    if (!isForward) return

    const overlapsAxis = horizontal
      ? candidate.bottom > current.top && candidate.top < current.bottom
      : candidate.right > current.left && candidate.left < current.right
    const score = primary + secondary * 2 + (overlapsAxis ? 0 : 400)

    if (score < bestScore) {
      bestScore = score
      bestIndex = index
    }
  })

  return bestIndex
}

function adjustRange(input: HTMLInputElement, direction: -1 | 1): boolean {
  const min = Number(input.min || 0)
  const max = Number(input.max || 100)
  const step = Number(input.dataset.controllerStep || input.step || 1)
  const next = steppedValue(Number(input.value), min, max, step, direction)
  if (next === Number(input.value)) return true

  const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  valueSetter?.call(input, String(next))
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
  return true
}

export function moveFocus(action: ControllerAction, root: ParentNode = document): boolean {
  const elements = getFocusableElements(root)
  if (!elements.length) return false

  const currentIndex = elements.indexOf(document.activeElement as HTMLElement)
  const current = elements[Math.max(0, currentIndex)]

  if (action === 'accept') {
    current.click()
    return true
  }

  if (!['up', 'down', 'left', 'right'].includes(action)) return false
  const direction = action as FocusDirection

  if (
    current instanceof HTMLInputElement &&
    current.type === 'range' &&
    (direction === 'left' || direction === 'right')
  ) {
    return adjustRange(current, direction === 'left' ? -1 : 1)
  }

  const nextIndex = findSpatialIndex(
    elements.map((element) => element.getBoundingClientRect()),
    Math.max(0, currentIndex),
    direction,
  )
  if (nextIndex < 0) return false

  elements[nextIndex].focus()
  elements[nextIndex].scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  return true
}
