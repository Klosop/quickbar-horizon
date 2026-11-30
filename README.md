# Quickbar Horizon

**▶ Try the web demo:** https://klosop.github.io/quickbar-horizon/ — the Windows UI running in your browser against a simulated PC (keyboard or a real controller via the Gamepad API).

A controller-first, Steam Deck–style quick access menu for **Windows** and **Android** landscape handhelds. Two native apps, one design system.

Continuing this work in a new session? Start with [HANDOFF.md](HANDOFF.md).

```
design/      tokens.json, icons/, SPEC.md, screenshots/   ← how it looks
contract/    settings.json, tabs.json                     ← what it stores and shows
tools/       generate.mjs (+ tests), import-icons.mjs      ← turns design/contract into code
windows/     Tauri 2 + React + Rust (reference renderer)
android/     Kotlin + Jetpack Compose (AccessibilityService overlay)
```

## Design workflow

1. Change `design/tokens.json`, `design/icons/lucide.json` or `contract/*.json`.
2. Run `node tools/generate.mjs` (writes `generated/` sources into each platform).
3. Commit sources and generated files together. `node tools/generate.mjs --check` fails if they drift.

Add icons with `node tools/import-icons.mjs --from <node_modules/lucide-react> <icon-name ...>`.

Generator tests: `npm test` (Node 22.18+, no dependencies).

See [design/SPEC.md](design/SPEC.md) for the full design and behavior contract, and each platform folder's README for build instructions.

## Web demo

`cd windows && npm run build:demo` builds the UI with `src/demo.ts` standing in for the Rust backend: every command updates a simulated system state, telemetry and media playback tick live, and actions a browser can't perform (sleep, shutdown, opening Windows Settings) show a notice instead. `.github/workflows/pages.yml` deploys it to GitHub Pages on every push to `main`. The regular preview (`npm run dev`) and screenshot harness are unchanged.
