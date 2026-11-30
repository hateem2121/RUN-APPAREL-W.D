#!/usr/bin/env node
/**
 * Write a JSON secrets file for `wrangler deploy --secrets-file`, from environment variables.
 *
 * WHY. The shrink's Sentry secret used to be set by a separate `wrangler secret put` after its
 * deploy, which created and deployed a second, untagged Worker version, so the live shrink could
 * not be traced to a commit (audit INF-03, measured 30 Nov 2026). `--secrets-file` uploads the
 * secret inside the tagged deploy, but it takes a path, so the value has to reach a file.
 *
 * HOW IT STAYS SECRET. Arguments name variables, never values (`SENTRY_DSN=SHRINK_SENTRY_DSN`
 * means "the Worker's SENTRY_DSN is this process's $SHRINK_SENTRY_DSN"), so no value is ever on a
 * command line, in `ps` or in the log. The file is created new (it refuses to overwrite) with
 * mode 600, and JSON, not .env: wrangler expands `$VAR` inside a dotenv file (its own help text,
 * read 2026-11-30), and JSON is taken literally. Nothing it prints names a value. The caller
 * deletes the file (ci.yml uses a `trap … EXIT`).
 *
 * Usage: node scripts/write-secrets-file.mjs <path> <WORKER_NAME>=<ENV_VAR> [...]
 * Exit 1 when an argument is malformed or a named variable is empty: a half-written secret
 * must never deploy.
 */
import { openSync, closeSync, writeSync, realpathSync } from 'node:fs'

const NAME = /^[A-Z][A-Z0-9_]*$/

/**
 * Pure: the secrets object, or the reason it cannot be built.
 * @param {string[]} pairs `WORKER_NAME=ENV_VAR`
 * @param {Record<string, string | undefined>} env
 * @returns {{ secrets: Record<string, string> } | { error: string }}
 */
export function buildSecrets(pairs, env) {
  if (pairs.length === 0) return { error: 'name at least one WORKER_NAME=ENV_VAR pair' }
  /** @type {Record<string, string>} */
  const secrets = {}
  for (const pair of pairs) {
    const [workerName, envName, ...rest] = pair.split('=')
    if (rest.length > 0 || !NAME.test(workerName ?? '') || !NAME.test(envName ?? '')) {
      return { error: `"${pair}" is not WORKER_NAME=ENV_VAR (capitals, digits, underscores)` }
    }
    const value = env[envName]
    if (!value) return { error: `$${envName} is empty, so ${workerName} was not written` }
    secrets[workerName] = value
  }
  return { secrets }
}

if (process.argv[1] && import.meta.filename === realpathSync(process.argv[1])) {
  const [path, ...pairs] = process.argv.slice(2)
  const built = path ? buildSecrets(pairs, process.env) : { error: 'no output path given' }
  if ('error' in built) {
    console.error(`write-secrets-file: ${built.error}`)
    process.exit(1)
  }
  // 'wx': create, and fail if it already exists; 0o600: readable by this user only.
  const fd = openSync(path, 'wx', 0o600)
  try {
    writeSync(fd, JSON.stringify(built.secrets))
  } finally {
    closeSync(fd)
  }
  console.log(
    `write-secrets-file: wrote ${Object.keys(built.secrets).join(', ')} (values not shown)`,
  )
}
