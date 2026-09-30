#!/usr/bin/env node
// Imports Lucide icon geometry into design/icons/lucide.json, the single icon
// source for every platform. Geometry is copied verbatim from an installed
// lucide-react package so the Windows build renders byte-identical SVG.
//
// Usage:
//   node tools/import-icons.mjs --from <path/to/node_modules/lucide-react> [icon-name ...]
//
// With no icon names, every icon already listed in lucide.json is refreshed.

import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUTPUT = path.join(ROOT, 'design', 'icons', 'lucide.json')
const LICENSE_OUTPUT = path.join(ROOT, 'design', 'icons', 'LICENSE.lucide')
const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function parseArgs(argv) {
  const names = []
  let from = null
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--from') {
      from = argv[index + 1]
      index += 1
    } else {
      names.push(argument)
    }
  }
  if (!from) throw new Error('Missing --from <path/to/node_modules/lucide-react>')
  return { from: path.resolve(from), names }
}

async function readExisting() {
  if (!existsSync(OUTPUT)) return { icons: {} }
  return JSON.parse(await readFile(OUTPUT, 'utf8'))
}

function normalizeNode([tag, attributes]) {
  // `key` exists only for React reconciliation and never reaches the DOM.
  const { key: _key, ...rest } = attributes
  const sorted = Object.fromEntries(Object.entries(rest).map(([name, value]) => [name, String(value)]))
  return [tag, sorted]
}

async function main() {
  const { from, names } = parseArgs(process.argv.slice(2))
  const packageJson = JSON.parse(await readFile(path.join(from, 'package.json'), 'utf8'))
  const existing = await readExisting()
  const requested = [...new Set([...Object.keys(existing.icons ?? {}), ...names])].sort()

  const icons = {}
  for (const name of requested) {
    if (!NAME_PATTERN.test(name)) throw new Error(`Invalid Lucide icon name: ${name}`)
    const modulePath = path.join(from, 'dist', 'esm', 'icons', `${name}.mjs`)
    if (!existsSync(modulePath)) throw new Error(`Lucide icon not found: ${name} (${modulePath})`)
    const module = await import(pathToFileURL(modulePath).href)
    if (!Array.isArray(module.__iconNode)) throw new Error(`Unexpected module format for ${name}`)
    icons[name] = module.__iconNode.map(normalizeNode)
  }

  const document = {
    source: 'lucide-react',
    version: packageJson.version,
    license: packageJson.license,
    icons,
  }
  await writeFile(OUTPUT, `${JSON.stringify(document, null, 2)}\n`)
  await copyFile(path.join(from, 'LICENSE'), LICENSE_OUTPUT)
  console.log(`Wrote ${requested.length} icons from lucide-react ${packageJson.version}`)
}

main().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
