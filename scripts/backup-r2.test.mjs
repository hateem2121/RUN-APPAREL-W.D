import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

/*
 * 30 Nov 2026, run 46410677419: one poster's download stalled for 120 s inside Cloudflare's API,
 * the mirror had no second try, and the whole backup went red although the object was there.
 * These tests run the REAL scripts/backup-r2.mjs with a fake `pnpm` first on PATH that answers
 * the two wrangler commands it uses (`d1 execute` for the object list, `r2 object get` for each
 * copy), so the retry, the counts and the exit code are the script's own, not a copy of them.
 *
 * The fake's objects:
 *   steady-poster.webp  arrives first time
 *   flaky-poster.webp   fails once the way 30 Nov did, then arrives (the one-off)
 *   gone-poster.webp    never arrives (an object that is really missing)
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const work = mkdtempSync(join(tmpdir(), 'backup-r2-test-'))
const stamps = []
after(() => {
  rmSync(work, { recursive: true, force: true })
  for (const stamp of stamps)
    rmSync(join(root, 'backups', 'r2', stamp), { recursive: true, force: true })
})

const SIZES = { 'steady-poster.webp': 1200, 'flaky-poster.webp': 2400, 'gone-poster.webp': 3600 }

const FAKE_PNPM = `#!/usr/bin/env node
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require('node:fs')
const args = process.argv.slice(2)
const state = process.env.FAKE_STATE
const rows = JSON.parse(process.env.FAKE_ROWS)
if (args.includes('d1')) {
  const sql = args[args.indexOf('--command') + 1]
  const results = sql.includes('FROM media') ? rows : []
  process.stdout.write(JSON.stringify([{ results }]))
  process.exit(0)
}
if (args.includes('r2')) {
  const path = args[args.indexOf('get') + 1]
  const key = path.slice(path.indexOf('/') + 1)
  const file = args[args.indexOf('--file') + 1]
  appendFileSync(state, key + '\\n')
  const tries = readFileSync(state, 'utf8').split('\\n').filter((k) => k === key).length
  if (key === 'gone-poster.webp' || (key === 'flaky-poster.webp' && tries === 1)) {
    process.stderr.write('✘ [ERROR] Failed to fetch ' + path + ' - 504: Gateway Timeout\\n')
    process.exit(1)
  }
  const size = rows.find((r) => r.filename === key)?.filesize ?? 4096
  writeFileSync(file, Buffer.alloc(size, 1))
  process.exit(0)
}
process.stderr.write('fake pnpm: unexpected ' + args.join(' ') + '\\n')
process.exit(2)
`

const bin = join(work, 'bin')
mkdirSync(bin, { recursive: true })
writeFileSync(join(bin, 'pnpm'), FAKE_PNPM)
chmodSync(join(bin, 'pnpm'), 0o755)

let runs = 0
function runBackup(keys, { delays = '0,0' } = {}) {
  runs += 1
  const stamp = `test-retry-${process.pid}-${runs}`
  stamps.push(stamp)
  const state = join(work, `calls-${runs}.txt`)
  writeFileSync(state, '')
  const rows = keys.map((filename) => ({ filename, filesize: SIZES[filename] }))
  const result = spawnSync(
    process.execPath,
    [join(root, 'scripts', 'backup-r2.mjs'), '--local', `--stamp=${stamp}`],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: [bin, dirname(process.execPath), process.env.PATH].join(delimiter),
        FAKE_STATE: state,
        FAKE_ROWS: JSON.stringify(rows),
        BACKUP_R2_RETRY_DELAYS_MS: delays,
      },
    },
  )
  const log = `${result.stdout}${result.stderr}`
  const saved = (key) => join(root, 'backups', 'r2', stamp, 'media', key)
  return { status: result.status, log, saved }
}

test('a download that fails once is retried, saved whole, and the run stays green', () => {
  const run = runBackup(['steady-poster.webp', 'flaky-poster.webp'])
  assert.equal(run.status, 0, run.log)
  assert.match(
    run.log,
    /attempt 1 of 3 failed to fetch \(exit 1: .*504: Gateway Timeout\): run-apparel-viewer-media\/flaky-poster\.webp/,
  )
  assert.match(run.log, /saved on attempt 2: run-apparel-viewer-media\/flaky-poster\.webp/)
  assert.match(run.log, /done: 4 saved, 0 failed/)
  assert.equal(statSync(run.saved('flaky-poster.webp')).size, SIZES['flaky-poster.webp'])
  assert.equal(statSync(run.saved('steady-poster.webp')).size, SIZES['steady-poster.webp'])
})

test('an object that never arrives still turns the run red, after the retries', () => {
  const run = runBackup(['steady-poster.webp', 'flaky-poster.webp', 'gone-poster.webp'])
  assert.equal(run.status, 1, run.log)
  assert.match(
    run.log,
    /NOT SAVED after 3 attempts, the last failed to fetch .*: run-apparel-viewer-media\/gone-poster\.webp/,
  )
  assert.match(run.log, /done: 4 saved, 1 failed/)
  assert.match(run.log, /ERROR: 1 object\(s\) were not saved/)
  assert.equal(
    existsSync(run.saved('gone-poster.webp')),
    false,
    'no half copy is left in the mirror',
  )
  // The one-off beside it was still rescued.
  assert.equal(statSync(run.saved('flaky-poster.webp')).size, SIZES['flaky-poster.webp'])
})

// NEGATIVE CONTROL: with the retries switched off the script behaves as it did on 30 Nov, and the
// one-off alone turns the run red. If this ever passes green, the fake is not failing anything and
// the two tests above prove nothing.
test('without retries, the same one-off failure turns the run red (the 30 Nov behaviour)', () => {
  const run = runBackup(['steady-poster.webp', 'flaky-poster.webp'], { delays: '' })
  assert.equal(run.status, 1, run.log)
  assert.match(run.log, /NOT SAVED after 1 attempt, the last.*flaky-poster\.webp/)
  assert.match(run.log, /done: 3 saved, 1 failed/)
})
