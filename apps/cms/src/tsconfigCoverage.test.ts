import { execFile, execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'

const execFileAsync = promisify(execFile)

/**
 * Guard two silent TypeScript config drift modes across the monorepo:
 *
 * 1. UNCHECKED TYPESCRIPT FILES. Until 2026-12-15, 160 of 1,563 tracked non-.d.ts
 *    TypeScript files (CMS e2e specs, viewer worker/script tests, asset-pipeline
 *    scripts, and Vitest/Playwright configs) sat outside every CI-executed tsconfig,
 *    letting latent type errors merge under a green `pnpm typecheck`. This test
 *    reads the actual `typecheck` script from every workspace package.json (plus
 *    the standalone shrink container) and verifies that every tracked TypeScript
 *    file is included by at least one CI-executed tsconfig.
 *
 * 2. SHRINK CONTAINER STRICTNESS DRIFT. `apps/shrink/container/tsconfig.json`
 *    cannot `extends` `tsconfig.base.json` because `apps/shrink/Dockerfile` builds
 *    without the repo root. Restating flags by hand allowed `isolatedModules` and
 *    `verbatimModuleSyntax` to drift. This test verifies that every boolean `true`
 *    compiler option in `tsconfig.base.json` is also enabled in the container's
 *    standalone tsconfig.
 *
 * WHY IT LIVES IN apps/cms. Same reason as `claudeMd.test.ts` and
 * `dependencyPolicy.test.ts`: this is the workspace that runs vitest with Node
 * types, keeping `@types/node` out of `packages/shared` and the Workers.
 */

const REPO_ROOT = join(import.meta.dirname, '..', '..', '..')
const TSC_BIN = join(REPO_ROOT, 'apps', 'cms', 'node_modules', '.bin', 'tsc')

const WORKSPACES = [
  'apps/cms',
  'apps/viewer',
  'apps/shrink',
  'packages/shared',
  'packages/ui',
  'tools/asset-pipeline',
] as const

interface TsconfigJson {
  extends?: string
  compilerOptions?: Record<string, unknown>
}

/** Parse a JSONC file (strips `//` line comments and block comments outside strings). */
function parseJsonc(text: string): TsconfigJson {
  let out = ''
  let inString = false
  let escaped = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    const next = text[i + 1]
    if (inString) {
      out += ch
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
      out += ch
      continue
    }
    if (ch === '/' && next === '/') {
      while (i < text.length && text[i] !== '\n') i++
      out += '\n'
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i++
      i++
      continue
    }
    out += ch
  }
  return JSON.parse(out) as TsconfigJson
}

/** Extract every tsconfig path executed by a workspace's `typecheck` script. */
function tsconfigsFromTypecheckScript(workspace: string): Array<{ cwd: string; config: string }> {
  const pkgPath = join(REPO_ROOT, workspace, 'package.json')
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
    scripts?: Record<string, string>
  }
  const script = pkg.scripts?.typecheck ?? ''
  const configs: Array<{ cwd: string; config: string }> = []
  for (const part of script.split('&&')) {
    const trimmed = part.trim()
    if (!/^tsc(\s|$)/.test(trimmed)) continue
    const match = /(?:^|\s)(?:-p|--project)\s+(\S+)/.exec(trimmed)
    configs.push({
      cwd: join(REPO_ROOT, workspace),
      config: match?.[1] ?? 'tsconfig.json',
    })
  }
  return configs
}

describe('tsconfig coverage across the monorepo', () => {
  it('includes every git-tracked non-.d.ts TypeScript file in at least one CI-executed tsconfig', async () => {
    const tracked = execFileSync('git', ['ls-files', '--', '*.ts', '*.tsx', '*.mts', '*.cts'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !/\.d\.[cm]?ts$/.test(line))

    expect(tracked.length).toBeGreaterThan(0)

    const ciConfigs = [
      ...WORKSPACES.flatMap(tsconfigsFromTypecheckScript),
      // CI runs `npx tsc --noEmit` in apps/shrink/container in its own verify step.
      { cwd: join(REPO_ROOT, 'apps', 'shrink', 'container'), config: 'tsconfig.json' },
    ]

    expect(ciConfigs.length).toBeGreaterThanOrEqual(WORKSPACES.length + 1)

    const covered = new Set<string>()
    const results = await Promise.all(
      ciConfigs.map(async ({ cwd, config }) => {
        let stdout = ''
        try {
          const res = await execFileAsync(TSC_BIN, ['--noEmit', '--listFilesOnly', '-p', config], {
            cwd,
            encoding: 'utf8',
            maxBuffer: 16 * 1024 * 1024,
          })
          stdout = res.stdout
        } catch (err) {
          // `--listFilesOnly` still prints every file in the program even when tsc exits non-zero
          // (for example, if apps/shrink/container has not had `npm ci` run locally yet).
          stdout = (err as { stdout?: string }).stdout ?? ''
        }
        return { cwd, stdout }
      }),
    )

    for (const { cwd, stdout } of results) {
      for (const line of stdout.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed) continue
        const rel = relative(REPO_ROOT, resolve(cwd, trimmed)).replaceAll('\\', '/')
        if (!rel.startsWith('..')) covered.add(rel)
      }
    }

    const uncovered = tracked.filter((file) => !covered.has(file))
    expect(
      uncovered,
      `Found ${uncovered.length} tracked TypeScript file(s) not covered by any CI-executed tsconfig:\n${uncovered.join('\n')}`,
    ).toEqual([])
  }, 30_000)

  it('keeps apps/shrink/container/tsconfig.json standalone and in parity with tsconfig.base.json strictness flags', () => {
    const base = parseJsonc(readFileSync(join(REPO_ROOT, 'tsconfig.base.json'), 'utf8'))
    const container = parseJsonc(
      readFileSync(join(REPO_ROOT, 'apps', 'shrink', 'container', 'tsconfig.json'), 'utf8'),
    )

    // Docker builds apps/shrink/container without copying the repo root, so `extends` would break inside Docker.
    expect(container.extends).toBeUndefined()

    const baseOptions = base.compilerOptions ?? {}
    const containerOptions = container.compilerOptions ?? {}
    const enabledInBase = Object.entries(baseOptions)
      .filter(([, value]) => value === true)
      .map(([key]) => key)

    expect(enabledInBase.length).toBeGreaterThan(0)

    const missing = enabledInBase.filter((flag) => containerOptions[flag] !== true)
    expect(
      missing,
      `apps/shrink/container/tsconfig.json is missing strictness/compiler flag(s) enabled in tsconfig.base.json: ${missing.join(', ')}`,
    ).toEqual([])
  })
})
