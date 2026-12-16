#!/usr/bin/env node
/**
 * Configure Git to use the tracked `.githooks/` directory via `core.hooksPath`.
 *
 * WHY THIS EXISTS. Local guardrails (branch safety, Biome formatting, coverage floors,
 * and Markdown citation checks) previously ran only inside Claude Code through
 * `.claude/settings.json`. Wiring `.githooks/` from `package.json`'s `prepare` script
 * activates the same local checks for every human contributor and coding tool on
 * `pnpm install`, with zero new npm dependencies.
 *
 * Skips cleanly (exit 0) in CI environments or when `.git` is absent (such as container
 * builds or tarball exports).
 */
import { execFileSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

function isCi(env) {
  const value = env.CI
  return Boolean(value && value !== '0' && value !== 'false')
}

/**
 * Configure `core.hooksPath` to `.githooks` when inside a local Git checkout.
 * @param {{ cwd?: string, env?: NodeJS.ProcessEnv }} [options]
 * @returns {{ configured: boolean, reason: string }}
 */
export function installHooks({ cwd = process.cwd(), env = process.env } = {}) {
  if (isCi(env)) {
    return { configured: false, reason: 'CI environment detected' }
  }
  if (!existsSync(join(cwd, '.git'))) {
    return { configured: false, reason: 'no .git directory in working tree' }
  }
  try {
    execFileSync('git', ['config', 'core.hooksPath', '.githooks'], {
      cwd,
      stdio: 'ignore',
    })
    return { configured: true, reason: 'core.hooksPath set to .githooks' }
  } catch {
    return { configured: false, reason: 'git config unavailable or read-only' }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  installHooks()
}
