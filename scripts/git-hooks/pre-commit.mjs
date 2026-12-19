#!/usr/bin/env node
/**
 * Git pre-commit hook runner — enforces local repository guardrails for every
 * contributor and coding tool (not only Claude Code).
 *
 * Checks run in fast-fail order:
 *   1. Refuse commits on `main` (reusing `.claude/hooks/guard-main-branch.mjs`).
 *   2. Refuse lowering or removing coverage floors in `vitest.config.*` or
 *      `scripts/check-coverage.mjs` (reusing `.claude/hooks/guard-coverage-floor.mjs`).
 *   3. Run Biome in check-only mode with strict CI flags (`--error-on-warnings`,
 *      `--max-diagnostics=none`) against staged index blobs (excluding
 *      `admin/importMap.js`) so partial-stage hunks are never mutated and
 *      unstaged working-tree edits never mask or break a commit.
 *   4. Run `shellcheck` against staged index blobs for `*.sh` and `.githooks/*`
 *      files when `shellcheck` is on `PATH`; warn loudly (naming skipped files)
 *      without blocking commits when `shellcheck` is not installed locally.
 *   5. Run `node scripts/doc-citations.mjs --staged` whenever any `.md` file is staged
 *      or any file is deleted or renamed.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { floors, isFloorFile } from '../../.claude/hooks/guard-coverage-floor.mjs'
import { formatMainBranchBlock } from '../../.claude/hooks/guard-main-branch.mjs'

/** Extensions Biome parses, matching `.claude/hooks/format-edited-file.mjs`. */
const BIOME_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.jsonc',
  '.css',
])

/** Generated files excluded from Biome checks, matching `.claude/hooks/format-edited-file.mjs`. */
const BIOME_GENERATED = ['admin/importMap.js']

const BIOME_CONFIG_FILES = ['biome.jsonc', 'biome.json']

const DOC_CITATIONS_SCRIPT = 'scripts/doc-citations.mjs'

const GIT_MAX_BUFFER = 64 * 1024 * 1024

function gitStdout(args, cwd) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: GIT_MAX_BUFFER,
    stdio: ['ignore', 'pipe', 'ignore'],
  })
}

function gitShowBuffer(refPath, cwd) {
  try {
    return execFileSync('git', ['show', refPath], {
      cwd,
      maxBuffer: GIT_MAX_BUFFER,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  } catch {
    return null
  }
}

function repoRootFor(cwd) {
  try {
    return gitStdout(['rev-parse', '--show-toplevel'], cwd).trim()
  } catch {
    return cwd
  }
}

function currentBranch(cwd) {
  try {
    return gitStdout(['symbolic-ref', '--short', 'HEAD'], cwd).trim()
  } catch {
    return null // detached HEAD or non-git directory
  }
}

function stagedFiles(cwd, diffFilter = 'ACMR') {
  const raw = gitStdout(
    ['diff', '--cached', '--name-only', `--diff-filter=${diffFilter}`, '-z'],
    cwd,
  )
  return raw ? raw.split('\0').filter(Boolean) : []
}

function gitShow(refPath, cwd) {
  try {
    return gitStdout(['show', refPath], cwd)
  } catch {
    return null
  }
}

function checkMainBranch(cwd) {
  if (currentBranch(cwd) === 'main') {
    process.stderr.write(`${formatMainBranchBlock('`git commit` would add a commit to `main`.')}\n`)
    return false
  }
  return true
}

function checkCoverageFloors(files, cwd) {
  const floorFiles = files.filter((filePath) => isFloorFile(filePath))
  for (const filePath of floorFiles) {
    const before = gitShow(`HEAD:${filePath}`, cwd)
    if (before === null) continue // brand-new file has no existing floor to lower
    const staged = gitShow(`:${filePath}`, cwd)
    const was = floors(before)
    if (staged === null) {
      const removed = [...was].map(([name, value]) => `${name} ${value} → removed`)
      const reason =
        removed.length > 0
          ? `staged deletion removes coverage floors in ${filePath}: ${removed.join(', ')}.`
          : `staged deletion removes coverage-floor file ${filePath}.`
      process.stderr.write(
        `Blocked: ${reason}\n\n` +
          'Coverage floors are MEASURED, not chosen (.claude/rules/tests-and-fixtures.md):\n' +
          'if a change drops coverage under a floor, the answer is a test, not a smaller\n' +
          'number. Raising a floor is allowed.\n',
      )
      return false
    }
    const now = floors(staged)
    const lowered = []
    for (const [name, value] of was) {
      if (!now.has(name)) lowered.push(`${name} ${value} → removed`)
      else if (now.get(name) < value) lowered.push(`${name} ${value} → ${now.get(name)}`)
    }
    if (lowered.length > 0) {
      process.stderr.write(
        `Blocked: staged changes lower a coverage floor in ${filePath}: ${lowered.join(', ')}.\n\n` +
          'Coverage floors are MEASURED, not chosen (.claude/rules/tests-and-fixtures.md):\n' +
          'if a change drops coverage under a floor, the answer is a test, not a smaller\n' +
          'number. Raising a floor is allowed.\n',
      )
      return false
    }
  }
  return true
}

function isBiomeTarget(filePath) {
  const dot = filePath.lastIndexOf('.')
  if (dot === -1 || !BIOME_EXTENSIONS.has(filePath.slice(dot))) return false
  if (BIOME_GENERATED.some((suffix) => filePath.endsWith(suffix))) return false
  return true
}

function materializeBiomeConfig(stageDir, cwd) {
  for (const configFile of BIOME_CONFIG_FILES) {
    const stagedConfig = gitShowBuffer(`:${configFile}`, cwd)
    const dest = join(stageDir, configFile)
    if (stagedConfig !== null) {
      writeFileSync(dest, stagedConfig)
      continue
    }
    const diskConfig = join(cwd, configFile)
    if (existsSync(diskConfig)) {
      copyFileSync(diskConfig, dest)
    }
  }
}

/**
 * ⚠️ BIOME TURNS ITS REACT RULES ON FROM A PACKAGE'S DEPENDENCIES, so the staged copy needs the
 * package.json files above each file (staged version first, else the one on disk). Without them
 * the hook judged React files with those rules off: a correct, needed `biome-ignore` read as
 * "Suppression comment has no effect" and blocked the commit (18 Dec 2026, NavLinks.tsx and
 * ThemeBoot.tsx), while `pnpm lint` passed. scripts/git-hooks.test.mjs holds both directions.
 */
function materializePackageManifests(stageDir, cwd, targets) {
  const dirs = new Set()
  for (const target of targets) {
    for (let dir = dirname(target); ; dir = dirname(dir)) {
      dirs.add(dir)
      if (dir === '.' || dir === dirname(dir)) break
    }
  }
  for (const dir of dirs) {
    const manifest = dir === '.' ? 'package.json' : `${dir}/package.json`
    // One read, no "does it exist" check first: CodeQL js/file-system-race (#965, 19 Dec 2026).
    let body = gitShowBuffer(`:${manifest}`, cwd)
    if (body === null) {
      try {
        body = readFileSync(join(cwd, manifest))
      } catch (error) {
        if (error?.code === 'ENOENT') continue
        throw error
      }
    }
    const dest = join(stageDir, manifest)
    mkdirSync(dirname(dest), { recursive: true })
    writeFileSync(dest, body)
  }
}

function checkBiome(files, cwd) {
  const targets = files.filter(isBiomeTarget)
  if (targets.length === 0) return true

  const binary = join(cwd, 'node_modules/.bin/biome')
  if (!existsSync(binary)) {
    process.stderr.write(
      'Blocked: node_modules/.bin/biome not found; cannot run Biome pre-commit check.\n' +
        'Run `npx --yes pnpm@12.15.0 install` to install dependencies before committing.\n',
    )
    return false
  }

  const stageDir = mkdtempSync(join(tmpdir(), 'pre-commit-biome-'))
  try {
    materializeBiomeConfig(stageDir, cwd)
    materializePackageManifests(stageDir, cwd, targets)

    for (const filePath of targets) {
      const staged = gitShowBuffer(`:${filePath}`, cwd)
      if (staged === null) {
        process.stderr.write(
          `Blocked: failed to read staged content for ${filePath} from the git index.\n`,
        )
        return false
      }
      const dest = join(stageDir, filePath)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, staged)
    }

    const run = spawnSync(
      binary,
      [
        'check',
        '--vcs-enabled=false',
        '--no-errors-on-unmatched',
        '--error-on-warnings',
        '--max-diagnostics=none',
        ...targets,
      ],
      {
        cwd: stageDir,
        stdio: 'inherit',
      },
    )
    if (run.error || run.status !== 0) {
      if (run.error) {
        process.stderr.write(`Biome failed to run: ${run.error.message}\n`)
      }
      process.stderr.write(
        '\nFix formatting and lint issues with: npx --yes pnpm@12.15.0 lint:fix\n',
      )
      return false
    }
    return true
  } finally {
    rmSync(stageDir, { recursive: true, force: true })
  }
}

function isShellcheckTarget(filePath) {
  return filePath.endsWith('.sh') || filePath.startsWith('.githooks/')
}

function checkShellcheck(files, cwd) {
  const targets = files.filter(isShellcheckTarget)
  if (targets.length === 0) return true

  const stageDir = mkdtempSync(join(tmpdir(), 'pre-commit-shellcheck-'))
  try {
    for (const filePath of targets) {
      const staged = gitShowBuffer(`:${filePath}`, cwd)
      if (staged === null) {
        process.stderr.write(
          `Blocked: failed to read staged content for ${filePath} from the git index.\n`,
        )
        return false
      }
      const dest = join(stageDir, filePath)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, staged)
    }

    const run = spawnSync('shellcheck', ['--', ...targets], {
      cwd: stageDir,
      stdio: 'inherit',
    })
    if (run.error?.code === 'ENOENT') {
      process.stderr.write(
        `Warning: shellcheck not found on PATH; skipping shellcheck for: ${targets.join(', ')}.\n` +
          'Install shellcheck for local pre-commit checks (CI verify-tests still enforces it).\n',
      )
      return true
    }
    if (run.error || run.status !== 0) {
      if (run.error) {
        process.stderr.write(`shellcheck failed to run: ${run.error.message}\n`)
      }
      return false
    }
    return true
  } finally {
    rmSync(stageDir, { recursive: true, force: true })
  }
}

function checkDocCitations(files, deletedOrRenamed, cwd) {
  const hasMarkdown = files.some((filePath) => filePath.endsWith('.md'))
  if (!hasMarkdown && deletedOrRenamed.length === 0) return true
  const checker = join(cwd, DOC_CITATIONS_SCRIPT)
  if (!existsSync(checker)) {
    process.stderr.write(
      `Blocked: ${DOC_CITATIONS_SCRIPT} not found; cannot run documentation citation pre-commit check.\n` +
        `Restore ${DOC_CITATIONS_SCRIPT} before committing Markdown changes, deletions, or renames.\n`,
    )
    return false
  }

  const run = spawnSync(process.execPath, [DOC_CITATIONS_SCRIPT, '--staged'], {
    cwd,
    stdio: 'inherit',
  })
  if (run.error || run.status !== 0) {
    if (run.error) {
      process.stderr.write(`Citation check failed to run: ${run.error.message}\n`)
    }
    return false
  }
  return true
}

function runPreCommit(cwd = process.cwd()) {
  const root = repoRootFor(cwd)
  if (!checkMainBranch(root)) return 1

  let allStaged
  let presentStaged
  let deletedOrRenamedStaged
  try {
    allStaged = stagedFiles(root, 'ACMRD')
    presentStaged = stagedFiles(root, 'ACMR')
    deletedOrRenamedStaged = stagedFiles(root, 'DR')
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    process.stderr.write(
      `Blocked: failed to list staged files via git diff --cached (${detail}).\n`,
    )
    return 1
  }
  if (allStaged.length === 0) return 0

  if (!checkCoverageFloors(allStaged, root)) return 1
  if (!checkBiome(presentStaged, root)) return 1
  if (!checkShellcheck(presentStaged, root)) return 1
  if (!checkDocCitations(allStaged, deletedOrRenamedStaged, root)) return 1

  return 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  process.exit(runPreCommit())
}
