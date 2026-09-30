# Quickbar Horizon — Windows

Controller-first quick access menu for Windows 11: Tauri 2 + React 19 (UI) and Rust (system integration). This build is the design reference renderer; see [../design/SPEC.md](../design/SPEC.md).

## Controls

- Hold the controller GUIDE button (default 250 ms, configurable) to toggle Quickbar.
- D-pad / left stick move focus, A activates, B closes, LB/RB switch tabs.
- `Ctrl+Alt+Q` or the tray icon work without a controller.

On first launch Quickbar asks before disabling Xbox Game Bar's GUIDE binding; the previous value is restored when the setting is turned off or Quickbar exits.

## Requirements

- Windows 11 x64, Node.js 22.18+, Rust stable (MSVC target)
- Visual Studio Build Tools and a Windows SDK containing `GameInput.h` / `GameInput.lib`
- Microsoft Edge (screenshot capture only)

## Commands

```powershell
npm install
npm run dev                 # browser preview at http://127.0.0.1:1420
npm run tauri dev           # native app
npm test                    # UI unit tests (vitest)
npm run build               # type-check + production bundle
cargo test --manifest-path src-tauri/Cargo.toml
npm run tauri build         # NSIS installer
npm run check:generated     # generated design/contract code is current
npm run capture             # rewrite reference screenshots (design/screenshots/windows/baseline)
npm run capture:compare     # compare the current UI against the reference set
```

## Browser preview parameters

`?tab=<id>` initial tab · `?settings=<json>` settings overrides · `?fixture=populated|unsupported` sample system data. Example: `?tab=media&fixture=populated&settings={"onboardingComplete":true}`.

Remaining work and deferred features: [ROADMAP.md](ROADMAP.md).
