#!/usr/bin/env node
// Captures deterministic screenshots and DOM snapshots of the Windows UI browser
// preview with the installed Microsoft Edge (playwright-core, no browser download).
//
//   node scripts/capture.mjs                  write the reference set design/screenshots/windows/<set>
//   node scripts/capture.mjs --compare        capture to .screenshots/ and compare with the reference set
//   options:
//     --set <name>          reference set (default: baseline)
//     --only <substring>    limit to matching scenario names
//     --dom-map <file.json> compare mode: JSON array of [from, to] text replacements
//                           applied to reference DOM snapshots first (declares
//                           intentional renames)
//
// Compare mode exits 1 when any screenshot or DOM snapshot differs; it writes the
// actual files plus <name>.diff.png next to each mismatch in .screenshots/.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { build, preview } from 'vite'
import { SCENARIOS, VIEWPORTS, WALLPAPER_CSS } from './scenarios.mjs'

const WINDOWS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO_ROOT = path.resolve(WINDOWS_ROOT, '..')
const SETTLE_MS = 250
const NO_TRANSITIONS_CSS =
  '*:not(.overlay-menu):not(.desktop-backdrop), *::before, *::after { transition: none !important; }'

function parseArgs(argv) {
  const option = (name, fallback) => {
    const index = argv.indexOf(name)
    return index >= 0 ? argv[index + 1] : fallback
  }
  const set = option('--set', 'baseline')
  if (!/^[a-z0-9-]+$/.test(set)) throw new Error(`Invalid --set name: ${set}`)
  const domMapFile = option('--dom-map', null)
  let domMap = []
  if (domMapFile) {
    domMap = JSON.parse(readFileSync(path.resolve(domMapFile), 'utf8'))
    const valid = Array.isArray(domMap) && domMap.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((part) => typeof part === 'string' && part))
    if (!valid) throw new Error(`--dom-map must be a JSON array of [from, to] string pairs: ${domMapFile}`)
  }
  return { compare: argv.includes('--compare'), set, only: option('--only', null), domMap }
}

function scenarioUrl(base, scenario) {
  const url = new URL(base)
  url.searchParams.set('tab', scenario.tab)
  url.searchParams.set('settings', JSON.stringify(scenario.settings))
  if (scenario.fixture) url.searchParams.set('fixture', scenario.fixture)
  return url.href
}

// Runs in the page: a normalized, attribute-sorted outline of #root so harmless
// differences (attribute order, class order, split text nodes) do not count.
function serializeDom() {
  const lines = []
  const describe = (element) => {
    const classes = [...element.classList].sort()
    return `${element.localName}${classes.length ? `.${classes.join('.')}` : ''}`
  }
  const walk = (node, depth) => {
    const pad = '  '.repeat(depth)
    let text = ''
    const flush = () => {
      if (text) lines.push(`${pad}#text ${JSON.stringify(text)}`)
      text = ''
    }
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        text += child.data
        continue
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue
      flush()
      const attributes = [...child.attributes]
        .map(({ name, value }) => {
          if (name === 'class') return [name, value.split(/\s+/).filter(Boolean).sort().join(' ')]
          if (name === 'style') {
            return [name, value.split(';').map((part) => part.trim()).filter(Boolean).sort().join('; ')]
          }
          return [name, value]
        })
        .filter(([name, value]) => !(name === 'class' && value === ''))
      if (child instanceof HTMLInputElement) attributes.push([':value', child.value])
      attributes.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      const rendered = attributes.map(([name, value]) => `${name}=${JSON.stringify(value)}`).join(' ')
      lines.push(`${pad}<${child.localName}${rendered ? ` ${rendered}` : ''}>`)
      walk(child, depth + 1)
    }
    flush()
  }
  const root = document.getElementById('root')
  walk(root, 0)
  const focusPath = []
  for (let element = document.activeElement; element && element !== root; element = element.parentElement) {
    const index = element.parentElement ? [...element.parentElement.children].indexOf(element) : 0
    focusPath.unshift(`${describe(element)}:${index}`)
  }
  lines.push(`@focus ${root.contains(document.activeElement) ? focusPath.join(' > ') : '(none)'}`)
  return `${lines.join('\n')}\n`
}

async function runAction(page, action) {
  if (action.click) await page.click(action.click)
  if (action.hover) await page.hover(action.hover)
  if (action.press) {
    const box = await page.locator(action.press).first().boundingBox()
    if (!box) throw new Error(`Cannot press hidden element ${action.press}`)
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
  }
  if (action.key) await page.keyboard.press(action.key)
  if (action.focus) await page.focus(action.focus)
  if (action.waitFor) await page.waitForSelector(action.waitFor, { timeout: 10_000 })
}

async function capture(browser, base, scenario) {
  const context = await browser.newContext({
    viewport: VIEWPORTS[scenario.viewport],
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
    colorScheme: 'dark',
  })
  try {
    // Control transitions (e.g. fading to disabled after data loads) promote
    // layers and make text anti-aliasing timing-dependent. Final styles are
    // unchanged; the panel/backdrop keep theirs because transitionend drives
    // the motion state machine to "open".
    await context.addInitScript((css) => {
      const install = () => {
        const style = document.createElement('style')
        style.textContent = css
        document.documentElement.appendChild(style)
      }
      if (document.documentElement) install()
      else document.addEventListener('DOMContentLoaded', install, { once: true })
    }, NO_TRANSITIONS_CSS)
    const page = await context.newPage()
    await page.goto(scenarioUrl(base, scenario))
    await page.addStyleTag({ content: WALLPAPER_CSS })
    await page.waitForSelector('.overlay-menu[data-motion="open"]', { timeout: 10_000 })
    await page.evaluate(() => document.fonts.ready)

    const keepsPointer = scenario.actions.some((action) => action.hover || action.press)
    for (const action of scenario.actions) await runAction(page, action)
    // Park the pointer over the backdrop so no control keeps a hover state,
    // unless the scenario is about a pointer state.
    if (!keepsPointer) await page.mouse.move(2, 2)

    // Let state-driven animations finish and compositor layers settle, so
    // repeated runs are pixel-identical.
    await page.waitForFunction(
      () =>
        document.getAnimations().every((animation) => {
          const end = animation.effect?.getComputedTiming().endTime
          return animation.playState !== 'running' || !Number.isFinite(Number(end))
        }),
      null,
      { timeout: 10_000 },
    )
    await page.waitForTimeout(SETTLE_MS)
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const image = await page.screenshot({ animations: 'disabled', caret: 'hide' })
    const dom = await page.evaluate(serializeDom)
    return { image, dom }
  } finally {
    await context.close()
  }
}

async function pixelDiff(browser, expected, actual) {
  const page = await browser.newPage()
  try {
    return await page.evaluate(async ([expectedBase64, actualBase64]) => {
      const load = async (base64) =>
        createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob())
      const [a, b] = await Promise.all([load(expectedBase64), load(actualBase64)])
      if (a.width !== b.width || a.height !== b.height) {
        return { pixels: -1, total: 0, image: null, size: `${a.width}x${a.height} vs ${b.width}x${b.height}` }
      }
      const canvas = new OffscreenCanvas(a.width, a.height)
      const context = canvas.getContext('2d', { willReadFrequently: true })
      context.drawImage(a, 0, 0)
      const left = context.getImageData(0, 0, a.width, a.height).data
      context.clearRect(0, 0, a.width, a.height)
      context.drawImage(b, 0, 0)
      const right = context.getImageData(0, 0, a.width, a.height).data
      const output = context.createImageData(a.width, a.height)
      let pixels = 0
      for (let index = 0; index < left.length; index += 4) {
        const changed =
          left[index] !== right[index] ||
          left[index + 1] !== right[index + 1] ||
          left[index + 2] !== right[index + 2] ||
          left[index + 3] !== right[index + 3]
        if (changed) pixels += 1
        const gray = (left[index] + left[index + 1] + left[index + 2]) / 3
        output.data[index] = changed ? 255 : gray * 0.35
        output.data[index + 1] = changed ? 0 : gray * 0.35
        output.data[index + 2] = changed ? 64 : gray * 0.35
        output.data[index + 3] = 255
      }
      context.putImageData(output, 0, 0)
      const blob = await canvas.convertToBlob({ type: 'image/png' })
      const bytes = new Uint8Array(await blob.arrayBuffer())
      let binary = ''
      for (let index = 0; index < bytes.length; index += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
      }
      return { pixels, total: a.width * a.height, image: btoa(binary), size: `${a.width}x${a.height}` }
    }, [expected.toString('base64'), actual.toString('base64')])
  } finally {
    await page.close()
  }
}

function firstDomDifference(expected, actual) {
  const left = expected.split('\n')
  const right = actual.split('\n')
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if (left[index] !== right[index]) {
      return `line ${index + 1}\n      expected: ${left[index] ?? '(end)'}\n      actual:   ${right[index] ?? '(end)'}`
    }
  }
  return 'no difference'
}

async function main() {
  const { compare, set, only, domMap } = parseArgs(process.argv.slice(2))
  const scenarios = SCENARIOS.filter((scenario) => !only || scenario.name.includes(only))
  if (!scenarios.length) throw new Error(`No scenarios match --only ${only}`)

  const referenceDir = path.join(REPO_ROOT, 'design', 'screenshots', 'windows', set)
  const outputDir = compare ? path.join(REPO_ROOT, '.screenshots', 'windows', set) : referenceDir
  if (compare && !existsSync(referenceDir)) throw new Error(`Reference set not found: ${referenceDir}`)

  const distDir = path.join(tmpdir(), 'quickbar-horizon-capture-dist')
  await build({ root: WINDOWS_ROOT, logLevel: 'warn', build: { outDir: distDir, emptyOutDir: true } })
  const server = await preview({
    root: WINDOWS_ROOT,
    logLevel: 'warn',
    build: { outDir: distDir },
    preview: { host: '127.0.0.1', port: 4179, strictPort: false, open: false },
  })
  const base = server.resolvedUrls.local[0]
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    // Keep the real (thin) scrollbar: it takes layout space in the product.
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: ['--force-color-profile=srgb'],
  })

  const failures = []
  try {
    if (compare) await rm(outputDir, { recursive: true, force: true })
    else if (!only) await rm(referenceDir, { recursive: true, force: true })
    for (const scenario of scenarios) {
      const { image, dom } = await capture(browser, base, scenario)
      const file = path.join(outputDir, `${scenario.name}.png`)
      const domFile = path.join(outputDir, `${scenario.name}.dom.txt`)
      await mkdir(path.dirname(file), { recursive: true })
      await writeFile(file, image)
      await writeFile(domFile, dom)

      if (!compare) {
        console.log(`captured ${scenario.name}`)
        continue
      }
      const referenceFile = path.join(referenceDir, `${scenario.name}.png`)
      const referenceDomFile = path.join(referenceDir, `${scenario.name}.dom.txt`)
      if (!existsSync(referenceFile)) {
        failures.push(`${scenario.name}: no reference image`)
        continue
      }

      const problems = []
      const reference = await readFile(referenceFile)
      if (!reference.equals(image)) {
        const diff = await pixelDiff(browser, reference, image)
        if (diff.pixels !== 0) {
          if (diff.image) await writeFile(file.replace(/\.png$/, '.diff.png'), Buffer.from(diff.image, 'base64'))
          problems.push(diff.pixels < 0 ? `size ${diff.size}` : `${diff.pixels} of ${diff.total} pixels differ`)
        }
      }
      if (existsSync(referenceDomFile)) {
        let referenceDom = await readFile(referenceDomFile, 'utf8')
        for (const [from, to] of domMap) referenceDom = referenceDom.replaceAll(from, to)
        if (referenceDom !== dom) problems.push(`DOM differs at ${firstDomDifference(referenceDom, dom)}`)
      } else {
        problems.push('no reference DOM snapshot')
      }

      if (problems.length) failures.push(`${scenario.name}: ${problems.join('; ')}`)
      else console.log(`identical ${scenario.name}`)
    }

    if (!compare && !only) {
      const manifest = {
        browser: `msedge ${browser.version()}`,
        viewports: VIEWPORTS,
        deviceScaleFactor: 1,
        scenarios: scenarios.map(({ name, viewport, tab, settings, fixture, actions }) => ({
          name,
          viewport,
          tab,
          settings,
          ...(fixture ? { fixture } : {}),
          ...(actions.length ? { actions } : {}),
        })),
      }
      await writeFile(path.join(referenceDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
    }
  } finally {
    await browser.close()
    await new Promise((resolve) => server.httpServer.close(resolve))
    await rm(distDir, { recursive: true, force: true })
  }

  if (compare) {
    if (failures.length) {
      console.error(`\n${failures.length} of ${scenarios.length} scenarios differ:\n  ${failures.join('\n  ')}`)
      console.error(`Actual files and diffs: ${outputDir}`)
      return 1
    }
    console.log(`\nAll ${scenarios.length} scenarios match ${path.relative(REPO_ROOT, referenceDir)} (pixels and DOM).`)
  } else {
    console.log(`\nWrote ${scenarios.length} scenarios to ${path.relative(REPO_ROOT, referenceDir)}.`)
  }
  return 0
}

main()
  .then((code) => {
    process.exitCode = code
  })
  .catch((error) => {
    console.error(error.stack ?? error.message)
    process.exitCode = 1
  })
