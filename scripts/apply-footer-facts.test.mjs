import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = fileURLToPath(new URL('./apply-footer-facts.mjs', import.meta.url))

test('--apply exits non-zero immediately without prompting for a key and prints facts to enter', () => {
  const { CMS_API_KEY: _ignored, ...env } = process.env
  const result = spawnSync(process.execPath, [SCRIPT, '--apply'], {
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  assert.notEqual(result.status, 0)
  assert.match(
    result.stderr,
    /Site Settings can be changed only by a signed-in admin in the CMS admin UI/,
  )
  assert.match(result.stderr, /\/admin\/globals\/site-settings/)
  assert.doesNotMatch(result.stdout + result.stderr, /CMS API key|The key is needed|No key/i)
  assert.match(result.stdout, /capacity\.moq/)
  assert.match(result.stdout, /worksCoordinates/)
  assert.match(result.stdout, /certifications/)
  assert.match(result.stdout, /socialLinks/)
})

test('read-only check mode passes and exits 0 without requiring a key', () => {
  const { CMS_API_KEY: _ignored, ...env } = process.env
  const result = spawnSync(process.execPath, [SCRIPT], {
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  assert.equal(result.status, 0)
  assert.match(result.stdout, /Read-only check passed/)
  assert.match(result.stdout, /\/admin\/globals\/site-settings/)
})
