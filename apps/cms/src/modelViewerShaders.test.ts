import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The garment's shaders compile in the background (health check 2026-12-03).
 *
 * ⚠️ WHY. A CPU profile of the live garment page (rxps/wine, real Chrome on a GPU, CPU slowed 4x,
 * phone screen) put 978 ms of main-thread self time in ONE function, three.js's `WebGLUniforms`
 * constructor: its `getProgramParameter(…, ACTIVE_UNIFORMS)` is the first question asked of a
 * freshly linked shader program, so the page stood still until the GPU driver finished compiling.
 * model-viewer 4.4.0 never calls three.js's own remedy, `WebGLRenderer.compileAsync` (three r183:
 * "makes use of the KHR_parallel_shader_compile WebGL extension"), so the second change in
 * `patches/@google__model-viewer@4.4.0.patch` calls it at the end of `ModelScene.setupScene()`,
 * before the garment is first drawn.
 *
 * Where it helps: Chrome on a GPU and WebKit offer `KHR_parallel_shader_compile` (checked
 * 2026-12-03, Chrome 158 on Metal and Playwright's WebKit 27.2); software rendering (SwiftShader, as
 * on the Lighthouse runner) does not, and there three.js resolves at once, so nothing changes.
 *
 * What would have to break for these to fail: a `pnpm install` that did not apply the patch, a
 * re-made patch that dropped or moved the call, a patch that shifts the library's lines (its shipped
 * source maps would then point at the wrong code), or a three.js without `compileAsync`.
 */

const CMS_ROOT = join(import.meta.dirname, '..')
const REPO_ROOT = join(CMS_ROOT, '..', '..')
const PACKAGE = '@google/model-viewer'
const read = (path: string) => readFileSync(path, 'utf8')
const VERSION =
  (JSON.parse(read(join(CMS_ROOT, 'package.json'))) as { dependencies?: Record<string, string> })
    .dependencies?.[PACKAGE] ?? ''
const PATCH_FILE = join(REPO_ROOT, 'patches', `@google__model-viewer@${VERSION}.patch`)
const installed = dirname(createRequire(import.meta.url).resolve(`${PACKAGE}/package.json`))
const MODEL_SCENE = join(installed, 'lib', 'three-components', 'ModelScene.js')

/** The call the patch adds, as it reads in the library's source. */
const CALL = /await threeRenderer\.compileAsync\(this, this\.camera\)/

/** The 1-based line of `async setupScene()` and of the line carrying the call. */
function where(source: string) {
  const lines = source.split('\n')
  return {
    setupScene: lines.findIndex((line) => /^\s*async setupScene\(\)\s*\{/.test(line)) + 1,
    call: lines.findIndex((line) => CALL.test(line)) + 1,
    lines,
  }
}

describe('the installed model-viewer compiles a garment’s shaders before drawing it', () => {
  it('has the call, inside setupScene, after the skybox is set: the patch is applied', () => {
    const { setupScene, call, lines } = where(read(MODEL_SCENE))
    expect(
      call,
      `${PACKAGE}@${VERSION} has no compileAsync call: run \`pnpm install\``,
    ).toBeGreaterThan(0)
    expect(setupScene).toBeGreaterThan(0)
    // The call must be in setupScene's own body: the next method starts after it.
    const nextMethod =
      lines.findIndex((line, i) => i >= setupScene && /^\s{4}\S.*\(.*\)\s*\{$/.test(line)) + 1
    expect(call).toBeGreaterThan(setupScene)
    expect(call).toBeLessThan(nextMethod)
    expect(lines[call - 1]).toMatch(/this\.setGroundedSkybox\(\);/)
  })

  it('the check can see a missing call: the unpatched line has none (control)', () => {
    const removed = read(PATCH_FILE)
      .split('\n')
      .filter((line) => line.startsWith('-') && !line.startsWith('---'))
      .find((line) => /setGroundedSkybox/.test(line))
    expect(removed, 'the patch no longer replaces the setGroundedSkybox line').toBeDefined()
    expect(CALL.test(removed ?? '')).toBe(false)
  })

  it('three.js offers compileAsync, so the call does something', () => {
    const three = dirname(createRequire(join(installed, 'package.json')).resolve('three'))
    const renderer = join(three, '..', 'src', 'renderers', 'WebGLRenderer.js')
    expect(read(renderer)).toMatch(/this\.compileAsync = function \( scene, camera/)
  })
})

describe('the patch moves no line of the library', () => {
  it('every hunk keeps its line count, so the shipped source maps stay aligned', () => {
    const hunks = read(PATCH_FILE).match(/^@@ -\d+,\d+ \+\d+,\d+ @@/gm) ?? []
    expect(hunks.length, 'the patch has no hunks').toBeGreaterThan(0)
    for (const hunk of hunks) {
      const [, from, fromCount, to, toCount] = hunk.match(/-(\d+),(\d+) \+(\d+),(\d+)/) ?? []
      expect({ from, fromCount }, hunk).toEqual({ from: to, fromCount: toCount })
    }
  })
})

const ASSETS = join(REPO_ROOT, 'apps', 'viewer', 'dist', 'assets')
const REQUIRE_BUILD = process.env.REQUIRE_BUILD_ARTIFACTS === '1'
const HAS_BUILD = existsSync(ASSETS)

describe('the garment pages’ build carries the call', () => {
  it('a CI step that forgot to build cannot pass this file', () => {
    expect(
      REQUIRE_BUILD && !HAS_BUILD,
      'REQUIRE_BUILD_ARTIFACTS=1 but no apps/viewer/dist/assets',
    ).toBe(false)
  })

  it.skipIf(!HAS_BUILD && !REQUIRE_BUILD)('the model-viewer chunk calls compileAsync', () => {
    const chunks = existsSync(ASSETS)
      ? readdirSync(ASSETS).filter((name) => /^model-viewer-.*\.js$/.test(name))
      : []
    expect(
      chunks.length,
      'no model-viewer-*.js chunk found in apps/viewer/dist/assets',
    ).toBeGreaterThan(0)
    const text = chunks.map((name) => read(join(ASSETS, name))).join('\n')
    expect(text).toMatch(/compileAsync\(this,\s*this\.camera\)/)
  })
})
