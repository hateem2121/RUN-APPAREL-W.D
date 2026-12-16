import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Every test that gates on `chromiumAvailable` or reads `REQUIRE_CHROMIUM` must:
 *   1. read `REQUIRE_CHROMIUM` so a missing browser fails closed when required,
 *   2. be named by a package script that sets `REQUIRE_CHROMIUM=1`, and
 *   3. be run by `.github/workflows/ci.yml` inside a job with a Playwright `container:` image.
 *
 * WHY. `verify-tests` runs on a plain runner with no Playwright Chromium, so Chromium-gated
 * Vitest files skip cleanly there. Until 2026-12-15, `tools/asset-pipeline/src/uv-remap.browser.test.ts`
 * and `tools/asset-pipeline/src/posters.test.ts` skipped with `describe.skipIf(!chromiumAvailable)`
 * and no fail-closed guard, while the containerized `artwork` job ran only
 * `src/instruments.browser.test.ts`. Both omitted suites exited 0 without ever executing in CI.
 *
 * Mirrors `apps/cms/src/builtArtifactsWiring.test.ts`: comments in `ci.yml` are stripped before
 * matching so prose naming a script never counts as running it.
 */

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..')
const FLAG = 'REQUIRE_CHROMIUM'
const PROBE = 'chromiumAvailable'
const SELF = 'apps/cms/src/chromiumTestsWiring.test.ts'

type SourceFile = { path: string; text: string }
type Pkg = { dir: string; name: string; scripts: Record<string, string> }
type FlaggedScript = { pkg: Pkg; script: string; tests: string[] }
type Reader = { path: string; readsFlag: boolean }

function repoFiles(): string[] {
  return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean)
}

/** Test files referencing `REQUIRE_CHROMIUM` or `chromiumAvailable` (excluding this guard). */
function chromiumReaders(files: SourceFile[]): Reader[] {
  return files
    .filter(
      (f) =>
        /\.test\.tsx?$/.test(f.path) &&
        f.path !== SELF &&
        (f.text.includes(FLAG) || f.text.includes(PROBE)),
    )
    .map((f) => ({ path: f.path, readsFlag: f.text.includes(FLAG) }))
    .sort((a, b) => a.path.localeCompare(b.path))
}

/** Package scripts setting `REQUIRE_CHROMIUM=1` and the repo-relative test files they name. */
function flaggedScripts(pkgs: Pkg[]): FlaggedScript[] {
  const out: FlaggedScript[] = []
  for (const pkg of pkgs) {
    for (const [script, command] of Object.entries(pkg.scripts)) {
      if (!new RegExp(`\\b${FLAG}=1\\b`).test(command)) continue
      const tests = command
        .split(/\s+/)
        .filter((token) => /\.test\.tsx?$/.test(token))
        .map((token) => posix.normalize(posix.join(pkg.dir, token)))
      out.push({ pkg, script, tests })
    }
  }
  return out
}

/**
 * Is `pkg`'s `script` invoked by a non-comment `ci.yml` line inside a job that declares a
 * Playwright `container:` image? Line-based like `builtArtifactsWiring.test.ts` so no
 * workspace needs a YAML parser dependency.
 */
function runInPlaywrightContainer(ciSource: string, pkg: Pkg, script: string): boolean {
  const lines = ciSource.split('\n').filter((line) => !/^\s*#/.test(line))
  const escaped = script.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const invocation =
    pkg.dir === '.'
      ? new RegExp(`\\bpnpm\\s+(run\\s+)?${escaped}(\\s|$)`)
      : new RegExp(
          `\\bpnpm\\s+(--filter|-F)\\s+${pkg.name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}\\s+(run\\s+)?${escaped}(\\s|$)`,
        )
  let inContainerBlock = false
  let hasPlaywrightContainer = false
  for (const line of lines) {
    if (/^ {2}[A-Za-z0-9_-]+:\s*$/.test(line)) {
      inContainerBlock = false
      hasPlaywrightContainer = false
      continue
    }
    if (/^ {4}container:\s*$/.test(line)) {
      inContainerBlock = true
      continue
    }
    if (/^ {4}container:\s*\S*playwright:/.test(line)) {
      inContainerBlock = false
      hasPlaywrightContainer = true
      continue
    }
    if (inContainerBlock) {
      if (/^ {6,}image:\s*\S*playwright:/.test(line)) hasPlaywrightContainer = true
      else if (/^ {4}[A-Za-z0-9_-]+:/.test(line)) inContainerBlock = false
    }
    if (hasPlaywrightContainer && invocation.test(line)) return true
  }
  return false
}

/** Every Chromium-gated test that is missing a fail-closed guard or containerized CI step. */
function uncovered(readers: Reader[], scripts: FlaggedScript[], ciSource: string): string[] {
  const problems: string[] = []
  for (const s of scripts) {
    if (s.tests.length === 0) {
      problems.push(
        `${s.pkg.dir}/package.json "${s.script}" sets ${FLAG}=1 but names no *.test.ts file`,
      )
    }
  }
  const live = scripts.filter((s) => runInPlaywrightContainer(ciSource, s.pkg, s.script))
  for (const reader of readers) {
    if (!reader.readsFlag) {
      problems.push(
        `${reader.path}: checks ${PROBE} without reading ${FLAG}, so it skips silently when Chromium is missing`,
      )
    }
    const naming = scripts.filter((s) => s.tests.includes(reader.path))
    if (naming.length === 0) {
      problems.push(
        `${reader.path}: no package script sets ${FLAG}=1 and names it, so it skips on every CI run`,
      )
    } else if (!live.some((s) => s.tests.includes(reader.path))) {
      const names = naming.map((s) => `${s.pkg.name} ${s.script}`).join(', ')
      problems.push(
        `${reader.path}: named by ${names}, but no Playwright-containerized ci.yml job runs that script`,
      )
    }
  }
  return problems
}

function loadRepo(): { readers: Reader[]; scripts: FlaggedScript[]; ci: string } {
  const files = repoFiles()
  const sources = files
    .filter((p) => /\.test\.tsx?$/.test(p))
    .map((path) => ({ path, text: readFileSync(join(REPO_ROOT, path), 'utf8') }))
  const pkgs = files
    .filter((p) => p === 'package.json' || p.endsWith('/package.json'))
    .map((p) => {
      const json = JSON.parse(readFileSync(join(REPO_ROOT, p), 'utf8')) as {
        name?: string
        scripts?: Record<string, string>
      }
      return { dir: dirname(p), name: json.name ?? '', scripts: json.scripts ?? {} }
    })
  const ci = readFileSync(join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')
  return { readers: chromiumReaders(sources), scripts: flaggedScripts(pkgs), ci }
}

describe('REQUIRE_CHROMIUM tests are wired into a Playwright-containerized CI job', () => {
  const repo = loadRepo()

  it('every Chromium-gated test reads REQUIRE_CHROMIUM and runs in a Playwright container in CI', () => {
    expect(uncovered(repo.readers, repo.scripts, repo.ci)).toEqual([])
  })

  it('actually found the asset-pipeline Chromium tests and script (not vacuous)', () => {
    const paths = repo.readers.map((r) => r.path)
    expect(paths).toContain('tools/asset-pipeline/src/instruments.browser.test.ts')
    expect(paths).toContain('tools/asset-pipeline/src/uv-remap.browser.test.ts')
    expect(paths).toContain('tools/asset-pipeline/src/posters.test.ts')
    expect(repo.readers.length).toBeGreaterThanOrEqual(3)
    expect(repo.scripts.map((s) => s.script)).toContain('test:browser')
  })
})

describe('negative control: the Chromium wiring check fails on each broken link', () => {
  const pipeline: Pkg = {
    dir: 'tools/asset-pipeline',
    name: '@run-apparel/asset-pipeline',
    scripts: {
      'test:browser': `${FLAG}=1 vitest run src/a.browser.test.ts`,
    },
  }
  const readers: Reader[] = [
    { path: 'tools/asset-pipeline/src/a.browser.test.ts', readsFlag: true },
    { path: 'tools/asset-pipeline/src/b.browser.test.ts', readsFlag: true },
  ]
  const good = [
    'jobs:',
    '  artwork:',
    '    runs-on: ubuntu-26.04',
    '    container:',
    '      image: mcr.microsoft.com/playwright:v1.65.2-noble@sha256:deadbeef',
    '    steps:',
    '      - name: Asset pipeline browser tests',
    '        run: pnpm --filter @run-apparel/asset-pipeline test:browser',
  ].join('\n')

  it('passes the complete wiring (positive control for the fixture)', () => {
    const full: Pkg = {
      ...pipeline,
      scripts: {
        'test:browser': `${FLAG}=1 vitest run src/a.browser.test.ts src/b.browser.test.ts`,
      },
    }
    expect(uncovered(readers, flaggedScripts([full]), good)).toEqual([])
  })

  it('fails naming an omitted test file', () => {
    const problems = uncovered(readers, flaggedScripts([pipeline]), good)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('tools/asset-pipeline/src/b.browser.test.ts')
    expect(problems[0]).toContain('no package script')
  })

  it('fails when a test checks chromiumAvailable without REQUIRE_CHROMIUM', () => {
    const unguarded: Reader[] = [
      { path: 'tools/asset-pipeline/src/a.browser.test.ts', readsFlag: false },
    ]
    const problems = uncovered(unguarded, flaggedScripts([pipeline]), good)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('without reading REQUIRE_CHROMIUM')
  })

  it('fails when only a comment in ci.yml names the script', () => {
    const commented = good.replace(
      '        run: pnpm --filter @run-apparel/asset-pipeline test:browser',
      '        # run: pnpm --filter @run-apparel/asset-pipeline test:browser',
    )
    expect(commented).not.toBe(good)
    const problems = uncovered([readers[0]!], flaggedScripts([pipeline]), commented)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('no Playwright-containerized ci.yml job')
  })

  it('fails when the step runs in a non-containerized job', () => {
    const uncontainerized = [
      'jobs:',
      '  verify-tests:',
      '    runs-on: ubuntu-26.04',
      '    steps:',
      '      - name: Asset pipeline browser tests',
      '        run: pnpm --filter @run-apparel/asset-pipeline test:browser',
    ].join('\n')
    const problems = uncovered([readers[0]!], flaggedScripts([pipeline]), uncontainerized)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('no Playwright-containerized ci.yml job')
  })

  it('refuses a script that sets REQUIRE_CHROMIUM=1 but names no test file', () => {
    const bare: Pkg = {
      ...pipeline,
      scripts: { 'test:browser': `${FLAG}=1 vitest run` },
    }
    expect(uncovered([], flaggedScripts([bare]), good)[0]).toContain('names no *.test.ts file')
  })
})
