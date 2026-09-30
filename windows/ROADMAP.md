# Quickbar Horizon Roadmap

This document tracks deferred work only. Priorities are ordered by dependency and user impact, not by implementation size.

## Product Principles

- Keep the overlay controller-first, fast to scan, and compact enough to use over a game.
- Add controls only when Windows exposes a reliable capability check and graceful unsupported state.
- Prefer established engines for complex telemetry such as frame pacing.
- Do not present vendor-specific hardware controls as universal Windows features.
- Treat [design/SPEC.md](../design/SPEC.md) and verified reference screenshots as the UI contract.
- Prototype in Tauri until workflows stabilize; do not maintain parallel Tauri and WinUI feature development.

## Priority Definitions

- **P0 - Reliability:** Fix slow, stale, or fragile behavior in features already present.
- **P1 - Core QAM:** Add high-frequency Windows controls that define the first complete release.
- **P2 - System Depth:** Expand telemetry, media, display, and audio workflows.
- **P3 - Integrations:** Add built-in specialist features after the core is stable.
- **P4 - Customization:** Add presentation and navigation options after supported layouts settle.
- **P5 - Native Migration:** Rebuild the stable presentation layer in WinUI 3 while retaining the Rust core.
- **Add-ons:** Ship optional companion integrations independently from the core roadmap.

## P0 - Reliability (Implemented)

Completed:

1. Replaced the PowerShell/CIM brightness backend with a persistent native WMI monitor-control worker.
2. Added audio-device change events and graceful handling for disconnected or renamed outputs.
3. Made previous, next, play, pause, and seek controls reflect the active media session's capabilities.
4. Added the active media application's name and unsupported-session feedback.
5. Added active-monitor targeting with a cursor-monitor fallback.

## P1 - Core QAM (Implemented)

Completed:

1. Replaced `powercfg /setactive` aliases with native Windows 11 user-configured AC/DC Power Mode APIs.
2. Added expanded battery status. The proposed Always Use Energy Saver toggle was removed: power-plan thresholds are a different setting, registry writes do not apply the live state, and this Windows build exposes no supported silent setter. Do not restore the control until a reliable integration exists.
3. Added an inline Windows WLAN picker with scanning, saved-profile connection, and disconnect actions. Unsaved networks continue into Windows Settings until Quickbar has a secure credential flow.
4. Added an inline paired Bluetooth device list with live connection status. Windows Settings remains responsible for discovery, pairing, and device-specific connection flows.
5. Completed the Notifications tab with access states, list, owning-app launch, dismiss, clear, and Settings fallback behavior. Full feed access requires a packaged build with the Windows `userNotificationListener` capability; the listener does not expose original toast activation actions.
6. Added a System Power tab for Lock, Sleep, Hibernate, Restart, and Shut Down. Restart and Shut Down require a timed hold from pointer, keyboard, or controller.
7. Added a Windows on-screen keyboard shortcut.

Wi-Fi, Bluetooth, Airplane Mode, and Settings-page fallbacks remain available alongside the inline workflows.

## P2 - System Depth

Implement in this order:

1. Add real GPU utilization.
2. Identify the foreground game or process.
3. Add foreground-process CPU, GPU, and memory usage.
4. Use that data for an active-game/process summary in the Performance tab.
5. Add battery discharge rate and estimated runtime.
6. Add a media-session selector when multiple applications expose sessions.
7. Add per-application volume controls.
8. Add display selection and per-monitor brightness where hardware supports it.
9. Add HDR and refresh-rate controls where supported.
10. Add per-tab visibility and controller-friendly tab reordering.
11. Add an editable Windows Game Mode toggle only if it provides a useful action rather than another passive status row.

## P3 - Integrations

Implement in this order:

1. Add FPS and frame-time telemetry through PresentMon or another established capture engine.
2. Add shuffle and repeat controls only when the active media session supports them.
3. Consider an optional Actions tab for user-configurable commands, application launchers, screenshots, keyboard invocation, and Windows shortcuts.

Keep integration tabs optional so the default sidebar remains compact.

## P4 - Customization

Implement in this order:

1. Add panel width presets: Compact, Standard, and Wide.
2. Add animation speed presets: Fast, Standard, Relaxed, and Off.
3. Add configurable controller navigation repeat speed.
4. Add per-section reset actions in addition to Reset Defaults.

Avoid arbitrary panel height, unrestricted font scaling, and excessive theme controls until supported layouts are stable.

## P5 - Native Migration

**Dropped (2026-10-01):** Windows and Android now share one design system (see [design/SPEC.md](../design/SPEC.md) §11); a WinUI rewrite would add a third UI to keep in sync. The notes below are kept for history only.

Target architecture:

1. Keep the current Tauri application as the product and interaction prototype.
2. Continue moving reusable Windows integrations and domain logic into the Rust core behind typed commands, snapshots, and events.
3. Freeze tab structure, navigation behavior, customization options, and reference screenshots before rewriting UI.
4. Build the native frontend with WinUI 3 and C#; use Windows Composition for motion and frosted material.
5. Retain Rust for controller input, system services, telemetry, media, connectivity, capability detection, and settings.
6. Define a narrow IPC or C ABI boundary between WinUI and Rust; do not duplicate system logic in C#.
7. Validate native output against the documented geometry, tokens, interaction states, motion timings, and screenshot checklist.
8. Remove Tauri only after the WinUI build reaches feature, interaction, and visual parity.

Do not begin a full native rewrite merely to solve one unsupported Windows control. WinUI changes the presentation technology but does not automatically provide private Windows system setters.

## Add-ons

Implement independently from core priorities:

1. Add an opt-in Chrome/Chromium extension using native messaging for incomplete browser media metadata. It may pass the active media URL, title, creator, and artwork; it must not scrape arbitrary tabs.
2. Add a Lossless Scaling tab after validating a supported integration path for profile selection, scaling activation, and frame-generation status; do not automate private internals without a stable contract.
3. Add a Discord Chat tab after validating an authenticated integration for unread channels, direct messages, conversation opening, and controller-friendly replies without collecting credentials in Quickbar.

Add-on tabs remain optional so the default sidebar stays compact.

## Scope Limits

- Keep queue management, lyrics, playlists, and media browsing in the source media application.
- Add temperature, fan, and TDP controls only through dedicated vendor integrations with explicit capability detection.
- Do not add dedicated Devices or Capture tabs until their workflows no longer fit naturally within Quick Settings or Actions.
