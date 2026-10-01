import { describe, expect, it } from 'vitest'
import { SETTINGS_VERSION, tabOrder } from './generated/contract'
import { transitionMotionState } from './motion'
import { cycleTab, findSpatialIndex, steppedValue, type RectLike } from './navigation'
import { DEFAULT_SETTINGS } from './types'

const rect = (left: number, top: number, width = 10, height = 10): RectLike => ({
  left,
  right: left + width,
  top,
  bottom: top + height,
  width,
  height,
})

describe('overlay settings defaults', () => {
  it('match the shared settings contract', () => {
    expect(DEFAULT_SETTINGS.version).toBe(SETTINGS_VERSION)
    expect(DEFAULT_SETTINGS.guideActivationMode).toBe('hold')
    expect(DEFAULT_SETTINGS.guideHoldMs).toBe(250)
    expect(DEFAULT_SETTINGS.menuPosition).toBe('right')
    expect(DEFAULT_SETTINGS.categoryTabsPosition).toBe('mid-top')
    expect(DEFAULT_SETTINGS.systemTabPosition).toBe('above-settings')
    expect(DEFAULT_SETTINGS.startAtLogin).toBe(false)
  })
})

describe('overlay motion', () => {
  it('moves through open and close phases without reopening after close', () => {
    expect(transitionMotionState('closed', 'open-request')).toBe('opening')
    expect(transitionMotionState('opening', 'open-finished')).toBe('open')
    expect(transitionMotionState('open', 'close-request')).toBe('closing')
    expect(transitionMotionState('closing', 'close-finished')).toBe('closed')
  })

  it('reverses a close when an open request arrives', () => {
    expect(transitionMotionState('closing', 'open-request')).toBe('opening')
    expect(transitionMotionState('closing', 'hide-failed')).toBe('open')
  })
})

describe('controller navigation', () => {
  it('cycles tabs in both directions', () => {
    expect(cycleTab('quick', 1)).toBe('performance')
    expect(cycleTab('notifications', -1)).toBe('settings')
    expect(cycleTab('settings', 1, tabOrder('below-settings'))).toBe('system')
  })

  it('selects the nearest spatial target in the requested direction', () => {
    const rectangles = [
      rect(0, 0),
      rect(20, 0),
      rect(0, 20),
      rect(30, 30),
    ]
    expect(findSpatialIndex(rectangles, 0, 'right')).toBe(1)
    expect(findSpatialIndex(rectangles, 0, 'down')).toBe(2)
    expect(findSpatialIndex(rectangles, 0, 'left')).toBe(-1)
  })

  it('steps and clamps controller range values', () => {
    expect(steppedValue(50, 0, 100, 2, 1)).toBe(52)
    expect(steppedValue(100, 0, 100, 2, 1)).toBe(100)
    expect(steppedValue(300, 300, 1000, 50, -1)).toBe(300)
  })
})
