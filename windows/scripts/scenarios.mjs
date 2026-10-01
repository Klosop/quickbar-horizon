// Screenshot scenarios for the Windows UI browser preview (see capture.mjs).
// Setting values use the v6 contract names; the preview harness accepts them.
//
// Actions run in order after the panel is open:
//   { click | hover | press: selector }  pointer input (press = mouse down, held)
//   { key: 'Escape' }                    keyboard input
//   { waitFor: selector }                wait until the selector matches

export const VIEWPORTS = {
  regular: { width: 1280, height: 800 },
  compact: { width: 1280, height: 640 },
  // Shortest compact-tier height; the dense tier (<= 500) gets its own set in M4.
  short: { width: 1280, height: 540 },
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
  scenario({
    name: 'states/media-populated',
    tab: 'media',
    fixture: 'populated',
    // Artwork is fetched separately from the snapshot.
    actions: [{ waitFor: '.media-art img' }],
  }),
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

  scenario({ name: 'states/hover-pill', actions: [{ hover: '.sd-toggles-grid > .sd-pill' }] }),
  scenario({
    name: 'states/hover-split-left',
    actions: [{ hover: '.sd-pill-split:nth-child(2) .sd-pill-split-left' }],
  }),
  scenario({ name: 'states/hover-slider', actions: [{ hover: '.sd-slider-container' }] }),
  scenario({ name: 'states/hover-list-item', actions: [{ hover: '.audio-output-trigger' }] }),
  scenario({ name: 'states/hover-tab', actions: [{ hover: '.qam-category-tabs .qam-tab:nth-child(3)' }] }),
  scenario({
    name: 'states/hover-power-segment',
    tab: 'performance',
    actions: [{ hover: '.power-mode-segmented button:nth-child(3)' }],
  }),
  scenario({ name: 'states/hover-action-tile', tab: 'system', actions: [{ hover: '.system-action' }] }),
  scenario({ name: 'states/hover-hold-tile', tab: 'system', actions: [{ hover: '.system-action.destructive' }] }),
  scenario({
    name: 'states/hover-notification',
    tab: 'notifications',
    fixture: 'populated',
    actions: [{ hover: '.notification-item' }],
  }),
  scenario({ name: 'states/hover-setting-row', tab: 'settings', actions: [{ hover: '.sd-list-item' }] }),
  scenario({ name: 'states/press-media-button', tab: 'media', actions: [{ press: '.media-button' }] }),
  // Controller/keyboard focus (programmatic focus counts as :focus-visible here).
  scenario({ name: 'states/focus-slider', actions: [{ focus: '.sd-slider' }] }),
  scenario({
    name: 'states/focus-seek',
    tab: 'media',
    fixture: 'populated',
    actions: [{ waitFor: '.media-art img' }, { focus: '.media-seek' }],
  }),
  scenario({
    name: 'states/guide-hold-disabled',
    tab: 'settings',
    settings: { guideActivationMode: 'press' },
    actions: [{ focus: '.color-swatches button' }],
  }),

  scenario({
    name: 'interaction/tab-click',
    actions: [{ click: '.qam-category-tabs .qam-tab:nth-child(3)' }, { waitFor: '.power-preference-list' }],
  }),
  scenario({
    name: 'interaction/toggle-dim-off',
    tab: 'settings',
    actions: [{ click: '.switch' }, { waitFor: '.desktop-backdrop:not(.dimmed)' }],
  }),
  scenario({
    name: 'interaction/escape-close',
    actions: [{ key: 'Escape' }, { waitFor: '.overlay-menu[data-motion="closed"]' }],
  }),
  scenario({
    name: 'interaction/wifi-toggle-error',
    actions: [{ click: '.sd-pill-split-left' }, { waitFor: '.error-toast' }],
  }),
  scenario({
    name: 'interaction/power-mode-error',
    tab: 'performance',
    actions: [{ click: '.power-mode-segmented button:nth-child(3)' }, { waitFor: '.error-toast' }],
  }),
  scenario({
    name: 'interaction/audio-select-error',
    actions: [
      { click: '.audio-output-trigger' },
      { click: '.audio-output-option:nth-child(2)' },
      { waitFor: '.error-toast' },
    ],
  }),
  scenario({
    name: 'interaction/reset-defaults',
    tab: 'settings',
    settings: { menuPosition: 'left', accentColor: '#ef4444' },
    actions: [{ click: '.settings-actions .secondary-action' }, { waitFor: '.overlay-menu.right' }],
  }),
  // Moving the System Power tab must stick (the reference build re-ran its init
  // effect here and could reload, and so revert, the settings).
  scenario({
    name: 'interaction/system-tab-move',
    tab: 'settings',
    actions: [
      { click: '.system-tab-position-setting button:nth-child(3)' },
      { waitFor: '.qam-sidebar.system-tab-below-settings' },
    ],
  }),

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
  ...[
    ['middle', 'grouped'],
    ['middle', 'above-settings'],
    ['bottom', 'below-settings'],
  ].map(([categoryTabsPosition, systemTabPosition]) =>
    scenario({
      name: `placement/short-${categoryTabsPosition}-${systemTabPosition}`,
      viewport: 'short',
      settings: { categoryTabsPosition, systemTabPosition },
    }),
  ),
  scenario({ name: 'placement/position-left', settings: { menuPosition: 'left' } }),

  scenario({ name: 'material/opacity-60-no-dim', settings: { menuOpacity: 60, backgroundDim: false } }),
  scenario({ name: 'material/accent-green', tab: 'settings', settings: { accentColor: '#4ade80' } }),
  scenario({ name: 'dialog/onboarding', settings: { onboardingComplete: false } }),
]
