/**
 * Automated tests for `.githooks/` and `scripts/git-hooks/` in temporary Git repos.
 * Run with: `node --test scripts/git-hooks.test.mjs` (picked up by CI's `scripts/*.test.mjs` step).
 */
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import { installHooks } from './git-hooks/install.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const HOOKS_DIR = join(REPO_ROOT, '.githooks')
const BIOME_BIN = join(REPO_ROOT, 'node_modules/.bin/biome')
const PRE_COMMIT_SCRIPT = join(REPO_ROOT, 'scripts/git-hooks/pre-commit.mjs')
const PRE_PUSH_SCRIPT = join(REPO_ROOT, 'scripts/git-hooks/pre-push.mjs')
const FORMAT_HOOK_SCRIPT = join(REPO_ROOT, '.claude/hooks/format-edited-file.mjs')

function runGit(dir, args, { env = process.env } = {}) {
  return spawnSync('git', ['-C', dir, ...args], {
    encoding: 'utf8',
    env,
  })
}

function makeTempRepo({
  branch = 'feature',
  withBiome = false,
  withBiomeStub = false,
  withDocCitations = false,
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'git-hooks-test-'))
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], { stdio: 'ignore' })

  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'Test User')
  git('commit', '-q', '--allow-empty', '-m', 'Initial commit')

  if (branch !== 'main') {
    git('switch', '-q', '-c', branch)
  }

  if (withBiome && existsSync(BIOME_BIN)) {
    symlinkSync(join(REPO_ROOT, 'node_modules'), join(dir, 'node_modules'))
    copyFileSync(join(REPO_ROOT, 'biome.jsonc'), join(dir, 'biome.jsonc'))
  } else if (withBiomeStub) {
    const binDir = join(dir, 'node_modules/.bin')
    mkdirSync(binDir, { recursive: true })
    const stubPath = join(binDir, 'biome')
    writeFileSync(
      stubPath,
      '#!/bin/sh\n' +
        'for arg in "$@"; do\n' +
        '  case "$arg" in\n' +
        '    check|-*) ;;\n' +
        '    *) if [ ! -e "$arg" ]; then echo "missing target: $arg" >&2; exit 1; fi ;;\n' +
        '  esac\n' +
        'done\n' +
        'exit 0\n',
      'utf8',
    )
    chmodSync(stubPath, 0o755)
  }

  if (withDocCitations) {
    mkdirSync(join(dir, 'scripts'), { recursive: true })
    copyFileSync(
      join(REPO_ROOT, 'scripts/doc-citations.mjs'),
      join(dir, 'scripts/doc-citations.mjs'),
    )
    git('add', 'scripts/doc-citations.mjs')
    git('commit', '-q', '-m', 'Add doc-citations script')
  }

  git('config', 'core.hooksPath', HOOKS_DIR)
  return dir
}

function writeAndStage(dir, relPath, content) {
  const fullPath = join(dir, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, content, 'utf8')
  execFileSync('git', ['-C', dir, 'add', relPath], { stdio: 'ignore' })
}

describe('scripts/git-hooks/install.mjs', () => {
  it('sets core.hooksPath to .githooks in a local Git checkout', () => {
    const dir = mkdtempSync(join(tmpdir(), 'git-hooks-install-'))
    try {
      execFileSync('git', ['-C', dir, 'init', '-q', '-b', 'main'], { stdio: 'ignore' })
      const result = installHooks({ cwd: dir, env: {} })
      assert.equal(result.configured, true)
      const hooksPath = execFileSync(
        'git',
        ['-C', dir, 'config', '--local', '--get', 'core.hooksPath'],
        {
          encoding: 'utf8',
        },
      ).trim()
      assert.equal(hooksPath, '.githooks')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('skips cleanly when CI is set', () => {
    const dir = mkdtempSync(join(tmpdir(), 'git-hooks-install-ci-'))
    try {
      execFileSync('git', ['-C', dir, 'init', '-q', '-b', 'main'], { stdio: 'ignore' })
      const result = installHooks({ cwd: dir, env: { CI: 'true' } })
      assert.equal(result.configured, false)
      const check = runGit(dir, ['config', '--local', '--get', 'core.hooksPath'])
      assert.notEqual(check.status, 0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('skips cleanly when .git is absent', () => {
    const dir = mkdtempSync(join(tmpdir(), 'git-hooks-install-nogit-'))
    try {
      const result = installHooks({ cwd: dir, env: {} })
      assert.equal(result.configured, false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('.githooks/pre-commit — branch safety', () => {
  it('blocks commits on main and prints branch-creation instructions', () => {
    const dir = makeTempRepo({ branch: 'main' })
    try {
      writeAndStage(dir, 'note.txt', 'hello\n')
      const res = runGit(dir, ['commit', '-m', 'Should be blocked'])
      assert.equal(res.status, 1)
      assert.match(res.stderr, /git switch -c <short-name>/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('allows commits on a feature branch', () => {
    const dir = makeTempRepo({ branch: 'feature' })
    try {
      writeAndStage(dir, 'note.txt', 'hello\n')
      const res = runGit(dir, ['commit', '-m', 'Allowed on feature branch'])
      assert.equal(res.status, 0, res.stderr)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('fails closed when git diff --cached cannot run', () => {
    const dir = mkdtempSync(join(tmpdir(), 'git-hooks-nogit-'))
    try {
      const res = spawnSync(process.execPath, [PRE_COMMIT_SCRIPT], {
        cwd: dir,
        encoding: 'utf8',
      })
      assert.equal(res.status, 1)
      assert.match(res.stderr, /git diff --cached/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('.githooks/pre-push — branch safety', () => {
  it('blocks pushes targeting main and allows pushes targeting a feature branch', () => {
    const remote = mkdtempSync(join(tmpdir(), 'git-hooks-remote-'))
    const dir = makeTempRepo({ branch: 'feature' })
    try {
      execFileSync('git', ['init', '-q', '--bare', remote], { stdio: 'ignore' })
      execFileSync('git', ['-C', dir, 'remote', 'add', 'origin', remote], { stdio: 'ignore' })

      writeAndStage(dir, 'note.txt', 'feature change\n')
      assert.equal(runGit(dir, ['commit', '-m', 'Feature change']).status, 0)

      // Pushing a feature branch to origin/main must fail in pre-push.
      const blockedToMain = runGit(dir, ['push', 'origin', 'HEAD:main'])
      assert.equal(blockedToMain.status, 1)
      assert.match(blockedToMain.stderr, /git switch -c <short-name>/)

      // Pushing a feature branch to origin/feature must succeed.
      const allowedFeature = runGit(dir, ['push', 'origin', 'feature'])
      assert.equal(allowedFeature.status, 0, allowedFeature.stderr)

      // Pushing main directly from main must fail in pre-push.
      execFileSync('git', ['-C', dir, 'switch', '-q', 'main'], { stdio: 'ignore' })
      const blockedMain = runGit(dir, ['push', 'origin', 'main'])
      assert.equal(blockedMain.status, 1)
      assert.match(blockedMain.stderr, /git switch -c <short-name>/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(remote, { recursive: true, force: true })
    }
  })

  it('fails closed when stdin is empty, whitespace-only, or omits remote_ref', () => {
    const empty = spawnSync(process.execPath, [PRE_PUSH_SCRIPT], {
      input: '',
      encoding: 'utf8',
    })
    assert.equal(empty.status, 1)
    assert.match(empty.stderr, /no push ref lines on stdin/i)

    const blank = spawnSync(process.execPath, [PRE_PUSH_SCRIPT], {
      input: '   \n\t\n',
      encoding: 'utf8',
    })
    assert.equal(blank.status, 1)
    assert.match(blank.stderr, /no push ref lines on stdin/i)

    const malformed = spawnSync(process.execPath, [PRE_PUSH_SCRIPT], {
      input: 'refs/heads/feature 0123456789abcdef\n',
      encoding: 'utf8',
    })
    assert.equal(malformed.status, 1)
    assert.match(malformed.stderr, /missing remote_ref/i)
  })

  it('fails closed when stdin is unreadable', () => {
    const dir = mkdtempSync(join(tmpdir(), 'git-hooks-stdin-dir-'))
    const fd = openSync(dir, 'r')
    try {
      const res = spawnSync(process.execPath, [PRE_PUSH_SCRIPT], {
        stdio: [fd, 'pipe', 'pipe'],
        encoding: 'utf8',
      })
      assert.equal(res.status, 1)
      assert.match(res.stderr, /could not read push refs from stdin/i)
    } finally {
      closeSync(fd)
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('.githooks/pre-commit — coverage floors', () => {
  it('blocks lowered, removed, or deleted thresholds in vitest.config.ts and allows raising them', () => {
    const dir = makeTempRepo({ branch: 'feature', withBiomeStub: true })
    try {
      // Brand-new vitest.config.ts is allowed.
      writeAndStage(
        dir,
        'vitest.config.ts',
        'export default {\n  test: {\n    coverage: {\n      thresholds: { lines: 80, branches: 70 },\n    },\n  },\n}\n',
      )
      assert.equal(runGit(dir, ['commit', '-m', 'Add vitest config']).status, 0)

      // Lowering a threshold is blocked.
      writeAndStage(
        dir,
        'vitest.config.ts',
        'export default {\n  test: {\n    coverage: {\n      thresholds: { lines: 75, branches: 70 },\n    },\n  },\n}\n',
      )
      const lowered = runGit(dir, ['commit', '-m', 'Lower floor'])
      assert.equal(lowered.status, 1)
      assert.match(lowered.stderr, /80 → 75/)

      // Removing a threshold is blocked.
      writeAndStage(
        dir,
        'vitest.config.ts',
        'export default {\n  test: {\n    coverage: {\n      thresholds: { lines: 80 },\n    },\n  },\n}\n',
      )
      const removed = runGit(dir, ['commit', '-m', 'Remove floor'])
      assert.equal(removed.status, 1)
      assert.match(removed.stderr, /70 → removed/)

      // Raising a threshold is allowed.
      writeAndStage(
        dir,
        'vitest.config.ts',
        'export default {\n  test: {\n    coverage: {\n      thresholds: { lines: 85, branches: 75 },\n    },\n  },\n}\n',
      )
      const raised = runGit(dir, ['commit', '-m', 'Raise floor'])
      assert.equal(raised.status, 0, raised.stderr)

      // Deleting vitest.config.ts is blocked.
      assert.equal(runGit(dir, ['rm', '-q', 'vitest.config.ts']).status, 0)
      const deleted = runGit(dir, ['commit', '-m', 'Delete vitest config'])
      assert.equal(deleted.status, 1)
      assert.match(deleted.stderr, /85 → removed/)
      assert.match(deleted.stderr, /75 → removed/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('blocks deleting a tracked vitest.config.ts even when it defines no thresholds', () => {
    const dir = makeTempRepo({ branch: 'feature', withBiomeStub: true })
    try {
      writeAndStage(dir, 'vitest.config.ts', 'export default {}\n')
      assert.equal(runGit(dir, ['commit', '-m', 'Add empty vitest config']).status, 0)

      assert.equal(runGit(dir, ['rm', '-q', 'vitest.config.ts']).status, 0)
      const deleted = runGit(dir, ['commit', '-m', 'Delete empty vitest config'])
      assert.equal(deleted.status, 1)
      assert.match(deleted.stderr, /removes coverage-floor file vitest\.config\.ts/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('blocks lowered or deleted REPO_LINE_FLOOR in scripts/check-coverage.mjs and allows raising it', () => {
    const dir = makeTempRepo({ branch: 'feature', withBiomeStub: true })
    try {
      writeAndStage(dir, 'scripts/check-coverage.mjs', 'const REPO_LINE_FLOOR = 72\n')
      assert.equal(runGit(dir, ['commit', '-m', 'Add coverage script']).status, 0)

      writeAndStage(dir, 'scripts/check-coverage.mjs', 'const REPO_LINE_FLOOR = 65\n')
      const lowered = runGit(dir, ['commit', '-m', 'Lower repo floor'])
      assert.equal(lowered.status, 1)
      assert.match(lowered.stderr, /REPO_LINE_FLOOR 72 → 65/)

      writeAndStage(dir, 'scripts/check-coverage.mjs', 'const REPO_LINE_FLOOR = 74\n')
      const raised = runGit(dir, ['commit', '-m', 'Raise repo floor'])
      assert.equal(raised.status, 0, raised.stderr)

      // Deleting scripts/check-coverage.mjs is blocked.
      assert.equal(runGit(dir, ['rm', '-q', 'scripts/check-coverage.mjs']).status, 0)
      const deleted = runGit(dir, ['commit', '-m', 'Delete coverage script'])
      assert.equal(deleted.status, 1)
      assert.match(deleted.stderr, /REPO_LINE_FLOOR 74 → removed/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('allows deleting a non-floor .ts file without passing nonexistent paths to Biome', () => {
    const dir = makeTempRepo({ branch: 'feature', withBiomeStub: true, withDocCitations: true })
    try {
      writeAndStage(dir, 'sample.ts', 'export const x = 1\n')
      assert.equal(runGit(dir, ['commit', '-m', 'Add sample.ts']).status, 0)

      assert.equal(runGit(dir, ['rm', '-q', 'sample.ts']).status, 0)
      const deleted = runGit(dir, ['commit', '-m', 'Delete sample.ts'])
      assert.equal(deleted.status, 0, `${deleted.stdout}${deleted.stderr}`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('.githooks/pre-commit — Biome formatting and lint', () => {
  it('blocks unformatted TypeScript and JSON files, allows formatted files, and skips admin/importMap.js', (t) => {
    if (!existsSync(BIOME_BIN)) {
      t.skip('node_modules/.bin/biome not installed')
      return
    }
    const dir = makeTempRepo({ branch: 'feature', withBiome: true })
    try {
      // Unformatted TypeScript file must fail and name the file + lint:fix command.
      writeAndStage(dir, 'sample.ts', 'export const x=1;\n')
      const badTs = runGit(dir, ['commit', '-m', 'Unformatted TS'])
      assert.equal(badTs.status, 1)
      assert.match(`${badTs.stdout}${badTs.stderr}`, /sample\.ts/)
      assert.match(badTs.stderr, /npx --yes pnpm@12\.15\.0 lint:fix/)

      // Formatted TypeScript file must succeed.
      writeAndStage(dir, 'sample.ts', 'export const x = 1\n')
      const goodTs = runGit(dir, ['commit', '-m', 'Formatted TS'])
      assert.equal(goodTs.status, 0, `${goodTs.stdout}${goodTs.stderr}`)

      // Unformatted JSON file must fail.
      writeAndStage(dir, 'data.json', '{"a":1,"b":2}\n')
      const badJson = runGit(dir, ['commit', '-m', 'Unformatted JSON'])
      assert.equal(badJson.status, 1)
      assert.match(`${badJson.stdout}${badJson.stderr}`, /data\.json/)

      // Clean up data.json before testing importMap.js.
      writeAndStage(dir, 'data.json', '{\n  "a": 1,\n  "b": 2\n}\n')
      assert.equal(runGit(dir, ['commit', '-m', 'Formatted JSON']).status, 0)

      // Generated admin/importMap.js must NOT fail the Biome check even if unformatted.
      writeAndStage(
        dir,
        'apps/cms/src/app/(payload)/admin/importMap.js',
        'export const importMap={};\n',
      )
      const importMap = runGit(dir, ['commit', '-m', 'Generated importMap'])
      assert.equal(importMap.status, 0, `${importMap.stdout}${importMap.stderr}`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('fails closed with install instructions when node_modules/.bin/biome is absent', () => {
    const dir = makeTempRepo({ branch: 'feature', withBiome: false })
    try {
      writeAndStage(dir, 'sample.ts', 'export const x=1;\n')
      const res = runGit(dir, ['commit', '-m', 'Commit without biome binary'])
      assert.equal(res.status, 1)
      assert.match(res.stderr, /node_modules\/\.bin\/biome not found/)
      assert.match(res.stderr, /npx --yes pnpm@12\.15\.0 install/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('blocks staged files with Biome warnings (--error-on-warnings) and preserves biome.jsonc path rules', (t) => {
    if (!existsSync(BIOME_BIN)) {
      t.skip('node_modules/.bin/biome not installed')
      return
    }
    const dir = makeTempRepo({ branch: 'feature', withBiome: true })
    try {
      // Biome warning (`noExplicitAny`) must fail the commit just like `pnpm lint`.
      writeAndStage(dir, 'warning.ts', 'export const value: any = 1\n')
      const warnRes = runGit(dir, ['commit', '-m', 'Biome warning'])
      assert.equal(warnRes.status, 1)
      assert.match(`${warnRes.stdout}${warnRes.stderr}`, /noExplicitAny/)
      assert.match(warnRes.stderr, /npx --yes pnpm@12\.15\.0 lint:fix/)

      // Clean up warning.ts before testing path-scoped overrides/exclusions.
      assert.equal(runGit(dir, ['rm', '-qf', 'warning.ts']).status, 0)

      // Path excluded in biome.jsonc (`!apps/cms/src/payload-types.ts`) must pass even if unformatted.
      writeAndStage(dir, 'apps/cms/src/payload-types.ts', 'export const generated=1;\n')
      const excluded = runGit(dir, ['commit', '-m', 'Excluded generated file'])
      assert.equal(excluded.status, 0, `${excluded.stdout}${excluded.stderr}`)

      // Path-scoped override (`packages/shared/src/**` forbids `node:fs`) must fail on non-test files.
      writeAndStage(
        dir,
        'packages/shared/src/bad.ts',
        "import { readFile } from 'node:fs'\nexport const r = readFile\n",
      )
      const restricted = runGit(dir, ['commit', '-m', 'Restricted node import'])
      assert.equal(restricted.status, 1)
      assert.match(`${restricted.stdout}${restricted.stderr}`, /noRestrictedImports/)

      // Test files under `packages/shared/src/**` remain exempt from the override.
      assert.equal(runGit(dir, ['rm', '-qf', 'packages/shared/src/bad.ts']).status, 0)
      writeAndStage(
        dir,
        'packages/shared/src/ok.test.ts',
        "import { readFile } from 'node:fs'\nexport const r = readFile\n",
      )
      const allowedTest = runGit(dir, ['commit', '-m', 'Allowed node import in test'])
      assert.equal(allowedTest.status, 0, `${allowedTest.stdout}${allowedTest.stderr}`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('checks staged index blobs so unstaged fixes never mask defects and unstaged edits never break clean partial commits', (t) => {
    if (!existsSync(BIOME_BIN)) {
      t.skip('node_modules/.bin/biome not installed')
      return
    }
    const dir = makeTempRepo({ branch: 'feature', withBiome: true })
    try {
      // Stage a broken file, then fix it only on disk without re-staging -> commit must still fail.
      writeAndStage(dir, 'sample.ts', 'export const x: any = 1\n')
      writeFileSync(join(dir, 'sample.ts'), 'export const x = 1\n', 'utf8')
      const masked = runGit(dir, ['commit', '-m', 'Staged warning masked on disk'])
      assert.equal(masked.status, 1)
      assert.match(`${masked.stdout}${masked.stderr}`, /noExplicitAny/)

      // Stage a clean version, then leave an unformatted + warning edit unstaged on disk ->
      // commit must succeed and the unstaged working-tree content must stay untouched.
      writeAndStage(dir, 'sample.ts', 'export const x = 1\n')
      const unstagedContent = 'export const x: any=1;\n'
      writeFileSync(join(dir, 'sample.ts'), unstagedContent, 'utf8')
      const partial = runGit(dir, ['commit', '-m', 'Clean staged hunk with dirty working tree'])
      assert.equal(partial.status, 0, `${partial.stdout}${partial.stderr}`)
      assert.equal(readFileSync(join(dir, 'sample.ts'), 'utf8'), unstagedContent)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('blocks unformatted .mts files and allows formatted .mts files', (t) => {
    if (!existsSync(BIOME_BIN)) {
      t.skip('node_modules/.bin/biome not installed')
      return
    }
    const dir = makeTempRepo({ branch: 'feature', withBiome: true })
    try {
      // Unformatted .mts file must fail and name the file + lint:fix command.
      writeAndStage(dir, 'sample.mts', 'export const x=1;\n')
      const badMts = runGit(dir, ['commit', '-m', 'Unformatted MTS'])
      assert.equal(badMts.status, 1)
      assert.match(`${badMts.stdout}${badMts.stderr}`, /sample\.mts/)
      assert.match(badMts.stderr, /npx --yes pnpm@12\.15\.0 lint:fix/)

      // Formatted .mts file must succeed.
      writeAndStage(dir, 'sample.mts', 'export const x = 1\n')
      const goodMts = runGit(dir, ['commit', '-m', 'Formatted MTS'])
      assert.equal(goodMts.status, 0, `${goodMts.stdout}${goodMts.stderr}`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('formats edited .mts files via .claude/hooks/format-edited-file.mjs', (t) => {
    if (!existsSync(BIOME_BIN)) {
      t.skip('node_modules/.bin/biome not installed')
      return
    }
    const dir = makeTempRepo({ branch: 'feature', withBiome: true })
    try {
      const target = join(dir, 'sample.mts')
      writeFileSync(target, 'export const x=1;\n', 'utf8')
      const res = spawnSync(process.execPath, [FORMAT_HOOK_SCRIPT], {
        cwd: dir,
        env: { ...process.env, CLAUDE_PROJECT_DIR: dir },
        input: JSON.stringify({ tool_input: { file_path: target } }),
        encoding: 'utf8',
      })
      assert.equal(res.status, 0, res.stderr)
      assert.equal(readFileSync(target, 'utf8'), 'export const x = 1\n')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('.githooks/pre-commit — Biome sees the packages a file belongs to', () => {
  /*
   * ⚠️ 18 Dec 2026: the staged-blob check (#938) copied biome.jsonc and the staged files and no
   * package.json, so Biome's React rules (detected from a package's dependencies) were OFF in the
   * hook and ON in `pnpm lint`. A correct, needed React suppression then read as unused and
   * blocked the commit (NavLinks.tsx and ThemeBoot.tsx in the header change, D60). The hook must
   * judge a file as `pnpm lint` does: with the package.json files above it.
   */
  const NEEDED =
    'export function Boot() {\n' +
    '  return (\n' +
    '    <script\n' +
    '      // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed string.\n' +
    "      dangerouslySetInnerHTML={{ __html: 'x' }}\n" +
    '    />\n' +
    '  )\n' +
    '}\n'

  it('keeps React rules on: a needed suppression passes, and without it the file fails', (t) => {
    if (!existsSync(BIOME_BIN)) {
      t.skip('node_modules/.bin/biome not installed')
      return
    }
    const dir = makeTempRepo({ branch: 'feature', withBiome: true })
    try {
      // The package is committed earlier, so it is NOT among the staged files of the commit below.
      writeAndStage(
        dir,
        'package.json',
        `${JSON.stringify({ name: 'root', private: true }, null, 2)}\n`,
      )
      writeAndStage(
        dir,
        'apps/web/package.json',
        `${JSON.stringify({ name: 'web', private: true, dependencies: { react: '19.2.0' } }, null, 2)}\n`,
      )
      const packages = runGit(dir, ['commit', '-m', 'Packages'])
      assert.equal(packages.status, 0, `${packages.stdout}${packages.stderr}`)

      writeAndStage(dir, 'apps/web/src/Boot.tsx', NEEDED)
      const kept = runGit(dir, ['commit', '-m', 'A needed React suppression'])
      assert.equal(kept.status, 0, `${kept.stdout}${kept.stderr}`)

      // Negative control: the React rule is really running in the hook.
      writeAndStage(dir, 'apps/web/src/Boot.tsx', NEEDED.replace(/ *\/\/ biome-ignore[^\n]*\n/, ''))
      const bare = runGit(dir, ['commit', '-m', 'The same file without it'])
      assert.equal(bare.status, 1, `${bare.stdout}${bare.stderr}`)
      assert.match(`${bare.stdout}${bare.stderr}`, /noDangerouslySetInnerHtml/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('.githooks/pre-commit — documentation citations', () => {
  it('blocks staged Markdown with a broken citation and allows valid citations', () => {
    const dir = makeTempRepo({ branch: 'feature', withDocCitations: true })
    try {
      // Broken citation under a checked anchor (`scripts/`).
      writeAndStage(dir, 'README.md', '# Docs\n\nSee `scripts/does-not-exist.mjs`.\n')
      const broken = runGit(dir, ['commit', '-m', 'Broken doc citation'])
      assert.equal(broken.status, 1)
      assert.match(`${broken.stdout}${broken.stderr}`, /scripts\/does-not-exist\.mjs/)

      // Valid citation resolves cleanly.
      writeAndStage(dir, 'README.md', '# Docs\n\nSee `scripts/doc-citations.mjs`.\n')
      const valid = runGit(dir, ['commit', '-m', 'Valid doc citation'])
      assert.equal(valid.status, 0, `${valid.stdout}${valid.stderr}`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('checks staged Markdown index blobs and resolves citations against the staged index tree', () => {
    const dir = makeTempRepo({ branch: 'feature', withDocCitations: true })
    try {
      // Stage a broken citation, then fix README.md only on disk -> commit must still fail.
      writeAndStage(dir, 'README.md', '# Docs\n\nSee `scripts/does-not-exist.mjs`.\n')
      writeFileSync(join(dir, 'README.md'), '# Docs\n\nSee `scripts/doc-citations.mjs`.\n', 'utf8')
      const masked = runGit(dir, ['commit', '-m', 'Staged broken citation fixed only on disk'])
      assert.equal(masked.status, 1)
      assert.match(`${masked.stdout}${masked.stderr}`, /scripts\/does-not-exist\.mjs/)

      // Stage a valid README.md, then write a broken citation unstaged on disk ->
      // commit must succeed and leave the working-tree file untouched.
      writeAndStage(dir, 'README.md', '# Docs\n\nSee `scripts/doc-citations.mjs`.\n')
      const unstagedBroken = '# Docs\n\nSee `scripts/unstaged-missing.mjs`.\n'
      writeFileSync(join(dir, 'README.md'), unstagedBroken, 'utf8')
      const partial = runGit(dir, ['commit', '-m', 'Clean staged README with broken unstaged edit'])
      assert.equal(partial.status, 0, `${partial.stdout}${partial.stderr}`)
      assert.equal(readFileSync(join(dir, 'README.md'), 'utf8'), unstagedBroken)

      // Citing a file that exists only untracked on disk must fail until it is staged.
      writeFileSync(join(dir, 'scripts/only-on-disk.txt'), 'untracked\n', 'utf8')
      writeAndStage(dir, 'README.md', '# Docs\n\nSee `scripts/only-on-disk.txt`.\n')
      const untrackedTarget = runGit(dir, ['commit', '-m', 'Cite untracked file'])
      assert.equal(untrackedTarget.status, 1)
      assert.match(
        `${untrackedTarget.stdout}${untrackedTarget.stderr}`,
        /scripts\/only-on-disk\.txt/,
      )

      // Staging the cited file allows the commit to succeed.
      assert.equal(runGit(dir, ['add', 'scripts/only-on-disk.txt']).status, 0)
      const stagedTarget = runGit(dir, ['commit', '-m', 'Cite staged file'])
      assert.equal(stagedTarget.status, 0, `${stagedTarget.stdout}${stagedTarget.stderr}`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('blocks deleting or renaming a cited file without editing Markdown, and allows committing after updating the citation', () => {
    const dir = makeTempRepo({ branch: 'feature', withDocCitations: true })
    try {
      writeAndStage(dir, 'scripts/cited-target.txt', 'hello\n')
      writeAndStage(dir, 'README.md', '# Docs\n\nSee `scripts/cited-target.txt`.\n')
      assert.equal(runGit(dir, ['commit', '-m', 'Add cited file and README']).status, 0)

      // Pure rename (`git mv`) without updating README.md must be blocked.
      assert.equal(
        runGit(dir, ['mv', 'scripts/cited-target.txt', 'scripts/renamed-target.txt']).status,
        0,
      )
      const blockedRename = runGit(dir, ['commit', '-m', 'Rename cited file without updating doc'])
      assert.equal(blockedRename.status, 1)
      assert.match(`${blockedRename.stdout}${blockedRename.stderr}`, /scripts\/cited-target\.txt/)

      // Updating README.md to point to the renamed file allows the commit.
      writeAndStage(dir, 'README.md', '# Docs\n\nSee `scripts/renamed-target.txt`.\n')
      const allowedRename = runGit(dir, ['commit', '-m', 'Rename cited file and update doc'])
      assert.equal(allowedRename.status, 0, `${allowedRename.stdout}${allowedRename.stderr}`)

      // Deleting the cited file without updating README.md must be blocked.
      assert.equal(runGit(dir, ['rm', '-q', 'scripts/renamed-target.txt']).status, 0)
      const blockedDelete = runGit(dir, ['commit', '-m', 'Delete cited file without updating doc'])
      assert.equal(blockedDelete.status, 1)
      assert.match(`${blockedDelete.stdout}${blockedDelete.stderr}`, /scripts\/renamed-target\.txt/)

      // Updating README.md to remove the broken citation allows the commit.
      writeAndStage(dir, 'README.md', '# Docs\n\nSee `scripts/doc-citations.mjs`.\n')
      const allowedDelete = runGit(dir, ['commit', '-m', 'Delete cited file and update doc'])
      assert.equal(allowedDelete.status, 0, `${allowedDelete.stdout}${allowedDelete.stderr}`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('fails closed when scripts/doc-citations.mjs is missing on staged Markdown or deletions', () => {
    const dir = makeTempRepo({ branch: 'feature', withDocCitations: false })
    try {
      writeAndStage(dir, 'README.md', '# Docs\n\nHello.\n')
      const res = runGit(dir, ['commit', '-m', 'Markdown without citation checker'])
      assert.equal(res.status, 1)
      assert.match(res.stderr, /scripts\/doc-citations\.mjs/)
      assert.match(res.stderr, /deletions, or renames/)

      assert.equal(runGit(dir, ['reset', '-q', '--', 'README.md']).status, 0)
      writeAndStage(dir, 'note.txt', 'hello\n')
      assert.equal(runGit(dir, ['commit', '-m', 'Add note']).status, 0)

      assert.equal(runGit(dir, ['rm', '-q', 'note.txt']).status, 0)
      const delRes = runGit(dir, ['commit', '-m', 'Delete note without citation checker'])
      assert.equal(delRes.status, 1)
      assert.match(delRes.stderr, /scripts\/doc-citations\.mjs/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

function makeShellcheckStubDir() {
  const binDir = mkdtempSync(join(tmpdir(), 'git-hooks-shellcheck-stub-'))
  const stubPath = join(binDir, 'shellcheck')
  writeFileSync(
    stubPath,
    '#!/bin/sh\n' +
      'status=0\n' +
      'for arg in "$@"; do\n' +
      '  if [ "$arg" = "--" ]; then continue; fi\n' +
      '  if [ ! -f "$arg" ]; then\n' +
      '    echo "stub shellcheck: missing file $arg" >&2\n' +
      '    status=1\n' +
      '    continue\n' +
      '  fi\n' +
      '  if grep -q "SC_FAIL" "$arg"; then\n' +
      '    echo "In $arg line 2: SC_FAIL detected by stub shellcheck" >&2\n' +
      '    status=1\n' +
      '  fi\n' +
      'done\n' +
      'exit "$status"\n',
    'utf8',
  )
  chmodSync(stubPath, 0o755)
  return binDir
}

function makePathWithoutShellcheck() {
  const binDir = mkdtempSync(join(tmpdir(), 'git-hooks-no-shellcheck-'))
  for (const tool of ['git', 'node', 'sh', 'dirname']) {
    const resolved = spawnSync('sh', ['-c', `command -v ${tool}`], { encoding: 'utf8' })
    const toolPath = resolved.stdout.trim()
    if (toolPath) {
      symlinkSync(toolPath, join(binDir, tool))
    }
  }
  return binDir
}

describe('.githooks/pre-commit — shellcheck', () => {
  it('allows passing .sh and .githooks/* files and blocks failing ones', () => {
    const dir = makeTempRepo({ branch: 'feature' })
    const stubBin = makeShellcheckStubDir()
    const env = { ...process.env, PATH: `${stubBin}:${process.env.PATH ?? ''}` }
    try {
      writeAndStage(dir, 'scripts/ok.sh', '#!/usr/bin/env bash\necho ok\n')
      writeAndStage(dir, '.githooks/custom', '#!/bin/sh\necho hook\n')
      const passRes = runGit(dir, ['commit', '-m', 'Passing shell files'], { env })
      assert.equal(passRes.status, 0, `${passRes.stdout}${passRes.stderr}`)

      writeAndStage(dir, 'scripts/bad.sh', '#!/usr/bin/env bash\n# SC_FAIL\n')
      const badSh = runGit(dir, ['commit', '-m', 'Failing .sh file'], { env })
      assert.equal(badSh.status, 1)
      assert.match(`${badSh.stdout}${badSh.stderr}`, /scripts\/bad\.sh/)
      assert.match(`${badSh.stdout}${badSh.stderr}`, /SC_FAIL/)

      assert.equal(runGit(dir, ['reset', '-q', '--', 'scripts/bad.sh']).status, 0)
      writeAndStage(dir, '.githooks/custom', '#!/bin/sh\n# SC_FAIL\n')
      const badHook = runGit(dir, ['commit', '-m', 'Failing .githooks file'], { env })
      assert.equal(badHook.status, 1)
      assert.match(`${badHook.stdout}${badHook.stderr}`, /\.githooks\/custom/)
      assert.match(`${badHook.stdout}${badHook.stderr}`, /SC_FAIL/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(stubBin, { recursive: true, force: true })
    }
  })

  it('checks staged index blobs so unstaged fixes never mask defects and unstaged edits never break clean partial commits', () => {
    const dir = makeTempRepo({ branch: 'feature' })
    const stubBin = makeShellcheckStubDir()
    const env = { ...process.env, PATH: `${stubBin}:${process.env.PATH ?? ''}` }
    try {
      // Stage a broken script, then fix it only on disk without re-staging -> commit must still fail.
      writeAndStage(dir, 'scripts/partial.sh', '#!/usr/bin/env bash\n# SC_FAIL\n')
      writeFileSync(join(dir, 'scripts/partial.sh'), '#!/usr/bin/env bash\necho fixed\n', 'utf8')
      const masked = runGit(dir, ['commit', '-m', 'Staged shell defect masked on disk'], { env })
      assert.equal(masked.status, 1)
      assert.match(`${masked.stdout}${masked.stderr}`, /SC_FAIL/)

      // Stage a clean version, then leave a broken edit unstaged on disk ->
      // commit must succeed and leave the working-tree content untouched.
      writeAndStage(dir, 'scripts/partial.sh', '#!/usr/bin/env bash\necho clean\n')
      const unstagedBroken = '#!/usr/bin/env bash\n# SC_FAIL\n'
      writeFileSync(join(dir, 'scripts/partial.sh'), unstagedBroken, 'utf8')
      const partial = runGit(
        dir,
        ['commit', '-m', 'Clean staged script with broken unstaged edit'],
        {
          env,
        },
      )
      assert.equal(partial.status, 0, `${partial.stdout}${partial.stderr}`)
      assert.equal(readFileSync(join(dir, 'scripts/partial.sh'), 'utf8'), unstagedBroken)
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(stubBin, { recursive: true, force: true })
    }
  })

  it('warns naming skipped files and allows commit when shellcheck is absent from PATH', () => {
    const dir = makeTempRepo({ branch: 'feature' })
    const noShellcheckBin = makePathWithoutShellcheck()
    const env = { ...process.env, PATH: noShellcheckBin }
    try {
      writeAndStage(dir, 'scripts/warn.sh', '#!/usr/bin/env bash\n# SC_FAIL\n')
      writeAndStage(dir, '.githooks/warn-hook', '#!/bin/sh\n# SC_FAIL\n')
      const res = runGit(dir, ['commit', '-m', 'Commit shell files without shellcheck'], { env })
      assert.equal(res.status, 0, `${res.stdout}${res.stderr}`)
      assert.match(res.stderr, /shellcheck not found on PATH/i)
      assert.match(res.stderr, /scripts\/warn\.sh/)
      assert.match(res.stderr, /\.githooks\/warn-hook/)
    } finally {
      rmSync(dir, { recursive: true, force: true })
      rmSync(noShellcheckBin, { recursive: true, force: true })
    }
  })
})
