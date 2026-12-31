import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { afterEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'

/*
 * The clean-up deletes real backups, so these run the REAL script copied into a temp root (it finds
 * backups/ beside itself), with a fake `pnpm` first on PATH in place of wrangler.
 */
const script = join(dirname(fileURLToPath(import.meta.url)), 'backup-d1.mjs')
const roots = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

const dump = (daysAgo) =>
  `run-apparel-viewer-db-${new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10)}-06-00-00.sql`
const OLD = dump(32)
const KEPT = [
  dump(29),
  'run-apparel-viewer-db-2026-08-18-pre-audit-remediation.sql',
  'run-apparel-db-JULY-FINAL-before-delete-20261025-0146.sql',
]

function run({ mode = [], writes = 'dump', exit = 0 } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'backup-d1-test-'))
  roots.push(root)
  const dir = join(root, 'backups', 'd1')
  for (const d of ['scripts', 'bin', join('apps', 'cms')])
    mkdirSync(join(root, d), { recursive: true })
  mkdirSync(dir, { recursive: true })
  copyFileSync(script, join(root, 'scripts', 'backup-d1.mjs'))
  for (const name of [OLD, ...KEPT]) writeFileSync(join(dir, name), 'x')
  // The script passes `--output <file>` last.
  const write = writes === null ? '' : `for out; do :; done\nprintf '%s' '${writes}' > "$out"\n`
  writeFileSync(join(root, 'bin', 'pnpm'), `#!/bin/sh\n${write}exit ${exit}\n`)
  chmodSync(join(root, 'bin', 'pnpm'), 0o755)
  const result = spawnSync(
    process.execPath,
    [join(root, 'scripts', 'backup-d1.mjs'), '--stamp=new', ...mode],
    {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${join(root, 'bin')}${delimiter}${process.env.PATH}` },
    },
  )
  return {
    ...result,
    left: readdirSync(dir)
      .filter((n) => !n.endsWith('-new.sql'))
      .sort(),
  }
}

test('a production export that worked removes only its own dumps older than 30 days', () => {
  const { status, left, stdout } = run()
  assert.equal(status, 0)
  assert.deepEqual(left, [...KEPT].sort())
  assert.match(stdout, /removed 1 dump\(s\) older than 30 days/)
})

for (const [label, options, status] of [
  ['the export failed', { exit: 1 }, 1],
  ['the export wrote an empty file', { writes: '' }, 0],
  ['the export wrote no file', { writes: null }, 0],
  ['it was a local export', { mode: ['--local'] }, 0],
])
  test(`nothing is removed when ${label}`, () => {
    const result = run(options)
    assert.equal(result.status, status)
    assert.deepEqual(result.left, [OLD, ...KEPT].sort())
  })
