import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * VA-10 (visual audit, 2026-10-02): the 3D library prints its own debugging in the visitor's
 * console. `@google/model-viewer` 4.3.1 called `console.log` nine times in its own source
 * ("[$updateSource] BAILING OUT EARLY!", "IntersectionObserver fired!" and the like), and a garment
 * page printed six of them on every visit. 4.4.0 (2026-10-09, its #5182) removed eight of the nine
 * itself; the ninth, "could not acquire 2d context" in `lib/three-components/Renderer.js`, is
 * still there, so the patch is now that one line. The fix is a pnpm patch (`pnpm-workspace.yaml`,
 * `patches/`), not a bundler rule: it reaches the website's Turbopack build, the garment pages' Vite
 * build and the render harness at once, and a frozen install refuses to run if the entry goes
 * missing (ERR_PNPM_LOCKFILE_CONFIG_MISMATCH).
 *
 * This file guards the three ways it can go quietly wrong: the patch is not applied to the library
 * that is installed; the patch grows beyond the one `console.log` line (the library's warnings and
 * errors are its real problem reports and must stay); or the website build, which is what visitors
 * download, carries the message anyway.
 *
 * What would have to break for these to fail: a `pnpm install` that did not apply the patch, a
 * model-viewer upgrade that still prints (or a patch left behind for a library that no longer does),
 * a patch that also removes a warning, or a bundle that did not come from the patched package.
 *
 * ⚠️ IF A FUTURE model-viewer STOPS PRINTING THESE, delete the `patchedDependencies` entry, the patch
 * file, and this file. Re-making the patch for a new version that still prints is in
 * docs/DEPENDENCY-HOLDS.md.
 */

const CMS_ROOT = join(import.meta.dirname, '..')
const REPO_ROOT = join(CMS_ROOT, '..', '..')
const BUILD = join(CMS_ROOT, '.next')
const REQUIRE_BUILD = process.env.REQUIRE_BUILD_ARTIFACTS === '1'
const HAS_BUILD = existsSync(join(BUILD, 'BUILD_ID'))

type Manifest = { version?: string; dependencies?: Record<string, string> }
const read = (path: string) => readFileSync(path, 'utf8')
const manifest = (path: string) => JSON.parse(read(path)) as Manifest

const PACKAGE = '@google/model-viewer'
const VERSION = manifest(join(CMS_ROOT, 'package.json')).dependencies?.[PACKAGE] ?? ''
const PATCH_FILE = join(REPO_ROOT, 'patches', `@google__model-viewer@${VERSION}.patch`)
const installed = dirname(createRequire(import.meta.url).resolve(`${PACKAGE}/package.json`))

/**
 * One fragment of the message the library still prints (4.3.1 printed nine: the other eight were
 * removed upstream in 4.4.0), as it reads in the built code.
 */
const MESSAGES = ['could not acquire 2d context']

/** Text only the library's own warning carries: proof that a bundle holds the library at all. */
const LIBRARY_WARNING = 'Error while trying to present in AR with WebXR'

/** Which of the patched-out messages a piece of built code says. */
const messagesIn = (text: string) => MESSAGES.filter((message) => text.includes(message))

/** 1-based numbers of the lines that call `console.log` (the shape of every call the library makes). */
const consoleLogLines = (source: string) =>
  source
    .split('\n')
    .map((line, index) => (/\bconsole\.log\s*\(/.test(line) ? index + 1 : 0))
    .filter(Boolean)

/** Every `.js` file under a folder, skipping the folders named in `skip`. */
function scripts(dir: string, skip: string[] = []): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return skip.includes(entry.name) ? [] : scripts(path, skip)
    return entry.name.endsWith('.js') ? [path] : []
  })
}

/**
 * The patch's second, deliberate change (health check 2026-12-03): the garment's shaders compile in
 * the background (three.js `compileAsync`) before model-viewer first draws it, instead of the page
 * freezing while they compile. It is appended to an existing line, so it is recognised by that line.
 * `modelViewerShaders.test.ts` guards it; this file only keeps it from hiding a console change.
 */
const SHADER_LINE_REMOVED = /^-\s*this\.setGroundedSkybox\(\);$/
const SHADER_LINE_ADDED = /^\+\s*this\.setGroundedSkybox\(\); .*compileAsync\(this, this\.camera\)/

/**
 * The patch's third, deliberate change (visual audit finding 8, 2026-12-19): the garment's start-up
 * runs in short steps (its size measured in steps, its pictures sent to the graphics card one per
 * task). Seven library lines are extended in place, so they are recognised by those lines.
 * `modelViewerSteps.test.ts` guards it; this file only keeps it from hiding a console change.
 */
const STEP_LINES_REMOVED = [
  /^-import \{ reduceVertices \} from 'three\/examples\/jsm\/utils\/SceneUtils\.js';$/,
  /^-\s*this\.updateBoundingBox\(\);$/,
  /^-\s*await this\.updateFraming\(\);$/,
  /^-\s*updateBoundingBox\(\) \{$/,
  /^-\s*async updateFraming\(\) \{$/,
  /^-\s*Math\.max\(maxRadiusSq, reduceVertices\(mod, radiusSquared, 0\)\);$/,
  /^-\s*maxAspect = Math\.max\(maxAspect, reduceVertices\(mod, horizontalTanFov, 0\)\);$/,
]
const STEP_LINE_ADDED =
  /reduceVerticesInSteps|updateBoundingBoxInSteps|updateFraming\((inSteps = false|true)\)/
const isStepRemoved = (line: string) => STEP_LINES_REMOVED.some((pattern) => pattern.test(line))

/** The patch's own lines, split into what it takes out and what it puts in. */
function patchLines() {
  const lines = read(PATCH_FILE).split('\n')
  const removed = lines.filter((line) => line.startsWith('-') && !line.startsWith('---'))
  const added = lines.filter((line) => line.startsWith('+') && !line.startsWith('+++'))
  const isShaderAdded = (line: string) => SHADER_LINE_ADDED.test(line)
  return {
    // The console part of the patch: everything except the shader line and the step lines.
    removed: removed.filter((line) => !SHADER_LINE_REMOVED.test(line) && !isStepRemoved(line)),
    added: added.filter((line) => !isShaderAdded(line) && !STEP_LINE_ADDED.test(line)),
    shaderLines: {
      removed: removed.filter((line) => SHADER_LINE_REMOVED.test(line)),
      added: added.filter(isShaderAdded),
    },
    stepLines: {
      removed: removed.filter(isStepRemoved),
      added: added.filter((line) => !isShaderAdded(line) && STEP_LINE_ADDED.test(line)),
    },
    files: lines.filter((line) => line.startsWith('+++ b/')).map((line) => line.slice(6)),
  }
}

describe('the installed model-viewer prints nothing of its own (VA-10)', () => {
  it('has no console.log call in its lib/ source: the pnpm patch is applied', () => {
    const calls = scripts(join(installed, 'lib'), ['test']).flatMap((file) =>
      consoleLogLines(read(file)).map((line) => `${file.slice(installed.length + 1)}:${line}`),
    )
    expect(
      calls,
      `${PACKAGE}@${VERSION} still prints through console.log. Run \`pnpm install\`; if the ` +
        'patchedDependencies entry in pnpm-workspace.yaml was removed on purpose, delete this file too.',
    ).toEqual([])
  })

  it('is the version the patch was made for', () => {
    expect(manifest(join(installed, 'package.json')).version).toBe(VERSION)
  })

  it('the scan sees every call the patch removes: it is not blind to the real source lines', () => {
    // The removed lines are the library's own text, copied out by pnpm, so this is the scan run on
    // the unpatched library: the control that says an empty result above means something.
    const { removed } = patchLines()
    expect(removed, 'the patch removes the one console.log statement').toHaveLength(1)
    for (const line of removed) expect(consoleLogLines(line.slice(1)), line).toHaveLength(1)
    for (const fragment of MESSAGES) {
      expect(
        removed.some((line) => line.includes(fragment)),
        `no line the patch removes says "${fragment}"`,
      ).toBe(true)
    }
  })

  it("does not take the library's warnings and errors for noise", () => {
    expect(consoleLogLines("console.warn('No AR Mode can be activated.')")).toEqual([])
    expect(consoleLogLines('console.error(error)')).toEqual([])
    expect(consoleLogLines("  console.log('x')")).toEqual([1])
  })
})

describe('the patch is registered, and does one thing (VA-10)', () => {
  it('is named in pnpm-workspace.yaml for the version both apps pin, and its file is there', () => {
    const workspace = read(join(REPO_ROOT, 'pnpm-workspace.yaml'))
    const entry = `'${PACKAGE}@${VERSION}': patches/@google__model-viewer@${VERSION}.patch`
    expect(workspace, 'patchedDependencies names no patch for this version').toContain(entry)
    expect(existsSync(PATCH_FILE), `${PATCH_FILE} is missing`).toBe(true)
    // Both apps use the one version, so one patch covers both.
    const viewer = manifest(join(REPO_ROOT, 'apps', 'viewer', 'package.json'))
    expect(viewer.dependencies?.[PACKAGE]).toBe(VERSION)
  })

  it('besides the console line, changes only the one shader line, and touches no warning or error', () => {
    // Without this, filtering the shader line out of the checks below could hide any change made on
    // a line that merely looks like it.
    const { shaderLines } = patchLines()
    expect(shaderLines.removed, 'one original line is extended').toHaveLength(1)
    expect(shaderLines.added, 'by one added line').toHaveLength(1)
    expect(shaderLines.added[0]).not.toMatch(/console\.(warn|error|log)/)
  })

  it('the start-up steps extend exactly seven library lines, one for one, and touch no console call', () => {
    const { stepLines } = patchLines()
    expect(stepLines.removed, 'seven original lines are extended').toHaveLength(7)
    expect(stepLines.added, 'by seven added lines').toHaveLength(7)
    for (const pattern of STEP_LINES_REMOVED)
      expect(
        stepLines.removed.filter((line) => pattern.test(line)),
        String(pattern),
      ).toHaveLength(1)
    for (const line of stepLines.added) expect(line).not.toMatch(/console\.(warn|error|log)/)
  })

  it('takes out console.log lines and nothing else, in the library source only', () => {
    // The library's console.warn and console.error are real problem reports (a failed AR hand-off,
    // a missing material): a patch that quietly widened would lose them.
    const { removed, added, files } = patchLines()
    expect(
      removed.every((line) => /^-\s*console\.log\(/.test(line)),
      removed.join('\n'),
    ).toBe(true)
    expect(added, 'one comment in place of each removed line').toHaveLength(removed.length)
    expect(
      added.every((line) => /^\+\s*\/\/ /.test(line)),
      added.join('\n'),
    ).toBe(true)
    expect(
      files.every((file) => file.startsWith('lib/')),
      files.join('\n'),
    ).toBe(true)
  })
})

describe('the website build carries none of the messages (VA-10)', () => {
  const built = () => [...scripts(join(BUILD, 'static')), ...scripts(join(BUILD, 'server'))]

  it('a CI step that forgot to build cannot pass this file', () => {
    expect(REQUIRE_BUILD && !HAS_BUILD, 'REQUIRE_BUILD_ARTIFACTS=1 but no .next/BUILD_ID').toBe(
      false,
    )
  })

  it('finds a message in code that has one, and none in the patched comment: the scan can see', () => {
    expect(messagesIn("a();console.log('could not acquire 2d context');b()")).toEqual([
      'could not acquire 2d context',
    ])
    expect(messagesIn('a();/* debug output removed */b()')).toEqual([])
  })

  it.skipIf(!HAS_BUILD && !REQUIRE_BUILD)(
    'holds the library, so a clean scan below means something',
    () => {
      const holding = built().filter((file) => read(file).includes(LIBRARY_WARNING))
      expect(
        holding.length,
        'no built file holds model-viewer: the scan reads nothing',
      ).toBeGreaterThan(0)
    },
  )

  it.skipIf(!HAS_BUILD && !REQUIRE_BUILD)(
    'keeps the library out of the server code: a Worker is loaded whole, and never draws 3D',
    () => {
      const holding = (dir: string) =>
        scripts(join(BUILD, dir)).filter((file) => read(file).includes(LIBRARY_WARNING))
      expect(holding('static').length, 'the browser scripts hold it').toBeGreaterThan(0)
      expect(
        holding('server').map((file) => file.slice(BUILD.length + 1)),
        'LiveGarment.tsx `loadLibrary` must return before its import when there is no window',
      ).toEqual([])
    },
  )

  it.skipIf(!HAS_BUILD && !REQUIRE_BUILD)(
    'has none of the messages in any script a visitor or the server runs',
    () => {
      const found = built().flatMap((file) =>
        messagesIn(read(file)).map((message) => `${file.slice(BUILD.length + 1)}: ${message}`),
      )
      expect(found, 'the website build prints the library debugging again').toEqual([])
    },
  )
})
