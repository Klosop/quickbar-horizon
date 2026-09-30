// Screenshot scenarios for the Windows UI browser preview (see capture.mjs).
// Setting values use the v6 contract names; the preview harness accepts them.

export const VIEWPORTS = {
  regular: { width: 1280, height: 800 },
  compact: { width: 1280, height: 640 },
  short: { width: 1280, height: 480 },
}

// Stand-in for the game behind the overlay so dim and blur are visible. Flat
// colors keep the reference PNGs small.
export const WALLPAPER_CSS = `
html {
  background: repeating-conic-gradient(#35587a 0 25%, #1f3348 0 50%) 0 0 / 160px 160px !important;
}
`

const TABS = ['notifications', 'quick', 'performance', 'media', 'system', 'settings']
const CATEGORY_POSITIONS = ['top', 'mid-top', 'middle', 'bottom']
const SYSTEM_POSITIONS = ['grouped', 'above-settings', 'below-settings']
const BASE_SETTINGS = { onboardingComplete: true }

const scenario = ({ name, viewport = 'regular', tab = 'quick', settings = {}, fixture, actions = [] }) => ({
  name,
  viewport,
  tab,
  settings: { ...BASE_SETTINGS, ...settings },
  fixture,
  actions,
})

export const SCENARIOS = [
  ...['regular', 'compact'].flatMap((viewport) =>
    TABS.map((tab) => scenario({ name: `${viewport}/${tab}`, viewport, tab })),
  ),
  ...['quick', 'settings'].map((tab) => scenario({ name: `short/${tab}`, viewport: 'short', tab })),

  scenario({ name: 'states/notifications-populated', tab: 'notifications', fixture: 'populated' }),
  scenario({ name: 'states/media-populated', tab: 'media', fixture: 'populated' }),
  scenario({
    name: 'states/wifi-picker',
    fixture: 'populated',
    actions: [{ click: '[aria-label="Show Wi-Fi networks"]' }, { waitFor: '.connectivity-device' }],
  }),
  scenario({
    name: 'states/bluetooth-picker',
    fixture: 'populated',
    actions: [{ click: '[aria-label="Show paired Bluetooth devices"]' }, { waitFor: '.connectivity-device' }],
  }),
  scenario({
    name: 'states/audio-picker',
    actions: [{ click: '.audio-output-trigger' }, { waitFor: '.audio-output-option' }],
  }),
  scenario({ name: 'states/quick-unsupported', fixture: 'unsupported' }),
  scenario({ name: 'states/performance-unsupported', tab: 'performance', fixture: 'unsupported' }),
  scenario({ name: 'states/media-unsupported', tab: 'media', fixture: 'unsupported' }),

  ...['regular', 'compact'].flatMap((viewport) =>
    CATEGORY_POSITIONS.flatMap((categoryTabsPosition) =>
      SYSTEM_POSITIONS.map((systemTabPosition) =>
        scenario({
          name: `placement/${viewport}-${categoryTabsPosition}-${systemTabPosition}`,
          viewport,
          settings: { categoryTabsPosition, systemTabPosition },
        }),
      ),
    ),
  ),
  scenario({ name: 'placement/position-left', settings: { menuPosition: 'left' } }),

  scenario({ name: 'material/opacity-60-no-dim', settings: { menuOpacity: 60, backgroundDim: false } }),
  scenario({ name: 'material/accent-green', tab: 'settings', settings: { accentColor: '#4ade80' } }),
  scenario({ name: 'dialog/onboarding', settings: { onboardingComplete: false } }),
]
