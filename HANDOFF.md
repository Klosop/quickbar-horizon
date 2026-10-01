# Quickbar Horizon — Session Handoff

Read this first if you are an AI agent or a new session continuing this project. It records the goal, every decision the user made, what is done, what is in progress, and exactly how to resume. **Keep §1 Status and the current milestone checklist current: update them after every completed step, not just at milestone end, because sessions can end abruptly.**

## 1. Status

- **Last updated:** 2026-10-01 ~15:00 (+08:00), M3 committed.
- **Commits:** `98ccc9d` M0 · `b48bc69` M1 · `f8dfba0` M2 · M3 = `e06d81d`/`9fafd7f`/`0ee3368`/`fbf8756` (M3.1–M3.4) + the **M3** commit (latest `git log` entry). Docs commits in between.
- **Verified at M3:** 75/75 compare, vitest 6/6, cargo 19/19, oxlint 0, build ✓, check:generated ✓.
- **Next:** M4, steps in §1c. Work in small steps and commit after each (sessions have timed out on large single steps).

### M2 summary (done)

Windows UI layout:
- `src/App.tsx` (composition only), `components/`, `tabs/`, `hooks/`.
- `styles/` holds the tokenized CSS split.
- `generated/` holds the icons, tokens and contract.

Changes:
- Settings are contract v6 on both sides. Rust uses `generated/contract.rs` via `mod generated;`, and `settings.rs` migrates files older than v6 on load.
- The init effect now runs once, so moving the System Power tab no longer re-runs init and reverts settings (new scenario `interaction/system-tab-move`).
- Slider ranges deliberately still match the reference build (`LEGACY_SLIDER_RANGES` in `tabs/SettingsTab.tsx`) to keep M2 pixel-identical.

## 1b. M3 steps (Windows fixes; not started)

- [x] Settings ranges: sliders spread `SETTING_RANGES` (dim 0–80, opacity 30–100, hold 50–1000/50); the legacy shim is gone.
- [x] Energy Saver removed end to end: UI row, command, snapshot fields, capability, power.rs stubs, CSS. The no-battery copy now reads "Plugged In power mode applies to this device." `SystemBackup.energy_saver_*` stays (legacy file fields, harmless).
- [x] UX fixes:
  - Disabled parts inside a `.disabled` container no longer dim twice (`.disabled button:disabled, .disabled .disabled { opacity: 1 }`). The extra GUIDE Hold heading dim is removed.
  - Slider rows show focus via `:has(input:focus-visible)`; the media seek bar gets a 2px ring.
  - Setting values (`250 ms`) don't wrap.
  - New scenarios: `states/focus-slider`, `states/focus-seek`, `states/guide-hold-disabled`; capture supports `{ focus: selector }`.
- [x] Gate: 75/75 compare (re-baselined; every changed PNG reviewed), vitest 6/6, build ✓, oxlint 0, check:generated ✓, cargo 19/19.
- [x] Off-main-thread commands: `lib.rs` has a `blocking()` helper (spawn_blocking). These are now async on the blocking pool: snapshot, volume/mute/mic, brightness, radios, airplane, audio output, power mode, system actions (sleep/hibernate block until resume), media control/seek. The cheap sync commands stay sync: settings load/save, OSK, Settings URIs, Game Bar registry, hide/exit. cargo 18/18.
- [x] Artwork out of the periodic snapshot:
  - `MediaState.artworkKey` (Rust `artwork_key`) is set once the cache holds art for the track.
  - The new async `get_media_artwork(key)` returns the cached data URL.
  - The UI hook `useMediaArtwork` fetches once per key and ignores stale results.
  - The preview serves `previewArtwork('preview-artwork')`.
  - `states/media-populated` waits for `.media-art img`. The baseline `manifest.json` still lists the old actions; refresh it with the next full `npm run capture`.
  - 72/72 identical, cargo 19/19.
- [x] Idle controller loop:
  - `overlay.rs` keeps an `AtomicBool` (`is_visible()`) in sync in `show`/`hide`; close requests go through `overlay::hide`. The snapshot publisher and controller read the flag, so there are no main-thread `is_visible()` calls.
  - The controller thread blocks on one `Signal { Guide(bool), Wake }` channel while hidden with GUIDE up; `show`/`hide` send `Wake`.
  - Settings (`GuideConfig`) are re-read only on a new GUIDE press. cargo 19/19.
  - Not runtime-tested: needs a controller and the native app; covered only by unit tests of the pure parts.
- [x] Registry: `system.rs` now uses `RegGetValueW`/`RegSetKeyValueW`/`RegDeleteKeyValueW` on HKCU (no more `reg.exe`). Deleting an already-missing value counts as restored. A round-trip test uses a scratch key `HKCU\Software\QuickbarHorizonRegistryTest` that is deleted afterwards. cargo 18/18.
## 1c. M4 steps (Windows improvements; not started)

- [ ] Dense tier: tokens.css already switches tier vars at `max-height: 500px`. Add `dense` viewport scenarios (1280×480 and 1280×360, all tabs plus placements), review them, and fix overflow (the sidebar must fit at 360).
- [ ] Button-hint bar (A Select · B Back · LB/RB Tabs): show when `controllerConnected && settings.buttonHints`, pinned under the scrolling content, height `--qh-hint-bar-height`. Add a "Button Hints" toggle (copy from `SETTING_COPY`) and preview scenarios via the `populated` fixture.
- [ ] Background blur: a `backgroundBlur` toggle. Rust applies a Tauri 2 window effect (`set_effects`, Blur/Acrylic) to the full-screen transparent window and clears it when off. Verify on device; the preview can't show it.
- [ ] Controller rumble: C++ shim `qh_gameinput_rumble(low, high)` via `IGameInputDevice::SetRumbleState`. Rust stops it after about 120 ms. Fire on hold-to-confirm when `haptics` is on; add a "Controller Rumble" toggle.
- [ ] Gate (as in M3), new reference screenshots, update this file, commit `M4: ...`.

## 2. Goal and user decisions (binding)

Steam Deck–style Quick Access Menu (QAM) for **Windows** and **Android** landscape handhelds, with a consistent UI on both.

- Architecture: **native app per platform + one shared design system** (`design/` + `contract/`, generated into both apps).
- **The Windows (Tauri) build's design is the gold standard.** Keep the Steam Deck look as-is; improvements are welcome if they keep or exceed it. The Android mockup/skeleton was unfinished: do not use it as a design source.
- Frameworks (user said "whatever is best, you recommend"): Windows = **Tauri 2 + React 19 + Rust**; Android = **Kotlin + Jetpack Compose**, overlay hosted by an **AccessibilityService**. The old WinUI 3 migration plan is **dropped**.
- **Same 6 tabs on both platforms**: Notifications, Quick Settings, Performance, Media, System Power, Overlay Settings.
- Android: stock permissions first; **Shizuku/root optional**. Target device: **Android 13 (API 33)**, Unisoc T606, model unknown, **landscape-only handheld**.
- All 5 improvements approved: (1) real OS background blur, (2) height tiers (regular/compact/dense), (3) no-stutter open, (4) controller button-hint bar, (5) haptics/controller rumble.
- Git: **local only, no remote, never push.** The user approved **one commit per milestone** (and small docs commits like this handoff). Stage specific paths; do not use `git add .`.
- **Never modify the reference folders** (§3).

## 3. Paths

| What | Path |
| --- | --- |
| Repo (work here) | `C:\Users\Klosop\Documents\APERSONAL-PROJECTS\quickbar-horizon-revised` |
| Windows reference (read-only) | `C:\Users\Klosop\Documents\APERSONAL-PROJECTS\quickbar-horizon` |
| Android reference (read-only) | `C:\Users\Klosop\Documents\APERSONAL-PROJECTS\quickbar-horizon-pocket` |

## 4. Repo layout and conventions

```
design/tokens.json          colors, text roles, sizes, height tiers, motion, material, interaction
design/icons/lucide.json    Lucide 1.21.0 geometry (43 icons) + LICENSE.lucide (ISC)
design/SPEC.md              merged design + behavior contract (read it)
design/screenshots/         reference screenshots (per platform/tier/tab)
contract/settings.json      settings schema v6: type, default, min/max/step, options, legacy values, labels, platforms
contract/tabs.json          6 tabs: id, title, tooltip, icon, group (category/system/footer)
tools/generate.mjs          design+contract -> platform code; --check (drift), --all, --out DIR
tools/generate.test.mjs     16 tests; run `npm test` at repo root
tools/import-icons.mjs      add icons: node tools/import-icons.mjs --from <node_modules/lucide-react> <names...>
windows/                    Tauri app (M1 in progress)
android/                    not started (M5)
```

- The generator writes a platform's files only when its marker exists (`windows/package.json`, `android/settings.gradle.kts`). Outputs:
  - `windows/src/generated/{tokens.css, tokens.ts, icons.tsx, contract.ts}`
  - `windows/src-tauri/src/generated/{mod.rs, contract.rs}`
  - `android/app/src/main/java/dev/quickbar/horizon/generated/{Tokens.kt, Icons.kt, Contract.kt}`
- Never hand-edit `generated/`. Commit sources and generated files together; `node tools/generate.mjs --check` must pass.
- CSS variables: colors `--sd-<kebab>` (same names as the reference CSS), sizes `--qh-<kebab>`, text `--qh-text-<role>-size/-weight`, motion `--qh-ease-*`/`--qh-dur-*`, tier values (`--qh-tab-height`, `--qh-content-padding-y`, …) overridden in `@media (max-height: 700px)` and `(max-height: 500px)`. Sidebar metrics: `--qh-category-height-grouped/-separate`, `--qh-category-half-*`, `--qh-footer-space-*`.
- Settings v6 renames `categoryTabsPosition`: `current`→`top`, `lower`→`mid-top` (legacy values still parsed). Ranges unified: `dimAmount` 0–80/5, `menuOpacity` 30–100/5, `guideHoldMs` 50–1000/50. New: `backgroundBlur`, `buttonHints`, `haptics`; Windows-only `startAtLogin`, `gameBarGuideDisabled`; Android-only `triggerKeyCode` (default 110 = KEYCODE_BUTTON_MODE), `privilegedBackend` (none/shizuku/root).
- Fonts: the reference never bundled Inter, so it actually rendered **Segoe UI**; the Windows stack now says so explicitly. Android must bundle **Selawik** (Microsoft, OFL, Segoe UI–metric compatible). It hasn't been downloaded yet; verify the license when you add it.
- Line endings: LF everywhere (`.gitattributes`), CRLF for `.bat/.cmd/.ps1`. Repo-local `core.autocrlf=false`.

## 5. Milestone plan

| # | Milestone | Acceptance |
| --- | --- | --- |
| M0 ✅ | Scaffold design system | tests green, `98ccc9d` |
| M1 ✅ | Port Windows app to `windows/`, pin deps, browser preview harness, baseline screenshots | builds; baseline PNGs committed; commit |
| M2 ✅ | Split `App.tsx` (1.9k lines) into components/tabs/hooks; consume generated tokens/icons/contract | screenshots **pixel-identical** to M1 baseline; commit |
| M3 | Windows fixes (§7) | `npm test` + `cargo test` green; commit |
| M4 | Windows improvements: height tiers (dense), button-hint bar, DWM background blur, controller rumble | build/tests green; new reference screenshots; commit |
| M5 | Android scaffold: pinned toolchain, Compose app, generated code, component library 1:1 with Windows, AccessibilityService overlay host, trigger key, custom spatial focus | `assembleDebug` + unit tests green; commit |
| M6 | Android tabs + stock integrations (NotificationListener, media sessions, audio, brightness, DND, battery, global actions), capability-gated | build green; commit |
| M7 | Android privileged tier (Shizuku + root shell: Wi-Fi/BT/airplane/telemetry/restart/shutdown) | build green; commit |
| M8 | Parity pass: emulator + Windows screenshots side by side, fix drift, finalize SPEC/READMEs | commit |

## 6. M1 — remaining steps (check off as you go)

- [x] Copy reference → `windows/` (excluded `node_modules`, `target`, `dist`, `gen`, logs, iOS/Android icon sets, reference `.gitignore`).
- [x] Pin deps to exact versions in `windows/package.json`. The package is renamed `quickbar-horizon-windows`; scripts added: `check:generated`, `capture`, `capture:compare`; devDependency `playwright-core` 1.63.0 added. Ran `npm install`; the lock is updated with no version changes. Cargo.lock already locks tauri 2.11.5, tauri-build 2.6.3, autostart 2.5.1, global-shortcut 2.3.2, windows 0.62.2, wmi 0.18.4.
- [x] `node tools/generate.mjs` wrote the 6 Windows generated files. Nothing imports them yet: `lib.rs` has no `mod generated;` and `App.tsx` doesn't import them. `npm run build` passes; the only vitest failure is the pre-existing one.
- [x] Preview harness `windows/src/preview.ts`: `?tab=`, `?settings=<json>` (v6 names translated to v5), `?fixture=populated|unsupported`. `native.ts` browser branches call it; `App.tsx` uses `INITIAL_TAB = previewTab() ?? 'quick'`. With no params the behavior is unchanged.
- [x] Capture tool `windows/scripts/capture.mjs` + `scenarios.mjs` (50 scenarios, flat checkerboard wallpaper injected by the script). It builds with vite into a temp dir, serves with `vite preview` on 127.0.0.1:4179, runs headless Edge through playwright-core (with `--hide-scrollbars` removed), waits for `.overlay-menu[data-motion="open"]`, lets animations finish, waits 250 ms, then screenshots. Output: `design/screenshots/windows/baseline/**.png` + `manifest.json` (1.5 MB). `--compare` writes to `.screenshots/` (gitignored) plus `*.diff.png`.
- [x] Determinism fixed. The capture context injects `*:not(.overlay-menu):not(.desktop-backdrop), *::before, *::after { transition: none !important; }` via `addInitScript`; a `document.getAnimations()` wait plus a 250 ms settle already existed. The baseline was re-captured and **two `--compare` passes both matched 50/50**. The earlier flake was `states/quick-unsupported` (controls flip enabled→disabled after load; opacity-transition layer promotion changed text AA).
- [x] Deleted `windows/DESIGN_SPEC.md` (superseded by `design/SPEC.md`), kept `ROADMAP.md` (links repointed; its P5 WinUI section is marked dropped), wrote `windows/README.md`.
- [x] `cargo test --manifest-path windows/src-tauri/Cargo.toml`: run during M2 prep, 15/15 on the unmodified port (17/17 after M2).
- [x] M1 commit (see `git log`); it states that the vitest failure (`guideHoldMs` 500 vs 250) is pre-existing and `cargo test` is not yet run.

## 7. Known issues in the Windows reference (fix in M3/M4)

- `src/App.tsx` is a 1,889-line monolith (16 `useState`, 16 refs): split it in M2.
- Stale test: `src/navigation.test.ts` expects `guideHoldMs` 500, `categoryTabsPosition` 'lower', `systemTabPosition` 'grouped', `startAtLogin` true; the code defaults differ. The README says a 500 ms hold, the spec says 250.
- Settings ranges disagree between UI and Rust (`settings.rs` clamps opacity 30–100, dim 0–80, hold 50–2000; UI sliders allow 20–100, 0–100, 50–1000). Now unified by the contract.
- Blocking work in synchronous Tauri commands (runs on the main thread): `get_system_snapshot`, `set_radio_enabled`, `set_airplane_mode`, `control_media`, `seek_media`, `set_power_mode`, `set_audio_output` (`src-tauri/src/lib.rs`). Make them async + `spawn_blocking`.
- The snapshot publisher emits the full snapshot every 1.5 s, including the base64 album art (up to 4 MB). Move artwork out (separate command/event keyed by track).
- The controller thread polls every 16 ms even while hidden; it also calls `settings.load()` every tick. Idle when hidden.
- `system.rs` uses `reg.exe` for the Game Bar registry value: replace with the Win32 registry API (the `Win32_System_Registry` feature is already enabled).
- Notifications need an MSIX/packaged build (`userNotificationListener` capability); the NSIS build always shows "Packaged build required".
- "Frosted" panel below 100% opacity can't blur the desktop in a transparent webview → M4 DWM blur.
- The reference uses `document.startViewTransition` for the system-tab move. Its short-height `@media (max-height: 700px)` block is the compact tier.
- Disabled split pills (Wi-Fi/Bluetooth) are dimmed twice: `.sd-pill-split.disabled` 0.45 × `button:disabled` 0.45 ≈ 0.2. Plain disabled pills are 0.45. Fix in M3/M4 by dimming only once, then re-baseline intentionally.

## 8. Android facts and plan (M5–M7)

- **Toolchain:** use Android Studio's JBR `C:\Program Files\Android\Android Studio\jbr` (JDK 21). The default `java` is Zulu 25, which the old project's build choked on. SDK: `C:\Users\Klosop\AppData\Local\Android\Sdk` (platforms 34, 36.1; build-tools 34.0.0/36.1.0/37.0.0; platform-tools; emulator; system image android-33; AVD `Pixel_7`). No NDK, no cmdline-tools. Gradle 9.3.0 is cached in `~/.gradle`. Pick a mutually compatible AGP/Kotlin/Gradle set and verify it online before pinning.
- App id/package `dev.quickbar.horizon`; generated code in `dev.quickbar.horizon.generated`. Device is API 33; background blur needs API 31+.
- Overlay host: AccessibilityService with a `TYPE_ACCESSIBILITY_OVERLAY` window (no overlay permission needed), key filtering (`flagRequestFilterKeyEvents`) for the trigger button and D-pad while open, global actions (lock screen, screenshot, home, recents, power dialog). Keep the window attached and pre-composed while hidden (not focusable/touchable) for no-stutter open. Also add a Quick Settings tile to open the overlay.
- NotificationListenerService provides notifications and MediaSession access. Capability tiers and the per-feature matrix are in `design/SPEC.md` §8.
- Do not reuse the old skeleton's code. Its bugs: `currentWindowMetrics` on API < 30, non-foreground service, `FLAG_NOT_FOCUSABLE` overlay can't get keys, AGP 8.5/Kotlin 2.0 with a Gradle 9.3 wrapper, and a 786 MB `java_pid*.hprof` crash dump.
- The dense tier (≤500 dp tall) is the normal Android layout (a landscape handheld is ≈360–411 dp tall); the minimum supported height is 360.

## 9. Environment and tool quirks

- Windows 11 25H2 (build 26200), Node 24.15, cargo 1.95 (only the `x86_64-pc-windows-msvc` target), Python 3.14, Edge installed, .NET 9, git 2.54 (identity "Klosop").
- lean-ctx MCP: `ctx_shell` blocks `Get-ChildItem` (allowlist), and `ctx_read` is locked to the `quickbar-horizon-pocket` root. Use the native `read`/`write`/`shell` tools for other folders.
- `node --test tools/` fails on Node 24 (the directory is resolved as a module); use `npm test` / `node --test tools/generate.test.mjs`.

## 10. How to resume

1. `git -C <repo> log --oneline` and `git -C <repo> status --short`. Compare with §1.
2. At the repo root: `npm test` and `node tools/generate.mjs --check`.
3. Continue from the first unchecked step of the current milestone (§6 for M1). Write the next milestone's steps into this file before starting it.
4. At milestone end: verify (build/tests/screenshots), update §1 and the checklist, commit sources + generated files + this file.
