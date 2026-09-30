# Quickbar Horizon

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
