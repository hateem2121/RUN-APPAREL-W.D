import { describe, expect, it } from 'vitest'
import { rawKeyOfJob, rawUploadKey } from './rawUploadKey'

// The real upload of 1 Dec 2026: Payload 3.94.1 put it under this per-upload folder, and the
// CMS's old `prefix/filename` check refused it as "did not finish uploading". A folder name, not a
// credential; gitleaks reads "KEY" in the name, hence its documented `gitleaks:allow` marker.
const OBJECT_KEY = '15f7c01c-1cd1-49a1-83b0-e1444e8d28a4' // gitleaks:allow
const FILE = 'X-MILO PRO SKIN-SUIT.glb'

describe('rawUploadKey — where the storage plugin put the bytes', () => {
  it('finds a browser upload in its per-upload folder (the shape refused live on 1 Dec 2026)', () => {
    expect(rawUploadKey({ filename: FILE, prefix: '', objectKey: OBJECT_KEY })).toBe(
      `${OBJECT_KEY}/${FILE}`,
    )
  })

  it('keeps the old prefix/filename for uploads with no per-upload folder', () => {
    expect(rawUploadKey({ filename: 'x.glb', prefix: 'raw/2026', objectKey: null })).toBe(
      'raw/2026/x.glb',
    )
    expect(rawUploadKey({ filename: 'ARISAN BRA.glb', prefix: null })).toBe('ARISAN BRA.glb')
  })

  it('puts the per-upload folder after the prefix, and trims stray slashes as the plugin does', () => {
    expect(rawUploadKey({ filename: 'x.glb', prefix: 'raw', objectKey: 'abc' })).toBe(
      'raw/abc/x.glb',
    )
    expect(rawUploadKey({ filename: 'x.glb', prefix: '/raw/', objectKey: 'abc/' })).toBe(
      'raw/abc/x.glb',
    )
  })

  it('trims in one pass, so a long run of slashes cannot stall the upload check', () => {
    // The first version trimmed with /^\/+|\/+$/g (CodeQL js/polynomial-redos on PR #562): this
    // input took 1,042 ms on the owner's Mac, quadratic in the run. The loop takes well under 1 ms,
    // so 250 ms is a wide margin both ways, slow CI runners included.
    const part = `x${'/'.repeat(50_000)}x`
    // Date.now(), not performance.now(): this package is Worker code and its types have no DOM.
    const started = Date.now()
    const key = rawUploadKey({ filename: 'x.glb', prefix: part })
    expect(Date.now() - started).toBeLessThan(250)
    expect(key).toBe(`${part}/x.glb`)
  })
})

describe('rawKeyOfJob — the key the robot reads', () => {
  it("uses the CMS's own answer when the message carries one", () => {
    expect(rawKeyOfJob({ filename: FILE, prefix: null, rawKey: `${OBJECT_KEY}/${FILE}` })).toBe(
      `${OBJECT_KEY}/${FILE}`,
    )
  })

  it('falls back to prefix/filename for a message queued before rawKey existed', () => {
    expect(rawKeyOfJob({ filename: 'x.glb', prefix: 'uploads' })).toBe('uploads/x.glb')
    expect(rawKeyOfJob({ filename: 'x.glb', prefix: null, rawKey: '' })).toBe('x.glb')
  })
})
