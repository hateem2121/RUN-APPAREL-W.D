import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MODEL_TEXTURE_REVIEW_BYTES } from '../../../packages/shared/src/modelTextureSafety'
import { PHONE_GPU_BUDGET_BYTES } from './texture-fold'
import { SIZE_WARNING_BYTES as SHARED_SIZE_WARNING_BYTES } from '../../../packages/shared/src/media'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseGltfJsonFromBytes } from './describe'
import { createIO } from './io'
import { PLACEHOLDER_COLOURWAYS, buildPlaceholderTee } from './placeholders'
import { SIZE_WARNING_BYTES, inspectGlb, readGlbGeneratorFromBytes } from './validate'

describe('SIZE_WARNING_BYTES does not drift from the shared copy', () => {
  /**
   * This package cannot depend on @run-apparel/shared: it is installed with
   * plain `npm install` inside the shrink container's Docker image
   * (apps/shrink/Dockerfile:20), where a `workspace:*` dependency does not
   * resolve. So the constant is written twice and pinned here instead — the
   * same arrangement GLB_HARD_MAX_BYTES has at
   * apps/cms/src/collections/mediaRules.test.ts:94.
   *
   * The import below is a RELATIVE path into the shared package's source, not a
   * package import, so it works in the monorepo (where tests run) and is never
   * reached inside the container image (where tests do not).
   *
   * What drift would cost: `validate` would call a file publish-ready that the
   * CMS then rejects on upload, or stay silent about one that is over the
   * mobile guideline the owner is being held to.
   */
  it('matches packages/shared/src/media.ts', () => {
    expect(SIZE_WARNING_BYTES).toBe(SHARED_SIZE_WARNING_BYTES)
  })

  it('is the 8 MB mobile guideline both sides document', () => {
    expect(SIZE_WARNING_BYTES).toBe(8 * 1024 * 1024)
  })
})

it('the image acceptance review budget matches the existing project estimate', () => {
  expect(MODEL_TEXTURE_REVIEW_BYTES).toBe(PHONE_GPU_BUDGET_BYTES)
})

describe('parseGltfJsonFromBytes & readGlbGeneratorFromBytes', () => {
  function makeGlbBytes(json: unknown): Uint8Array {
    const jsonBytes = new TextEncoder().encode(JSON.stringify(json))
    const pad = (4 - (jsonBytes.length % 4)) % 4
    const total = 20 + jsonBytes.length + pad
    const out = new Uint8Array(total)
    const view = new DataView(out.buffer)
    view.setUint32(0, 0x46546c67, true)
    view.setUint32(4, 2, true)
    view.setUint32(8, total, true)
    view.setUint32(12, jsonBytes.length + pad, true)
    view.setUint32(16, 0x4e4f534a, true)
    out.set(jsonBytes, 20)
    out.fill(0x20, 20 + jsonBytes.length)
    return out
  }

  it('parses the JSON chunk and generator from in-memory bytes', () => {
    const bytes = makeGlbBytes({
      asset: { version: '2.0', generator: 'CLO Standalone 2025.2' },
      materials: [{ name: 'Cotton' }],
    })
    const parsed = parseGltfJsonFromBytes(bytes)
    expect(parsed.asset?.generator).toBe('CLO Standalone 2025.2')
    expect(parsed.materials).toEqual([{ name: 'Cotton' }])
    expect(readGlbGeneratorFromBytes(bytes)).toBe('CLO Standalone 2025.2')
  })

  it('rejects malformed GLB headers in parseGltfJsonFromBytes and returns empty generator', () => {
    expect(() => parseGltfJsonFromBytes(new Uint8Array(10))).toThrow(/too short/i)
    const badMagic = new Uint8Array(24)
    expect(() => parseGltfJsonFromBytes(badMagic)).toThrow(/bad magic/i)
    expect(readGlbGeneratorFromBytes(badMagic)).toBe('')

    const badChunk = makeGlbBytes({ asset: { version: '2.0' } })
    new DataView(badChunk.buffer).setUint32(16, 0x004e4942, true)
    expect(() => parseGltfJsonFromBytes(badChunk)).toThrow(/not JSON/i)
    expect(readGlbGeneratorFromBytes(badChunk)).toBe('')

    const badLength = makeGlbBytes({ asset: { version: '2.0' } })
    new DataView(badLength.buffer).setUint32(12, 99999, true)
    expect(() => parseGltfJsonFromBytes(badLength)).toThrow(/does not fit/i)
    expect(readGlbGeneratorFromBytes(badLength)).toBe('')
  })
})

describe('inspectGlb with preloaded document and bytes', () => {
  let dir: string
  let file: string

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'validate-preloaded-'))
    file = join(dir, 'garment.glb')
    const io = await createIO()
    const doc = await buildPlaceholderTee(PLACEHOLDER_COLOURWAYS[0]!)
    await io.write(file, doc)
  })

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('matches inspectGlb(file) exactly with zero disk reads when document and bytes are provided', async () => {
    const fromDisk = await inspectGlb(file)
    const rawBuf = await readFile(file)
    const bytes = new Uint8Array(rawBuf.buffer, rawBuf.byteOffset, rawBuf.byteLength)
    const io = await createIO()
    const document = await io.readBinary(bytes)

    const fromMemory = await inspectGlb(file, { document, bytes })
    expect(fromMemory).toEqual(fromDisk)

    // Proves zero disk reads: passing a non-existent path succeeds with identical fields.
    const missingPath = join(dir, 'does-not-exist-on-disk.glb')
    const withoutDiskFile = await inspectGlb(missingPath, { document, bytes })
    expect(withoutDiskFile).toEqual({ ...fromDisk, file: missingPath })
  })
})
