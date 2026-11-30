import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { buildSecrets } from './write-secrets-file.mjs'

const SCRIPT = join(import.meta.dirname, 'write-secrets-file.mjs')
// A made-up value with the characters a DSN carries; never a real one.
const FAKE = 'https://abc123@o1.ingest.example/42?x=$HOME'

const run = (args, env = {}) =>
  spawnSync(process.execPath, [SCRIPT, ...args], {
    env: { PATH: process.env.PATH, ...env },
    encoding: 'utf8',
  })

describe('buildSecrets', () => {
  it('maps a Worker name to the named variable, literally (no $ expansion)', () => {
    assert.deepEqual(buildSecrets(['SENTRY_DSN=SHRINK_SENTRY_DSN'], { SHRINK_SENTRY_DSN: FAKE }), {
      secrets: { SENTRY_DSN: FAKE },
    })
  })

  it('negative control: an empty variable is refused, never written as ""', () => {
    assert.match(buildSecrets(['SENTRY_DSN=SHRINK_SENTRY_DSN'], {}).error, /is empty/)
  })

  it('negative control: a value passed in place of a name is refused', () => {
    assert.match(buildSecrets([`SENTRY_DSN=${FAKE}`], {}).error, /is not WORKER_NAME=ENV_VAR/)
  })
})

describe('the command, as ci.yml runs it', () => {
  it('writes JSON wrangler reads, mode 600, and never prints the value', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'secrets-')), 'shrink-secrets.json')
    const result = run([file, 'SENTRY_DSN=SHRINK_SENTRY_DSN'], { SHRINK_SENTRY_DSN: FAKE })
    assert.equal(result.status, 0)
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { SENTRY_DSN: FAKE })
    assert.equal(statSync(file).mode & 0o777, 0o600)
    assert.equal(`${result.stdout}${result.stderr}`.includes('abc123'), false)
  })

  it('exits 1 and writes nothing when the variable is unset', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'secrets-')), 'shrink-secrets.json')
    const result = run([file, 'SENTRY_DSN=SHRINK_SENTRY_DSN'])
    assert.equal(result.status, 1)
    assert.throws(() => statSync(file))
  })

  it('refuses to overwrite a file that is already there', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'secrets-')), 'shrink-secrets.json')
    writeFileSync(file, 'old')
    const result = run([file, 'SENTRY_DSN=SHRINK_SENTRY_DSN'], { SHRINK_SENTRY_DSN: FAKE })
    assert.notEqual(result.status, 0)
    assert.equal(readFileSync(file, 'utf8'), 'old')
  })
})
