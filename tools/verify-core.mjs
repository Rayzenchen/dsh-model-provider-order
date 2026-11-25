#!/usr/bin/env node
/**
 * Verification suite for `@local/dsh-model-provider-order`.
 *
 * Runs without a browser, DSH, or any installed dependency:
 *  - the published manifest, locale metadata, detail image and docs;
 *  - the static hygiene rules this plugin promises (theme tokens only, no
 *    Harness Client package imports, no DOM outside its own slot surfaces);
 *  - the three pure ordering helpers, loaded by evaluating `client.js` in a
 *    sandbox and reading its `__internals` test seam.
 *
 * Usage: node tools/verify-core.mjs
 */
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => readFileSync(join(ROOT, path), 'utf8')

let passed = 0
const failures = []

/**
 * Run one assertion group and record its result.
 * @param {string} name - what is being asserted.
 * @param {() => void} run - the assertions.
 */
function check(name, run) {
  try {
    run()
    passed += 1
  } catch (error) {
    failures.push({ name, error })
  }
}

/**
 * Compare arrays across the vm realm boundary: values built inside the sandbox
 * carry that realm's Array prototype, which strict deepEqual rejects.
 * @param {unknown} actual - the sandbox value.
 * @param {unknown[]} expected - the test-realm expectation.
 */
function expectArray(actual, expected) {
  assert.deepEqual(Array.from(actual), expected)
}

/* ------------------------------------------------------------------ *
 * Manifest and published files
 * ------------------------------------------------------------------ */

const manifest = JSON.parse(read('package.json'))

check('manifest: identity', () => {
  assert.equal(manifest.name, '@local/dsh-model-provider-order')
  assert.equal(manifest.version, '1.0.0')
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.license, 'MIT')
  assert.equal(manifest.private, true)
})

check('manifest: engines match the checked DSH release', () => {
  assert.equal(manifest.engines.dsh, '>=0.2.2-rc.3 <0.3.0')
  assert.equal(manifest.engines.node, '>=20')
  assert.equal(manifest.engines.dsh.includes('0.2.2'), true)
})

check('manifest: repository points at the published home', () => {
  assert.equal(manifest.repository.type, 'git')
  assert.equal(manifest.repository.url, 'git+https://github.com/Rayzenchen/dsh-model-provider-order.git')
  assert.equal(manifest.homepage, 'https://github.com/Rayzenchen/dsh-model-provider-order#readme')
  assert.equal(manifest.bugs.url, 'https://github.com/Rayzenchen/dsh-model-provider-order/issues')
})

check('manifest: bundle and client declarations', () => {
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  assert.deepEqual(manifest.dsh.client.inject, [
    '@deepseek-ai/dsh-client-ui-settings',
    '@deepseek-ai/dsh-client-ui-settings-models',
  ])
})

check('manifest: exports expose the runtime, locales and icon', () => {
  assert.equal(manifest.exports['.'], './index.js')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.equal(manifest.exports['./icon'], './icon.svg')
})

check('manifest: every published file exists', () => {
  for (const entry of manifest.files) {
    if (entry.includes('*')) continue
    assert.equal(existsSync(join(ROOT, entry)), true, `missing published file: ${entry}`)
  }
  for (const required of ['LICENSE', 'README.md', 'README.en.md', 'CHANGELOG.md', 'icon.svg', 'docs']) {
    assert.equal(manifest.files.includes(required), true, `files[] omits ${required}`)
    assert.equal(existsSync(join(ROOT, required)), true, `missing ${required}`)
  }
  assert.equal(manifest.files.includes('tools/*.mjs'), true, 'files[] omits the verification suite')
  assert.equal(existsSync(join(ROOT, 'tools/verify-core.mjs')), true)
})

check('manifest: keywords and description describe the plugin', () => {
  assert.equal(manifest.keywords.includes('dsh-plugin'), true)
  assert.equal(manifest.keywords.includes('deepseek-harness'), true)
  assert.equal(manifest.description.length > 40, true)
})

check('bundle patch inserts exactly one row with the settings namespace', () => {
  const patch = read('cordis.patch.yml')
  assert.match(patch, /^- insert:/m)
  assert.match(patch, /id: model-provider-order/)
  assert.match(patch, /name: '@local\/dsh-model-provider-order'/)
  assert.equal((patch.match(/^\s+- id:/gm) ?? []).length, 1)
})

check('host half declares the volatile order field', () => {
  const source = read('index.js')
  assert.match(source, /export const name = 'model-provider-order'/)
  assert.match(source, /export const Config = Schema\.object/)
  assert.match(source, /providerOrder: Schema\.array\(Schema\.string\(\)\)/)
  assert.match(source, /\.volatile\(\)/)
  assert.match(source, /export function apply/)
})

check('license is MIT with the project holder', () => {
  const license = read('LICENSE')
  assert.match(license, /^MIT License/)
  assert.match(license, /Copyright \(c\) 2026 Rayzenchen/)
  assert.match(license, /THE SOFTWARE IS PROVIDED "AS IS"/)
})

/* ------------------------------------------------------------------ *
 * Locale metadata
 * ------------------------------------------------------------------ */

const LOCALES = ['de', 'en', 'es', 'fr', 'ja', 'pt', 'ru', 'zh']
const localeFiles = readdirSync(join(ROOT, 'locale')).filter(name => name.endsWith('.json')).sort()

check('locale: the eight shipped languages are present', () => {
  assert.deepEqual(localeFiles, LOCALES.map(locale => `${locale}.json`).sort())
})

for (const locale of LOCALES) {
  check(`locale ${locale}: title, description and no stray invisible characters`, () => {
    const text = read(`locale/${locale}.json`)
    const parsed = JSON.parse(text)
    assert.equal(typeof parsed.meta.title, 'string')
    assert.equal(parsed.meta.title.trim().length > 0, true)
    assert.equal(typeof parsed.meta.description, 'string')
    assert.equal(parsed.meta.description.length > 80, true)
    assert.equal(/[\u200B\uFEFF]/.test(text), false)
  })
}

check('locale: zh and en declare their own detail document', () => {
  for (const [locale, document] of [['zh', 'docs/DETAIL.zh.md'], ['en', 'docs/DETAIL.md']]) {
    const parsed = JSON.parse(read(`locale/${locale}.json`))
    assert.equal(parsed.meta.detail, document)
    assert.equal(existsSync(join(ROOT, document)), true)
  }
})

check('locale: other languages fall back to an existing document when declared', () => {
  for (const locale of LOCALES.filter(name => name !== 'zh' && name !== 'en')) {
    const parsed = JSON.parse(read(`locale/${locale}.json`))
    if (parsed.meta.detail === undefined) continue
    assert.equal(existsSync(join(ROOT, parsed.meta.detail)), true, `${locale} detail is missing`)
    assert.match(parsed.meta.detail, /^docs\/DETAIL(\.[a-z]+)?\.md$/)
  }
})

check('locale: package.json meta mirrors the Chinese page copy', () => {
  const zh = JSON.parse(read('locale/zh.json')).meta
  assert.equal(manifest.meta.title, zh.title)
  assert.equal(manifest.meta.description, zh.description)
})

/* ------------------------------------------------------------------ *
 * Detail document and artwork
 * ------------------------------------------------------------------ */

for (const document of ['docs/DETAIL.md', 'docs/DETAIL.zh.md']) {
  check(`${document}: exactly one image line beside the document`, () => {
    const lines = read(document).split('\n').filter(line => line.trim().length > 0)
    assert.equal(lines.length, 1)
    assert.match(lines[0], /^!\[.+\]\(preview\.svg\)$/)
    assert.equal(existsSync(join(ROOT, 'docs/preview.svg')), true)
  })
}

/**
 * Assert one SVG is self-contained artwork of the declared size.
 * @param {string} path - SVG path relative to the package root.
 * @param {{ width: string, height: string, viewBox: string }} size - expected geometry.
 */
function checkSvg(path, size) {
  check(`${path}: self-contained artwork with the declared geometry`, () => {
    const svg = read(path)
    assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    assert.match(svg, new RegExp(`width="${size.width}"`))
    assert.match(svg, new RegExp(`height="${size.height}"`))
    assert.match(svg, new RegExp(`viewBox="${size.viewBox}"`))
    for (const banned of ['<text', '<style', '<script', 'foreignObject', '<image']) {
      assert.equal(svg.includes(banned), false, `${path} must not contain ${banned}`)
    }
  })
}

checkSvg('icon.svg', { width: '36', height: '36', viewBox: '0 0 36 36' })
checkSvg('docs/preview.svg', { width: '640', height: '300', viewBox: '0 0 640 300' })

/* ------------------------------------------------------------------ *
 * Documentation
 * ------------------------------------------------------------------ */

check('README: both languages document install and limits', () => {
  for (const file of ['README.md', 'README.en.md']) {
    const text = read(file)
    assert.match(text, /github:Rayzenchen\/dsh-model-provider-order#v1\.0\.0/)
    assert.match(text, /MIT/)
    assert.match(text, /providerOrder/)
    assert.match(text, /DeepSeek/)
  }
})

check('CHANGELOG: latest entry is 1.0.0', () => {
  const changelog = read('CHANGELOG.md')
  assert.match(changelog, /^## \[1\.0\.0\]/m)
})

/* ------------------------------------------------------------------ *
 * Client half: static hygiene
 * ------------------------------------------------------------------ */

const clientSource = read('client.js')

check('client: registers under the package name', () => {
  assert.match(clientSource, /window\.__ModuleLoader__\.load\(\{/)
  assert.match(clientSource, /id: '@local\/dsh-model-provider-order'/)
  assert.match(clientSource, /inject: \['slots', 'configForms'\]/)
})

check('client: uses only the two Models-page seats', () => {
  assert.match(clientSource, /settings\.models\.provider-card/)
  assert.match(clientSource, /settings\.models\.footer/)
  assert.equal(clientSource.includes("require('@deepseek-ai/"), false, 'no Harness Client package imports')
  assert.equal(clientSource.includes('document.body.appendChild'), false, 'no DOM appended to the body')
})

check('client: styles stay on theme tokens', () => {
  const tokens = new Set(clientSource.match(/--dsw-[a-z0-9-]+/g) ?? [])
  const extra = new Set(['--dsw-focus-ring-color', '--dsw-focus-ring-width', '--dsw-radius-sm'])
  for (const token of tokens) {
    assert.equal(
      token.startsWith('--dsw-alias-') || extra.has(token),
      true,
      `unexpected design token: ${token}`,
    )
  }
})

/* ------------------------------------------------------------------ *
 * Client half: pure ordering helpers
 * ------------------------------------------------------------------ */

const React = {
  createElement: () => null,
  useLayoutEffect: () => undefined,
  useRef: () => ({ current: null }),
  useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => undefined,
}

/** Evaluate client.js in a sandbox and return its plugin object. */
function loadPlugin() {
  let definition
  const sandbox = {
    window: { __ModuleLoader__: { load: (value) => { definition = value } } },
    document: { createElement: () => ({ setAttribute() {}, remove() {}, style: {} }), head: { appendChild() {} } },
    navigator: { language: 'zh-CN' },
    console,
  }
  vm.createContext(sandbox)
  vm.runInContext(clientSource, sandbox)
  assert.equal(typeof definition, 'object')
  const requireStub = (name) => {
    if (name === 'react') return React
    throw new Error(`unexpected client import: ${name}`)
  }
  return definition.factory(requireStub)
}

const plugin = loadPlugin()
const {
  PINNED_PROVIDER_IDS, isPinnedProvider, normalizeSavedOrder, planOrder, reorderProviderGroups,
} = plugin.__internals

const SLOTS = ['deepseek-account', 'deepseek-official', 'opencode-go', 'mistral']

check('plugin: exposes the drag layer and a test seam', () => {
  assert.equal(typeof plugin.apply, 'function')
  expectArray(plugin.inject, ['slots', 'configForms'])
  assert.equal(plugin.__internals !== null && typeof plugin.__internals === 'object', true)
})

check('pinned: the picker pair, frozen and exact', () => {
  assert.deepEqual([...PINNED_PROVIDER_IDS], ['deepseek-account', 'deepseek-official'])
  assert.equal(Object.isFrozen(PINNED_PROVIDER_IDS), true)
  assert.equal(isPinnedProvider('deepseek-account'), true)
  assert.equal(isPinnedProvider('deepseek-official'), true)
  assert.equal(isPinnedProvider('deepseek'), false)
  assert.equal(isPinnedProvider(''), false)
  assert.equal(isPinnedProvider(undefined), false)
})

check('normalizeSavedOrder: trims, dedupes, drops pinned and non-strings', () => {
  expectArray(
    normalizeSavedOrder([' mistral ', 'mistral', 'deepseek-account', '', '   ', 7, null, 'opencode-go']),
    ['mistral', 'opencode-go'],
  )
  expectArray(normalizeSavedOrder('mistral'), [])
  expectArray(normalizeSavedOrder(undefined), [])
  expectArray(normalizeSavedOrder([]), [])
})

check('planOrder: no saved order keeps the shipped arrangement', () => {
  expectArray(planOrder(SLOTS, []), SLOTS)
})

check('planOrder: pinned rows always lead in their shipped order', () => {
  expectArray(
    planOrder(['opencode-go', 'deepseek-official', 'mistral', 'deepseek-account'], ['mistral']),
    ['deepseek-account', 'deepseek-official', 'mistral', 'opencode-go'],
  )
  expectArray(
    planOrder(SLOTS, ['deepseek-official', 'mistral']),
    ['deepseek-account', 'deepseek-official', 'mistral', 'opencode-go'],
  )
})

check('planOrder: saved order arranges the movable rows', () => {
  expectArray(
    planOrder(SLOTS, ['mistral']),
    ['deepseek-account', 'deepseek-official', 'mistral', 'opencode-go'],
  )
  expectArray(
    planOrder(SLOTS, ['mistral', 'opencode-go']),
    ['deepseek-account', 'deepseek-official', 'mistral', 'opencode-go'],
  )
  expectArray(
    planOrder(SLOTS, ['mistral', 'missing', 'opencode-go']),
    ['deepseek-account', 'deepseek-official', 'mistral', 'opencode-go'],
  )
})

check('planOrder: unmanaged slots keep their own place', () => {
  expectArray(planOrder(['mistral', null, 'opencode-go'], ['opencode-go']), ['opencode-go', null, 'mistral'])
  expectArray(planOrder([null, 'mistral', 'opencode-go'], ['opencode-go']), [null, 'opencode-go', 'mistral'])
})

check('planOrder: single movable row is stable', () => {
  expectArray(planOrder(['deepseek-account', 'deepseek-official', 'mistral'], ['mistral']), [
    'deepseek-account', 'deepseek-official', 'mistral',
  ])
})

check('planOrder: idempotent and never loses a provider', () => {
  const once = planOrder(SLOTS, ['mistral', 'opencode-go'])
  assert.deepEqual(planOrder(once, ['mistral', 'opencode-go']), once)
  assert.deepEqual([...once].sort(), [...SLOTS].sort())
})

check('reorderProviderGroups: saved groups first, pinned pair left for the picker', () => {
  const groups = [
    { id: 'deepseek-official' }, { id: 'deepseek-account' },
    { id: 'opencode-go' }, { id: 'mistral' }, { id: 'pinai' },
  ]
  const ordered = reorderProviderGroups(groups, ['mistral'])
  expectArray(ordered.map(group => group.id), ['mistral', 'deepseek-official', 'deepseek-account', 'opencode-go', 'pinai'])
  assert.equal(groups.map(group => group.id)[0], 'deepseek-official', 'input must not be mutated')
  assert.equal(ordered.length, groups.length)
})

check('reorderProviderGroups: identity when nothing moves (no republish loop)', () => {
  const groups = [{ id: 'mistral' }, { id: 'opencode-go' }]
  assert.equal(reorderProviderGroups(groups, []), groups)
  assert.equal(reorderProviderGroups(groups, ['mistral']), groups)
  const once = reorderProviderGroups([{ id: 'opencode-go' }, { id: 'mistral' }], ['mistral'])
  assert.equal(reorderProviderGroups(once, ['mistral']), once)
})

check('reorderProviderGroups: unknown ids are ignored', () => {
  const groups = [{ id: 'mistral' }, { id: 'opencode-go' }]
  const ordered = reorderProviderGroups(groups, ['missing', 'opencode-go'])
  expectArray(ordered.map(group => group.id), ['opencode-go', 'mistral'])
})

/* ------------------------------------------------------------------ *
 * Summary
 * ------------------------------------------------------------------ */

if (failures.length > 0) {
  console.error(`verify-core: ${failures.length} failed, ${passed} passed\n`)
  for (const { name, error } of failures) {
    console.error(`✗ ${name}`)
    console.error(`  ${String(error && error.message ? error.message : error).replace(/\n/g, '\n  ')}\n`)
  }
  process.exit(1)
}

console.log(`verify-core: ${passed} checks passed`)
