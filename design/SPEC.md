# Quickbar Horizon — Design & Behavior Specification

Quickbar Horizon is a controller-first quick access menu (Steam Deck QAM style) for Windows handhelds/PCs and Android landscape handhelds. Each platform is a native app; the **look, layout, motion, copy and settings are shared**.

The **Windows build is the reference renderer.** When this document and the Windows build disagree about appearance, the Windows build wins and this document is corrected.

## 1. Sources of truth

| File | Owns |
| --- | --- |
| `design/tokens.json` | Colors, typography, geometry, height tiers, motion, material, interaction timings |
| `design/icons/lucide.json` | Icon geometry (Lucide, pinned version, ISC) |
| `contract/settings.json` | Every overlay setting: type, default, range/options, legacy values, labels |
| `contract/tabs.json` | Sidebar tabs: id, title, tooltip, icon, group |
| `design/screenshots/` | Reference screenshots per platform, tier and tab |

`node tools/generate.mjs` turns these into platform code (CSS/TS/TSX + Rust for Windows, Kotlin for Android). `--check` fails when generated files are stale. Never hand-edit files under `generated/`; never hard-code a value that exists in a source file.

## 2. Visual language

### Palette

Core values (full list in `tokens.json → color`):

| Token | Value | Use |
| --- | --- | --- |
| `bgSidebar` | `#1a1b1c` | Category rail, segmented-control trough |
| `bgContent` | `#24262b` | Panel |
| `bgItem` | `#32363d` | Rows, pills, controls |
| `bgItemHover` | `#3d424b` | Hover / focus / touch-pressed |
| `bgActive` | `#1a9fff` | Default accent (user-selectable) |
| `textPrimary` / `textSecondary` | `#f2f2f2` / `#a3a6aa` | Labels / supporting text |
| `focusRing` | `#ffffff` | 2px focus/hover border |
| `divider` | `rgba(255,255,255,0.05)` | Separators, slider trough |
| `track` | `#3f444c` | Inactive track, switch off, media buttons |
| `battery` | `#4ade80` | Battery glyph and charge fill |
| `danger` | `#ef4444` | Destructive actions, hold progress |

Accent-derived colors mix the accent over `bgItem` (`mix.selected` 22%, `mix.deviceSelected` 20%). Accent presets live in the settings contract.

### Typography

- **Windows:** the system UI face, Segoe UI (`"Segoe UI", system-ui, sans-serif`). The previous spec named Inter first, but Inter was never bundled, so every reference screenshot was Segoe UI; the stack now states that explicitly.
- **Android:** bundled **Selawik** (Microsoft, OFL 1.1) — an open-source face metrically compatible with Segoe UI, so line breaks and row heights match Windows.
- Sizes are CSS px on Windows and sp on Android, identical numbers (`tokens.json → text`). Uppercase headers and section titles use 0.5 letter-spacing; everything else uses none.

### Geometry

Panel 440 wide (max 65% of the display), full display height, right edge by default. Sidebar 48 wide. Primary radius 4, small radius 3; no large-radius cards. 2px borders for hover/focus. Content padding 32 horizontal. The full geometry list is `tokens.json → size`; component dimensions come only from there.

### Height tiers

Tiers compress **vertical rhythm only** — widths, type sizes, colors and radii never change. The densest tier whose `maxHeight` fits the available height applies.

| Tier | Height | Tab | Footer tab | Content padding Y | Header gap | Section gap | Toggle row |
| --- | --- | --- | --- | --- | --- | --- | --- |
| regular | > 700 | 72 | 64 | 24 | 28 | 32 | 58 |
| compact | ≤ 700 | 60 | 64 | 18 | 18 | 22 | 58 |
| dense | ≤ 500 | 52 | 48 | 12 | 12 | 16 | 48 |

`regular` and `compact` are the reference build's two layouts. `dense` exists for landscape Android handhelds (≈360–411 dp tall) and very high Windows scaling; the minimum supported height is 360.

## 3. Layout

### Sidebar placement

Category tabs (Notifications, Quick Settings, Performance, Media, plus System Power when grouped) are one block positioned by `categoryTabsPosition`:

- **Top:** `sidebarPaddingY` from the top.
- **Mid Top** (default): centered at 38% of sidebar height.
- **Middle:** centered at 50%.
- **Bottom:** directly above the footer.

Mid Top/Middle/Bottom clamp so the block never overlaps the footer (`footerSpace` in the generated sidebar metrics). The footer holds a 32×2 divider and Overlay Settings; System Power sits **above** it (default), **below** it, or **grouped** with the category tabs. Placement changes animate over `sidebarPlacement` without overlap.

### Content

Header row: uppercase tab title left; controller glyph (accent, when connected) and battery glyph + percentage right. Content scrolls vertically; the sidebar never scrolls. Windows uses the platform thin scrollbar (`scrollbar-width: thin`) with a `scrollThumb` thumb on a transparent track and a stable gutter; Android draws the equivalent thumb from `scrollbarWidth`, `scrollThumbRadius` and `scrollThumbMin`.

### Button hints

When a controller is connected and `buttonHints` is on, a hint bar of `hintBarHeight` is pinned below the scrolling content: **A** Select · **B** Back · **LB/RB** Tabs. Glyphs are 20 circles/pills in `track` with `textPrimary` letters. The bar never appears for mouse/touch-only use.

## 4. Motion

| Motion | Duration | Easing |
| --- | --- | --- |
| Open (slide from edge, backdrop fade) | 220 ms | standard `cubic-bezier(0.2, 0.8, 0.2, 1)` |
| Close | 180 ms | exit `cubic-bezier(0.4, 0, 1, 1)` |
| Tab content enter | 250 ms, 10 up + fade | standard |
| Sidebar placement | 180 ms | standard |
| Tab highlight | 400 ms | standard |
| Row hover/border | 100 ms | ease-in-out |
| Switch knob | 200 ms | standard |
| Chevron rotate | 160 ms | ease |
| Media button press | 120 ms, scale 0.96 | ease |
| Hold-to-confirm bar | 1200 ms | linear |

The panel travels its width plus 64 so its shadow clears the edge. The overlay never reappears for a frame after closing: native hide happens only after the close motion ends (with a `closeFallback` timer). Reduced-motion mode makes transitions effectively immediate.

## 5. Material and backdrop

- **Dim** (`backgroundDim`, `dimAmount` 0–80%, default on/30%): black scrim behind the panel. Tapping/clicking it closes when `autoDismiss` is on.
- **Menu opacity** (`menuOpacity` 30–100%, default 100): panel alpha. Opaque by default, like SteamOS.
- **Background Blur** (`backgroundBlur`, default off): the platform compositor blurs the game behind the overlay — DWM window blur on Windows, `FLAG_BLUR_BEHIND` on Android 12+ where cross-window blur is available. A translucent panel over a blurred game is the frosted look. Blur costs GPU time on handhelds, hence off by default; unsupported devices show the setting as unavailable.

## 6. Components

Both platforms implement the same named components with the same anatomy and states. Windows class names are listed for traceability.

| Component | Windows | Anatomy |
| --- | --- | --- |
| Tab | `.qam-tab` | 48 × tabHeight, 25 icon, accent fill when active |
| Pill / Split pill | `.sd-pill`, `.sd-pill-split` | toggleRowHeight, 18 icon, label; split adds 1px divider + 41 chevron zone |
| Slider row | `.sd-slider-container` | 24 icon box (optionally a mute button), 4 track, 18 thumb, 32 value column |
| List row / Setting toggle | `.sd-list-item` | title 14.4/600, subtitle 12.8, trailing control |
| Switch | `.switch` | 44×24, 20 knob |
| Segmented | `.segmented` | `bgSidebar` trough, 4 padding, accent active segment |
| Power segmented | `.power-mode-segmented` | 3 equal segments, 38 high, `segment` fill |
| Picker + device row | `.connectivity-picker` | header with 32 actions; 52 rows: icon, title/detail, trailing value/dot |
| Output option | `.audio-output-option` | 48 rows in `option` color, active dot |
| Battery glyph | `.battery-level-icon` | Lucide battery with animated fill (62.5% of level) |
| Telemetry meter | `.telemetry-row` | label/value row, 4 track |
| Now playing | `.media-now-playing` | 96 artwork (radius 8), app name in accent, title/artist/album |
| Media progress + buttons | `.media-progress`, `.media-button` | time columns 34, seek thumb 14; three 38 buttons |
| Action tile / Hold tile | `.system-action` | min 76, 21 icon, title/detail; hold tile adds danger border + 3px progress bar |
| Notification item | `.notification-item` | 3 accent edge, app/time line, title, body, 30 dismiss |
| Permission / unavailable panel | `.notification-permission`, `.inline-unavailable` | icon, title, explanation, one action |
| Actions | `.primary-action`, `.secondary-action`, `.danger-action` | 42 min height |
| Swatches | `.color-swatches` | 30 circles, selected ring |
| Dialog / Toast | `.onboarding-dialog`, `.error-toast` | 430 dialog; toast bottom-right, dismiss on click |

## 7. Interaction contract

- Controller, keyboard, mouse and touch are equal input paths.
- **Open/close:** GUIDE (Windows) or the configured trigger button (Android), `guideActivationMode` press or hold (default hold, `guideHoldMs` default 250). Also `Ctrl+Alt+Q`/tray (Windows) and a Quick Settings tile (Android).
- **Navigation:** D-pad/left stick move focus spatially; repeat after 300 ms every 90 ms; stick engages at 0.65 and releases at 0.45. LB/RB cycle tabs in `tabOrder`. A accepts, B closes.
- **Sliders:** left/right step the focused slider (`sliderStep`, seek uses `seekControllerStep` seconds).
- **Focus memory:** each tab restores its last focused control.
- **Hold to confirm:** destructive actions (restart, shut down) require a 1200 ms hold from any input; releasing early cancels.
- **Picker exclusivity:** opening the Wi-Fi or Bluetooth list closes the other.
- **States:** default, hover/focus (white 2px border + `bgItemHover`), pressed, active, disabled (45% opacity), loading, empty, error, unsupported.
- **Honesty:** a control is shown only when the platform can really perform it; otherwise it is hidden or shown unavailable with a reason. A control never reports success for a change the OS did not make — state is re-read after every command.

## 8. Tabs and capabilities

Tabs are identical on both platforms (`contract/tabs.json`). Content adapts to what each OS allows. Android has two capability tiers: **stock** (standard permissions the user grants) and **privileged** (optional Shizuku or root, `privilegedBackend`).

| Feature | Windows | Android stock | Android privileged |
| --- | --- | --- | --- |
| Wi-Fi on/off | WinRT radio | opens system Wi-Fi panel | `svc wifi` |
| Wi-Fi list | WLAN scan, saved-profile connect/disconnect | scan results (location); opens panel | same |
| Bluetooth on/off | WinRT radio | opens Bluetooth settings | `svc bluetooth` |
| Paired devices | WinRT enumeration | bonded devices (Nearby devices) | same |
| Airplane mode | all radios | opens Airplane settings | `cmd connectivity airplane-mode` |
| Microphone | Core Audio mute | `AudioManager` mute where honored | — |
| Do Not Disturb | — | DND access | — |
| Brightness | WMI | Modify system settings | — |
| Volume + mute | Core Audio | `AudioManager` | — |
| Audio output | default endpoint switch | current output, opens Sound settings | — |
| Power mode | Win11 AC/DC power mode | Battery Saver state, opens settings | Battery Saver toggle, foreground game mode |
| Battery | power status | `BatteryManager` | — |
| Telemetry | CPU, RAM (GPU N/A) | RAM | + CPU (`/proc/stat`), GPU (Mali, root) |
| Media | GSMTC | MediaSession (notification access) | — |
| Notifications | UserNotificationListener (packaged build) | NotificationListenerService | — |
| Session tiles | Lock, Sleep, Hibernate, Keyboard | Lock, Screenshot, Home, Recents (accessibility) | — |
| Power tiles | Restart, Shut Down (hold) | Power menu | + Restart, Shut Down (hold) |

Android hosts the overlay from an AccessibilityService (`TYPE_ACCESSIBILITY_OVERLAY`): it draws above games without the overlay permission, filters the trigger button while any app is focused, and performs global actions. The overlay window stays attached and pre-composed while hidden (not focusable, not touchable) so opening never waits on composition.

## 9. Haptics

`haptics` (default on): Windows rumbles the controller briefly when a held action confirms; Android uses system haptic feedback on focus moves, presses and confirmations, plus controller rumble where the device supports it.

## 10. Reference screenshots and parity

Reference sets live in `design/screenshots/<platform>/<tier>/<tab>.png` with the settings JSON used. Capture at minimum: every tab per tier; left/right position; every category/system placement; hover/focus/pressed/disabled states; empty/loading/unsupported/populated states; long labels and scrolling.

Parity is accepted when, at the same tier and logical size:

- panel bounds and major element positions match within 2 logical px;
- text wrapping, clipping and scrolling match;
- open/close have no blank frames, flashes or trailing fragments;
- controller focus reaches controls in the same order;
- every command shows the same loading, success, error and unsupported behavior.

## 11. Changes from earlier specs

- One design system for Windows and Android; the planned WinUI 3 rewrite is dropped (a third UI to keep in sync for no visible gain).
- Font stack states Segoe UI explicitly (see Typography); Android bundles Selawik.
- "Frosted when opacity < 100%" was never achievable in a transparent webview; frosting is now Background Blur + opacity.
- Height tiers are formalized (`regular`, `compact`) and `dense` is added.
- Settings v6: category tab values renamed `top`/`mid-top` (legacy `current`/`lower` still accepted); ranges unified (`dimAmount` 0–80, `menuOpacity` 30–100, `guideHoldMs` 50–1000); added `backgroundBlur`, `buttonHints`, `haptics`.
- The Android mockup's Performance ideas (RAM boost, telemetry overlay levels, resolution slider) are not carried over; Performance mirrors Windows.
