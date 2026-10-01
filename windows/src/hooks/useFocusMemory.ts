import { useCallback, useMemo, useRef, type RefObject } from 'react'
import type { TabId } from '../generated/contract'
import { getFocusableElements } from '../navigation'

/** Remembers the focused control per tab and restores it when the tab returns. */
export function useFocusMemory(contentRef: RefObject<HTMLElement | null>, activeTabRef: RefObject<TabId>) {
  const memoryRef = useRef<Partial<Record<TabId, number>>>({})

  const remember = useCallback(() => {
    const root = contentRef.current
    if (!root) return
    const elements = getFocusableElements(root)
    const index = elements.indexOf(document.activeElement as HTMLElement)
    if (index >= 0) {
      memoryRef.current[activeTabRef.current] = index
    }
  }, [activeTabRef, contentRef])

  const restore = useCallback(() => {
    const root = contentRef.current
    if (!root) return
    const elements = getFocusableElements(root)
    if (!elements.length) return
    const remembered = memoryRef.current[activeTabRef.current] ?? 0
    const target = elements[Math.min(remembered, elements.length - 1)]
    target.focus()
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeTabRef, contentRef])

  return useMemo(() => ({ remember, restore }), [remember, restore])
}
