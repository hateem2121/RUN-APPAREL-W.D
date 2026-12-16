import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import {
  formatChecksums,
  formatSingleOutput,
  hashPaths,
  isSha256Digest,
  upsertSubject,
} from './release-digests.mjs'

describe('release-digests', () => {
  it('hashes directories deterministically regardless of path argument order', () => {
    const dir = mkdtempSync(join(tmpdir(), 'release-digests-'))
    try {
      mkdirSync(join(dir, 'sub'), { recursive: true })
      writeFileSync(join(dir, 'a.js'), 'export const a = 1\n')
      writeFileSync(join(dir, 'sub', 'b.js'), 'export const b = 2\n')

      const first = hashPaths(['a.js', 'sub'], dir)
      const second = hashPaths(['sub', 'a.js'], dir)
      assert.equal(first.digest, second.digest)
      assert.equal(first.files, 2)
      assert.equal(isSha256Digest(first.digest), true)

      // Negative control: altering a single byte changes the digest.
      writeFileSync(join(dir, 'sub', 'b.js'), 'export const b = 3\n')
      const mutated = hashPaths(['a.js', 'sub'], dir)
      assert.notEqual(mutated.digest, first.digest)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('rejects empty directories and malformed digests', () => {
    const dir = mkdtempSync(join(tmpdir(), 'release-digests-empty-'))
    try {
      mkdirSync(join(dir, 'empty'))
      assert.throws(() => hashPaths(['empty'], dir), /No files found/)
      assert.throws(
        () => upsertSubject(null, { name: 'worker', digest: 'sha256:not-hex' }),
        /Invalid sha256 digest/,
      )
      assert.throws(
        () => upsertSubject(null, { name: 'bad name', digest: `sha256:${'a'.repeat(64)}` }),
        /without whitespace/,
      )
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('formats sha256sum checksums and single-subject outputs', () => {
    const d1 = `sha256:${'1'.repeat(64)}`
    const d2 = `sha256:${'2'.repeat(64)}`
    let manifest = upsertSubject(
      null,
      { name: 'worker-b', digest: d2, files: 4 },
      { commit: 'abc', tag: 'r1a1' },
    )
    manifest = upsertSubject(manifest, { name: 'worker-a', digest: d1, files: 2 })

    assert.equal(manifest.subjects.map((s) => s.name).join(','), 'worker-a,worker-b')
    assert.equal(
      formatChecksums(manifest),
      `${'1'.repeat(64)}  worker-a\n${'2'.repeat(64)}  worker-b\n`,
    )
    assert.throws(() => formatSingleOutput(manifest), /Expected exactly 1 subject/)

    const single = upsertSubject(null, { name: 'shrink', digest: d1 })
    assert.equal(formatSingleOutput(single), `name=shrink\ndigest=${d1}\n`)
  })

  it('supports CLI end-to-end for hash, record-digest, to-checksums, and to-output', () => {
    const dir = mkdtempSync(join(tmpdir(), 'release-digests-cli-'))
    try {
      writeFileSync(join(dir, 'worker.js'), 'console.log("ok")\n')
      const manifestPath = join(dir, 'release-digests.json')
      const checksumsPath = join(dir, 'workers.sha256')
      const shrinkManifest = join(dir, 'shrink-digest.json')
      const script = join(import.meta.dirname, 'release-digests.mjs')

      execFileSync(
        process.execPath,
        [
          script,
          'hash',
          '--manifest',
          manifestPath,
          '--name',
          'run-apparel-apex-404',
          '--path',
          join(dir, 'worker.js'),
          '--commit',
          'deadbeef',
          '--tag',
          'r1a1',
        ],
        { cwd: dir },
      )
      execFileSync(
        process.execPath,
        [script, 'to-checksums', '--manifest', manifestPath, '--out', checksumsPath],
        { cwd: dir },
      )
      const checksums = readFileSync(checksumsPath, 'utf8')
      assert.match(checksums, /^[0-9a-f]{64} {2}run-apparel-apex-404\n$/)

      const digest = `sha256:${'f'.repeat(64)}`
      execFileSync(
        process.execPath,
        [
          script,
          'record-digest',
          '--manifest',
          shrinkManifest,
          '--name',
          'run-apparel-viewer-shrink-shrinkcontainer',
          '--digest',
          digest,
          '--commit',
          'deadbeef',
          '--tag',
          'r1a1',
        ],
        { cwd: dir },
      )
      const output = execFileSync(
        process.execPath,
        [script, 'to-output', '--manifest', shrinkManifest],
        { cwd: dir, encoding: 'utf8' },
      )
      assert.equal(output, `name=run-apparel-viewer-shrink-shrinkcontainer\ndigest=${digest}\n`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
