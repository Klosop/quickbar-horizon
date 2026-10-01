// Run with: node --test tools/
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { after, before, describe, it } from 'node:test'
import { pathToFileURL } from 'node:url'

import {
  argbHex,
  buildOutputs,
  generateContractTs,
  generateCss,
  generateTokensTs,
  kebab,
  loadSources,
  lucideClasses,
  nodeToPathData,
  pascal,
  sidebarMetrics,
  validate,
} from './generate.mjs'

const sources = await loadSources()
const clone = (value) => structuredClone(value)

describe('design sources', () => {
  it('are valid', () => {
    assert.deepEqual(validate(sources), [])
  })

  it('reproduce the reference build sidebar metrics', () => {
    const metrics = sidebarMetrics(sources.tokens, sources.tabs)
    assert.deepEqual(metrics.regular, {
      categoryHeightGrouped: 360,
      categoryHeightSeparate: 288,
      footerSpaceGrouped: 100,
      footerSpaceSeparate: 164,
    })
    assert.deepEqual(metrics.compact, {
      categoryHeightGrouped: 300,
      categoryHeightSeparate: 240,
      footerSpaceGrouped: 100,
      footerSpaceSeparate: 164,
    })
  })

  it('keep the dense sidebar inside a 360dp landscape handheld', () => {
    const { dense } = sidebarMetrics(sources.tokens, sources.tabs)
    const top = sources.tokens.tier.dense.sidebarPaddingY
    assert.ok(top + dense.categoryHeightSeparate + dense.footerSpaceSeparate <= 360)
    assert.ok(top + dense.categoryHeightGrouped + dense.footerSpaceGrouped <= 360)
  })
})

describe('validation', () => {
  it('rejects a default outside its range', () => {
    const broken = clone(sources)
    broken.settings.settings.find((setting) => setting.key === 'dimAmount').default = 95
    assert.match(validate(broken).join('\n'), /dimAmount: default outside range/)
  })

  it('rejects an enum default that is not an option', () => {
    const broken = clone(sources)
    broken.settings.settings.find((setting) => setting.key === 'menuPosition').default = 'top'
    assert.match(validate(broken).join('\n'), /menuPosition: default must be an option/)
  })

  it('rejects tabs that reference missing icons', () => {
    const broken = clone(sources)
    broken.tabs.tabs[0].icon = 'does-not-exist'
    assert.match(validate(broken).join('\n'), /icon does-not-exist is not in/)
  })

  it('rejects tiers with missing keys', () => {
    const broken = clone(sources)
    delete broken.tokens.tier.dense.tabHeight
    assert.match(validate(broken).join('\n'), /tier\.dense\.tabHeight is required/)
  })
})

describe('helpers', () => {
  it('convert names', () => {
    assert.equal(kebab('bgItemHover'), 'bg-item-hover')
    assert.equal(pascal('gamepad-2'), 'Gamepad2')
    assert.equal(pascal('sliders-horizontal'), 'SlidersHorizontal')
  })

  it('reproduce lucide-react class names', () => {
    assert.equal(lucideClasses('wifi'), 'lucide lucide-wifi')
    assert.equal(lucideClasses('gamepad-2'), 'lucide lucide-gamepad2 lucide-gamepad-2')
    assert.equal(lucideClasses('sliders-horizontal'), 'lucide lucide-sliders-horizontal')
    assert.equal(lucideClasses('volume-x'), 'lucide lucide-volume-x')
  })

  it('convert colors to ARGB', () => {
    assert.equal(argbHex('#1a1b1c'), '0xFF1A1B1C')
    assert.equal(argbHex('rgba(255, 255, 255, 0.05)'), '0x0DFFFFFF')
    assert.equal(argbHex('rgba(74, 222, 128, 0.48)'), '0x7A4ADE80')
  })

  it('convert SVG primitives to path data', () => {
    assert.equal(nodeToPathData(['circle', { cx: '12', cy: '13', r: '3' }]), 'M9 13a3 3 0 1 0 6 0a3 3 0 1 0 -6 0z')
    assert.equal(nodeToPathData(['line', { x1: '6', x2: '10', y1: '11', y2: '11' }]), 'M6 11L10 11')
    assert.equal(nodeToPathData(['polyline', { points: '1,2 3,4 5,6' }]), 'M1 2L3 4L5 6')
    assert.equal(nodeToPathData(['polygon', { points: '1 2 3 4 5 6' }]), 'M1 2L3 4L5 6z')
    assert.equal(
      nodeToPathData(['rect', { width: '8', height: '8', x: '14', y: '14', rx: '2' }]),
      'M16 14h4a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-4a2 2 0 0 1 -2 -2v-4a2 2 0 0 1 2 -2z',
    )
    assert.equal(nodeToPathData(['rect', { width: '4', height: '2' }]), 'M0 0h4v2h-4z')
    assert.throws(() => nodeToPathData(['circle', { cx: '1', cy: '1', r: '1', fill: 'red' }]), /Unsupported attributes/)
    assert.throws(() => nodeToPathData(['text', {}]), /Unsupported icon element/)
  })
})

describe('outputs', () => {
  it('are deterministic and cover every platform', () => {
    const first = buildOutputs(sources)
    const second = buildOutputs(sources)
    assert.deepEqual([...first.keys()], [...second.keys()])
    for (const [file, content] of first) assert.equal(content, second.get(file), file)
    assert.ok(first.has('windows/src/generated/tokens.css'))
    assert.ok(first.has('windows/src-tauri/src/generated/contract.rs'))
    assert.ok([...first.keys()].some((file) => file.endsWith('/generated/Icons.kt')))
  })

  it('emit reference CSS values and tier overrides', () => {
    const css = generateCss(sources)
    assert.match(css, /--sd-bg-sidebar: #1a1b1c;/)
    assert.match(css, /--sd-divider: rgba\(255, 255, 255, 0\.05\);/)
    assert.match(css, /--qh-text-header-size: 18\.4px;/)
    assert.match(css, /--qh-text-body-line-height: 1\.35;/)
    assert.match(css, /--qh-panel-max-fraction: 65%;/)
    const compact = css.slice(css.indexOf('@media (max-height: 700px)'))
    assert.match(compact, /--qh-tab-height: 60px;/)
    const dense = css.slice(css.indexOf('@media (max-height: 500px)'))
    assert.match(dense, /--qh-tab-height: 52px;/)
  })

  it('keep platform-only settings out of the other platform', () => {
    const windows = generateContractTs(sources)
    assert.doesNotMatch(windows, /triggerKeyCode|privilegedBackend/)
    assert.match(windows, /startAtLogin: false/)
    const [, kotlin] = [...buildOutputs(sources, ['android']).entries()].find(([file]) => file.endsWith('Contract.kt'))
    assert.doesNotMatch(kotlin, /startAtLogin|gameBarGuideDisabled/)
    assert.match(kotlin, /val triggerKeyCode: Int = 110/)
  })
})

describe('generated TypeScript behaviour', () => {
  let directory
  let contract
  let tokens

  before(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'qh-generate-'))
    await writeFile(path.join(directory, 'contract.ts'), generateContractTs(sources))
    await writeFile(path.join(directory, 'tokens.ts'), generateTokensTs(sources))
    contract = await import(pathToFileURL(path.join(directory, 'contract.ts')).href)
    tokens = await import(pathToFileURL(path.join(directory, 'tokens.ts')).href)
  })

  after(async () => {
    await rm(directory, { recursive: true, force: true })
  })

  it('sanitizes stored settings per field', () => {
    const settings = contract.sanitizeSettings({
      version: 5,
      dimAmount: 97,
      menuOpacity: 22,
      guideHoldMs: 640,
      categoryTabsPosition: 'lower',
      systemTabPosition: 'sideways',
      accentColor: '#4ADE80',
      backgroundDim: 'yes',
    })
    assert.equal(settings.version, 6)
    assert.equal(settings.dimAmount, 80)
    assert.equal(settings.menuOpacity, 30)
    assert.equal(settings.guideHoldMs, 650)
    assert.equal(settings.categoryTabsPosition, 'mid-top')
    assert.equal(settings.systemTabPosition, 'above-settings')
    assert.equal(settings.accentColor, '#4ade80')
    assert.equal(settings.backgroundDim, true)
    assert.deepEqual(contract.sanitizeSettings(null), contract.DEFAULT_SETTINGS)
  })

  it('orders tabs by system tab placement', () => {
    assert.deepEqual(contract.tabOrder('above-settings'), ['notifications', 'quick', 'performance', 'media', 'system', 'settings'])
    assert.deepEqual(contract.tabOrder('below-settings'), ['notifications', 'quick', 'performance', 'media', 'settings', 'system'])
  })

  it('selects the densest fitting tier', () => {
    assert.equal(tokens.tierForHeight(1080), 'regular')
    assert.equal(tokens.tierForHeight(701), 'regular')
    assert.equal(tokens.tierForHeight(700), 'compact')
    assert.equal(tokens.tierForHeight(501), 'compact')
    assert.equal(tokens.tierForHeight(500), 'dense')
    assert.equal(tokens.tierForHeight(360), 'dense')
  })
})
