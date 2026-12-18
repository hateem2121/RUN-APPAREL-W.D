import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A garment's start-up runs in short steps (visual audit finding 8, 2026-12-19).
 *
 * ⚠️ WHY. On a phone-speed processor (Chrome, CPU slowed 4x) the live garment page stood still for
 * 465-691 ms on a first visit while model-viewer started the 3D: model-viewer 4.4.0 walks every
 * vertex of the garment three times in one task to measure it (`updateBoundingBox`, then twice in
 * `updateFraming`; ~1.2 M vertices on rxps, mostly topstitch), then sends every picture to the
 * graphics card inside the first draw (rxps 15 pictures, 144-226 ms; r-umj's "17" print 3864x4096
 * alone 106 ms). The third change in `patches/@google__model-viewer@4.4.0.patch` measures the
 * garment in steps of about 8 ms from `setupScene()` only, and uploads each picture of the garment's
 * visible materials in its own task (three.js `initTexture`) before the first draw. Measured with
 * the live rxps model: first-visit blocking 465-691 -> 81-110 ms; the print pixel-identical.
 *
 * Only `setupScene()` measures in steps. model-viewer also re-frames later (`controls.js`, when the
 * camera target changes), and taking the garment off the scene across several tasks there could leave
 * a frame without it; that call keeps the library's single pass. `e2e/start-in-steps-webgl.spec.ts`
 * proves the behaviour in a browser; this file proves the installed library and the build carry it.
 *
 * What would have to break for these to fail: a `pnpm install` that did not apply the patch, a re-made
 * patch that dropped a part, a later re-frame switched to steps, or a build without the change.
 */

const CMS_ROOT = join(import.meta.dirname, '..')
const PACKAGE = '@google/model-viewer'
const read = (path: string) => readFileSync(path, 'utf8')
const installed = dirname(createRequire(import.meta.url).resolve(`${PACKAGE}/package.json`))
const MODEL_SCENE = join(installed, 'lib', 'three-components', 'ModelScene.js')
const CONTROLS = join(installed, 'lib', 'features', 'controls.js')

/** The body of one method of ModelScene, from its first line to the next method's. */
function method(source: string, head: RegExp) {
  const lines = source.split('\n')
  const start = lines.findIndex((line) => head.test(line))
  const end = lines.findIndex((line, i) => i > start && /^\s{4}\S.*\(.*\)\s*\{/.test(line))
  return start < 0 ? '' : lines.slice(start, end < 0 ? undefined : end).join('\n')
}

describe('the installed model-viewer starts a garment in short steps', () => {
  const source = read(MODEL_SCENE)

  it('setupScene measures the garment in steps, then frames it in steps', () => {
    const body = method(source, /^\s*async setupScene\(\)\s*\{/)
    expect(body, `${PACKAGE} has no setupScene: run \`pnpm install\``).not.toBe('')
    expect(body).toMatch(/await this\.updateBoundingBoxInSteps\(\);/)
    expect(body).toMatch(/await this\.updateFraming\(true\);/)
    expect(body, 'the single-pass measure is back in setupScene').not.toMatch(
      /this\.updateBoundingBox\(\);/,
    )
  })

  it('setupScene sends each picture in its own task, after the shaders, before the first draw', () => {
    const body = method(source, /^\s*async setupScene\(\)\s*\{/)
    const shaders = body.indexOf('compileAsync(this, this.camera)')
    const pictures = body.search(
      /for \(const texture of textures\) \{ await yieldToPage\(\); threeRenderer\.initTexture\(texture\); \}/,
    )
    expect(shaders, 'the compileAsync call is gone').toBeGreaterThan(0)
    expect(pictures, 'the one-picture-per-task loop is gone').toBeGreaterThan(shaders)
    // The loop shares a line with the shader call, which ends in a `//` note. Written after that note,
    // the loop was a comment: present in the text, absent from the build (found by the e2e, 2026-12-19).
    const line = body.split('\n').find((l) => l.includes('initTexture(texture)')) ?? ''
    const note = line.indexOf('//')
    expect(
      note === -1 || note > line.indexOf('initTexture(texture)'),
      'the loop sits inside a // comment',
    ).toBe(true)
  })

  it('the stepped measure is the library walk, yielding to the page between steps', () => {
    expect(source).toMatch(/async function reduceVerticesInSteps\(object, func, initialValue\)/)
    expect(source).toMatch(/performance\.now\(\) - stepStart > STEP_MS\) \{ await yieldToPage\(\);/)
    expect(source).toMatch(/const STEP_MS = 8;/)
    // A hidden tab has nobody to answer, and its timers are throttled: no waiting there.
    expect(source).toMatch(/self\.document\?\.hidden \? Promise\.resolve\(\)/)
  })

  it('a later re-frame keeps the single pass (controls.js passes no argument)', () => {
    expect(read(CONTROLS)).toMatch(/await scene\.updateFraming\(\);/)
    const framing = method(source, /^\s*async updateFraming\(inSteps = false\)\s*\{/)
    expect(framing, 'updateFraming lost its inSteps switch').not.toBe('')
    expect(framing.match(/inSteps \? await reduceVerticesInSteps\(/g)).toHaveLength(2)
    expect(framing.match(/: reduceVertices\(mod, /g)).toHaveLength(2)
  })

  it('the check can see a missing change: the unpatched library has none of it (control)', () => {
    const unpatched = read(
      join(CMS_ROOT, '..', '..', 'patches', '@google__model-viewer@4.4.0.patch'),
    )
      .split('\n')
      .filter((line) => line.startsWith('-') && !line.startsWith('---'))
      .join('\n')
    expect(unpatched).toMatch(/^-\s*this\.updateBoundingBox\(\);$/m)
    expect(unpatched).not.toMatch(/InSteps|initTexture/)
  })
})

const ASSETS = join(CMS_ROOT, '..', 'viewer', 'dist', 'assets')
const REQUIRE_BUILD = process.env.REQUIRE_BUILD_ARTIFACTS === '1'
const HAS_BUILD = existsSync(ASSETS)

describe('the garment pages’ build carries the steps', () => {
  it('a CI step that forgot to build cannot pass this file', () => {
    expect(
      REQUIRE_BUILD && !HAS_BUILD,
      'REQUIRE_BUILD_ARTIFACTS=1 but no apps/viewer/dist/assets',
    ).toBe(false)
  })

  it.skipIf(!HAS_BUILD && !REQUIRE_BUILD)('the model-viewer chunk measures in steps', () => {
    const chunks = existsSync(ASSETS)
      ? readdirSync(ASSETS).filter((name) => /^model-viewer-.*\.js$/.test(name))
      : []
    expect(chunks.length, 'no model-viewer-*.js chunk in apps/viewer/dist/assets').toBeGreaterThan(
      0,
    )
    const text = chunks.map((name) => read(join(ASSETS, name))).join('\n')
    // Booleans, not toMatch: a failing match would print the whole 1 MB chunk.
    expect(text.includes('updateBoundingBoxInSteps()'), 'no stepped measure in the chunk').toBe(
      true,
    )
    expect(/\.updateFraming\((?:!0|true)\)/.test(text), 'no stepped framing in the chunk').toBe(
      true,
    )
    expect(
      /for\(let [\w$]+ of [\w$]+\)await [\w$]+\(\),[\w$]+\.initTexture\([\w$]+\)/.test(text),
      'no one-picture-per-task loop in the chunk',
    ).toBe(true)
  })
})
