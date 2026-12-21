import { mkdtemp, readFile as realReadFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Document } from '@gltf-transform/core'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const readFileCalls: string[] = []
const readGltfJsonCalls: string[] = []
let measureOverlaysCalls = 0
let checkModelTexturesCalls = 0
let dominantFabricByVariantCalls = 0
let throwInAnnotate = false

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>()
  return {
    ...actual,
    readFile: vi.fn((...args: Parameters<typeof actual.readFile>) => {
      if (typeof args[0] === 'string') readFileCalls.push(args[0])
      return actual.readFile(...args)
    }),
  }
})

vi.mock('./describe', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./describe')>()
  return {
    ...actual,
    readGltfJson: vi.fn((file: string) => {
      readGltfJsonCalls.push(file)
      return actual.readGltfJson(file)
    }),
  }
})

vi.mock('./overlay-depth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./overlay-depth')>()
  return {
    ...actual,
    measureOverlays: vi.fn((...args: Parameters<typeof actual.measureOverlays>) => {
      measureOverlaysCalls++
      return actual.measureOverlays(...args)
    }),
  }
})

vi.mock('./overlay-annotate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./overlay-annotate')>()
  return {
    ...actual,
    annotateGlbOverlays: vi.fn((...args: Parameters<typeof actual.annotateGlbOverlays>) => {
      if (throwInAnnotate) throw new Error('simulated overlay annotate failure')
      return actual.annotateGlbOverlays(...args)
    }),
  }
})

vi.mock('../../../packages/shared/src/modelTextureSafety', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../packages/shared/src/modelTextureSafety')>()
  return {
    ...actual,
    checkModelTextures: vi.fn((...args: Parameters<typeof actual.checkModelTextures>) => {
      checkModelTexturesCalls++
      return actual.checkModelTextures(...args)
    }),
  }
})

vi.mock('./variant-colour', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./variant-colour')>()
  return {
    ...actual,
    dominantFabricByVariant: vi.fn((...args: Parameters<typeof actual.dominantFabricByVariant>) => {
      dominantFabricByVariantCalls++
      return actual.dominantFabricByVariant(...args)
    }),
  }
})

let lastInspectReport: Awaited<ReturnType<typeof import('./validate').inspectGlb>> | undefined

vi.mock('./validate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./validate')>()
  return {
    ...actual,
    inspectGlb: vi.fn(async (...args: Parameters<typeof actual.inspectGlb>) => {
      const report = await actual.inspectGlb(...args)
      lastInspectReport = report
      return report
    }),
  }
})

import { shrinkFile } from '../../../apps/shrink/container/shrink-file'
import { shrinkFlagsFor } from '../../../packages/shared/src/shrink'
import { parseGltfJsonFromBytes } from './describe'
import { createIO } from './io'
import { PLACEHOLDER_COLOURWAYS, buildPlaceholderTee } from './placeholders'
import { inspectGlb } from './validate'

/** Extract the BIN chunk bytes from a GLB buffer for bit-identity assertions. */
function extractBinChunk(bytes: Uint8Array): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const total = view.getUint32(8, true)
  let offset = 12
  while (offset + 8 <= total) {
    const length = view.getUint32(offset, true)
    const type = view.getUint32(offset + 4, true)
    const start = offset + 8
    if (type === 0x004e4942) return bytes.subarray(start, start + length)
    offset = start + length + ((4 - (length % 4)) % 4)
  }
  return null
}

/**
 * Build a GLB with a cloth panel and a smaller print quad 0.15 mm in front of it
 * sharing the same material so `annotateGlbOverlays` flags the print and clones
 * the shared material into `<name>__overlay` (`clones > 0`).
 */
async function writeSharedMaterialOverlayGlb(file: string): Promise<void> {
  const io = await createIO()
  const doc = new Document()
  const buffer = doc.createBuffer()
  const sharedMat = doc
    .createMaterial('Shared_Fabric_Print')
    .setBaseColorFactor([0.2, 0.2, 0.2, 1])
    .setMetallicFactor(0)
    .setRoughnessFactor(0.9)

  const makeQuad = (half: number, z: number) => {
    const positions = new Float32Array([
      -half,
      -half,
      z,
      half,
      -half,
      z,
      half,
      half,
      z,
      -half,
      half,
      z,
    ])
    const normals = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])
    const indices = new Uint16Array([0, 1, 2, 0, 2, 3])
    return doc
      .createPrimitive()
      .setAttribute(
        'POSITION',
        doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer),
      )
      .setAttribute(
        'NORMAL',
        doc.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer),
      )
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer))
      .setMaterial(sharedMat)
  }

  const bodyMesh = doc.createMesh('Body_Panel').addPrimitive(makeQuad(0.25, 0))
  const overlayMesh = doc.createMesh('Chest_Overlay').addPrimitive(makeQuad(0.06, 0.00015))
  const scene = doc.createScene('scene')
  scene.addChild(doc.createNode('body').setMesh(bodyMesh))
  scene.addChild(doc.createNode('overlay').setMesh(overlayMesh))
  await io.write(file, doc)
}

describe('shrinkFile post-optimize reuse', () => {
  let dir: string
  let teeRawPath: string
  let overlayRawPath: string

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'shrink-file-test-'))
    teeRawPath = join(dir, 'tee-raw.glb')
    overlayRawPath = join(dir, 'overlay-raw.glb')
    const io = await createIO()
    await io.write(teeRawPath, await buildPlaceholderTee(PLACEHOLDER_COLOURWAYS[0]!))
    await writeSharedMaterialOverlayGlb(overlayRawPath)
  })

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  beforeEach(() => {
    readFileCalls.length = 0
    readGltfJsonCalls.length = 0
    measureOverlaysCalls = 0
    checkModelTexturesCalls = 0
    dominantFabricByVariantCalls = 0
    throwInAnnotate = false
    lastInspectReport = undefined
  })

  it('reads outPath once and runs measureOverlays and checkModelTextures once with identical report', {
    timeout: 30_000,
  }, async () => {
    const outPath = join(dir, 'tee-out.glb')
    const result = await shrinkFile(teeRawPath, outPath, shrinkFlagsFor('balanced'), 'tee-raw.glb')

    // Post-optimize helpers run once each and never reload outPath via readGltfJson.
    const outReads = readFileCalls.filter((p) => p === outPath)
    expect(outReads).toHaveLength(1)
    expect(readGltfJsonCalls.filter((p) => p === outPath)).toHaveLength(0)
    expect(measureOverlaysCalls).toBe(1)
    expect(checkModelTexturesCalls).toBe(1)
    expect(dominantFabricByVariantCalls).toBe(1)

    // Returned bytes match the file on disk byte-for-byte.
    const diskBytes = await realReadFile(outPath)
    expect(result.bytes.equals(diskBytes)).toBe(true)
    expect(result.report.sizeBytes).toBe(diskBytes.length)

    // Independent disk-based inspectGlb agrees with the report fields.
    const inMemoryReport = lastInspectReport
    const diskReport = await inspectGlb(outPath)
    expect(inMemoryReport).toEqual(diskReport)
    expect(result.report.variants).toEqual(diskReport.variants)
    expect(result.report.warnings).toEqual(diskReport.warnings)
    expect(result.report.textureCheck).toEqual(diskReport.textureCheck)
    expect(result.report.translucentMaterialCount).toBe(diskReport.translucentMaterialCount)
    expect(result.report.texCoordsInUse).toEqual(diskReport.texCoordsInUse)
    expect(result.report.spec).toMatchObject({
      validatorVersion: diskReport.spec.validatorVersion,
      errors: diskReport.spec.counts.errors,
      warnings: diskReport.spec.counts.warnings,
    })
  })

  it('re-parses in memory when overlay annotation clones shared materials (clones > 0) and preserves BIN identity', async () => {
    const outPath = join(dir, 'overlay-out.glb')
    const result = await shrinkFile(
      overlayRawPath,
      outPath,
      shrinkFlagsFor('balanced'),
      'overlay-raw.glb',
    )

    const overlays = result.report.overlays as {
      written: boolean
      clones: number
      flagged: number
    }
    expect(overlays.written).toBe(true)
    expect(overlays.clones).toBeGreaterThan(0)
    expect(overlays.flagged).toBeGreaterThan(0)

    // Still only one disk read of outPath, one measureOverlays pass, one dominantFabricByVariant scan, and one texture check.
    expect(readFileCalls.filter((p) => p === outPath)).toHaveLength(1)
    expect(measureOverlaysCalls).toBe(1)
    expect(checkModelTexturesCalls).toBe(1)
    expect(dominantFabricByVariantCalls).toBe(1)

    // Returned bytes match the annotated file written to disk and carry valid BIN + __overlay material.
    const diskBytes = await realReadFile(outPath)
    expect(result.bytes.equals(diskBytes)).toBe(true)
    expect(extractBinChunk(result.bytes)).toEqual(extractBinChunk(diskBytes))

    const parsedJson = parseGltfJsonFromBytes(
      new Uint8Array(result.bytes.buffer, result.bytes.byteOffset, result.bytes.byteLength),
    )
    expect(parsedJson.materials?.map((m) => m.name)).toContain('Shared_Fabric_Print__overlay')

    const inMemoryReport = lastInspectReport
    const diskReport = await inspectGlb(outPath)
    expect(diskReport.spec.counts.errors).toBe(0)
    // Cloned material must be visible to the in-memory inspectGlb inside shrinkFile (2 materials: original + __overlay).
    expect(inMemoryReport?.materialCount).toBe(2)
    expect(inMemoryReport).toEqual(diskReport)
    expect(result.report.text).toContain('1 material(s) cloned')
    expect(result.report.sizeBytes).toBe(diskBytes.length)
  })

  it('isolates overlay scan failures without aborting the job or corrupting bytes', {
    timeout: 30_000,
  }, async () => {
    throwInAnnotate = true
    const outPath = join(dir, 'overlay-fail-out.glb')
    const result = await shrinkFile(teeRawPath, outPath, shrinkFlagsFor('balanced'), 'tee-raw.glb')

    expect(result.report.overlays).toEqual({ error: 'simulated overlay annotate failure' })
    expect(result.report.ink).not.toHaveProperty('error')
    expect(result.report.ok).toBe(true)

    const diskBytes = await realReadFile(outPath)
    expect(result.bytes.equals(diskBytes)).toBe(true)
    // measureOverlays ran once inside scanOverlays and its readings were reused by scanInk.
    expect(measureOverlaysCalls).toBe(1)
    expect(checkModelTexturesCalls).toBe(1)
    expect(dominantFabricByVariantCalls).toBe(1)
  })
})
