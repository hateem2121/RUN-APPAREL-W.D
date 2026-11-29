import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GLB_HARD_MAX_BYTES } from '@run-apparel/shared'
import { describe, expect, it } from 'vitest'
import {
  type GatedReport,
  alphaRefusal,
  artworkRefusal,
  firstRefusal,
  repairRefusal,
  sizeRefusal,
  textureRefusal,
} from './refusals'

describe('the refusals, pure (fix plan Rank 13, Q-01)', () => {
  it('size: only over the ceiling, with the detail advice', () => {
    expect(sizeRefusal(GLB_HARD_MAX_BYTES, 'balanced')).toBeNull()
    expect(sizeRefusal(GLB_HARD_MAX_BYTES + 1, 'balanced')).toMatch(
      /over the .* limit for published media/,
    )
  })

  it('artwork: names the parts, silent when none', () => {
    expect(artworkRefusal([])).toBeNull()
    expect(artworkRefusal(undefined)).toBeNull()
    expect(artworkRefusal(['RUN LOGO', 'Slogan'])).toMatch(
      /artwork on RUN LOGO, Slogan was damaged/,
    )
  })

  it('alpha: blend and cutoff get different sentences, both permanent', () => {
    expect(alphaRefusal(undefined)).toBeNull()
    expect(alphaRefusal([{ material: 'RUN LOGO', problem: 'blend' }])).toMatch(
      /came out see-through/,
    )
    expect(alphaRefusal([{ material: 'RUN LOGO', problem: 'cutoff' }])).toMatch(
      /cut-out threshold on RUN LOGO is wrong/,
    )
  })
})

describe('repairRefusal (HG-06)', () => {
  it('lets a stripped shading map through — the six measured exports', () => {
    expect(repairRefusal(undefined)).toBeNull()
    expect(repairRefusal({ referencesRemoved: 0, slots: [] })).toBeNull()
    expect(repairRefusal({ referencesRemoved: 3, slots: ['metallicRoughnessTexture'] })).toBeNull()
  })

  it('refuses a stripped colour or emissive map, naming the slot', () => {
    expect(repairRefusal({ referencesRemoved: 1, slots: ['baseColorTexture'] })).toMatch(
      /missing from the file \(baseColorTexture\).*not saved/,
    )
    expect(
      repairRefusal({
        referencesRemoved: 2,
        slots: ['metallicRoughnessTexture', 'emissiveTexture'],
      }),
    ).toMatch(/\(emissiveTexture\)/)
  })
})

it('refuses absent, unsupported and failed image verification', () => {
  expect(textureRefusal(undefined)).toContain('not verified')
  expect(textureRefusal({ version: 2, ok: true, problems: [] })).toContain('not verified')
  expect(textureRefusal({ version: 1, ok: false, problems: ['Oversized image 19'] })).toContain(
    'Oversized image 19',
  )
  expect(textureRefusal({ version: 1, ok: true, problems: [] })).toBeNull()
})

/**
 * THE GATES IN ORDER, AND ONE PLACE TO REFUSE (29 Nov 2026, AI-mistake audit). index.ts drains
 * the container's response once, then throws what `firstRefusal` returns. The image check,
 * added on 2026-10-29, used to throw without draining it.
 */
describe('firstRefusal', () => {
  // Passes every gate: an ordinary size, nothing at risk, and the images verified (version 1).
  const clean: GatedReport = {
    sizeBytes: 3_839_756,
    simplify: { artworkAtRisk: [] },
    artworkAlphaProblems: [],
    spec: { validatorVersion: '2.0.0-dev.3.10', errors: 0, warnings: 2, issues: [] },
    repair: { referencesRemoved: 0, slots: [] },
    textureCheck: { version: 1, ok: true, problems: [] },
  }
  const failing: GatedReport = {
    sizeBytes: GLB_HARD_MAX_BYTES + 1,
    simplify: { artworkAtRisk: ['RUN LOGO'] },
    artworkAlphaProblems: [{ material: 'RUN LOGO', problem: 'blend' }],
    spec: { validatorVersion: '2.0.0-dev.3.10', errors: 44, warnings: 0, issues: [] },
    repair: { referencesRemoved: 1, slots: ['baseColorTexture'] },
    textureCheck: { version: 1, ok: false, problems: ['Oversized image 19'] },
  }
  // The gates in the order index.ts has always run them, with the sentence each one gives.
  const GATES = [
    ['sizeBytes', /over the .* limit for published media/],
    ['simplify', /artwork on RUN LOGO was damaged/],
    ['artworkAlphaProblems', /came out see-through/],
    ['spec', /not a valid 3D file — 44 errors/],
    ['repair', /missing from the file \(baseColorTexture\)/],
    ['textureCheck', /did not pass verification.*Oversized image 19/],
  ] as const
  const withFailing = (keys: readonly (keyof GatedReport)[]): GatedReport =>
    Object.assign({}, clean, ...keys.map((key) => ({ [key]: failing[key] })))

  it('saves a file that passes every gate', () => {
    expect(firstRefusal(clean, 'balanced')).toBeNull()
  })

  it('refuses on each gate alone, the image check included', () => {
    for (const [key, sentence] of GATES)
      expect(firstRefusal(withFailing([key]), 'balanced'), key).toMatch(sentence)
    // An older container sends none of these checks: the others fail open, but the images are
    // unverified, never a silent pass.
    const olderContainer: GatedReport = { sizeBytes: clean.sizeBytes }
    expect(firstRefusal(olderContainer, 'balanced')).toContain('not verified')
  })

  it('names the first problem when several gates fail, in the order they have always run', () => {
    const keys = GATES.map(([key]) => key)
    for (const [n, [key, sentence]] of GATES.entries())
      expect(firstRefusal(withFailing(keys.slice(n)), 'balanced'), `from ${key} on`).toMatch(
        sentence,
      )
  })
})

it('index.ts drains the container’s response before every refusal it throws', () => {
  // index.ts cannot load under vitest (`cloudflare:workers`), so its source is read: each
  // `throw new PermanentJobError(` must follow the drain on the line before. The image check
  // of 2026-10-29 threw without it (`if (unsafeTextures) throw …`), which this fails on.
  const source = readFileSync(join(import.meta.dirname, 'index.ts'), 'utf8').split('\n')
  const throws = source.flatMap((line, i) =>
    line.includes('throw new PermanentJobError(') ? [i] : [],
  )
  expect(throws.length).toBeGreaterThan(0)
  for (const i of throws) expect(source[i - 1], `index.ts:${i + 1}`).toContain('body?.cancel()')
})
