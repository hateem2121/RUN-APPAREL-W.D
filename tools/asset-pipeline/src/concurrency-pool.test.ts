import { createHash } from 'node:crypto'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp, { type Sharp } from 'sharp'
import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_TEXTURE_CONCURRENCY_CAP,
  defaultTextureConcurrency,
  resolveTextureConcurrency,
  runWithConcurrency,
  runWithTexturePool,
} from './concurrency-pool'
import { type OptimizeTelemetry, optimizeDocument } from './optimize'
import { RasterProcessingRefusal } from './raster-processing-refusal'
import { measureRawDocument } from './raw-census'
import { splitSharedSolidTextures } from './solid-texture-split'
import { compressTexturesForArtwork } from './texture-artwork'
import { estimateGpuTextures, foldConstantTextures } from './texture-fold'

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function patternedPng(width: number, height: number, seed: number): Promise<Uint8Array> {
  const raw = Buffer.alloc(width * height * 3)
  let s = (seed + 1) * 2654435761
  for (let i = 0; i < raw.length; i++) {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    raw[i] = s & 255
  }
  const buffer = await sharp(raw, { raw: { width, height, channels: 3 } })
    .png()
    .toBuffer()
  return new Uint8Array(buffer)
}

async function solidPng(
  width: number,
  height: number,
  color: { r: number; g: number; b: number; alpha?: number },
): Promise<Uint8Array> {
  const buffer = await sharp({
    create: {
      width,
      height,
      channels: color.alpha === undefined ? 3 : 4,
      background: color,
    },
  })
    .png()
    .toBuffer()
  return new Uint8Array(buffer)
}

async function binaryCutoutPng(size: number, seed: number): Promise<Uint8Array> {
  const raw = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inside = x >= size / 4 && x < (size * 3) / 4 && y >= size / 4 && y < (size * 3) / 4
      const i = (y * size + x) * 4
      raw[i] = (seed * 53 + x) & 255
      raw[i + 1] = (seed * 97 + y) & 255
      raw[i + 2] = (seed * 131) & 255
      raw[i + 3] = inside ? 255 : 0
    }
  }
  const buffer = await sharp(raw, { raw: { width: size, height: size, channels: 4 } })
    .png()
    .toBuffer()
  return new Uint8Array(buffer)
}

/** Build a mesh primitive referencing a material so raw-census and artwork-geometry inspect it. */
function attachQuad(
  document: Document,
  name: string,
  material: ReturnType<Document['createMaterial']>,
  uvScale = 1,
) {
  const buffer = document.getRoot().listBuffers()[0] ?? document.createBuffer()
  const positions = document
    .createAccessor(`${name}_pos`)
    .setType('VEC3')
    .setArray(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))
    .setBuffer(buffer)
  const uvs = document
    .createAccessor(`${name}_uv`)
    .setType('VEC2')
    .setArray(new Float32Array([0, 0, uvScale, 0, uvScale, uvScale, 0, uvScale]))
    .setBuffer(buffer)
  const indices = document
    .createAccessor(`${name}_idx`)
    .setType('SCALAR')
    .setArray(new Uint16Array([0, 1, 2, 0, 2, 3]))
    .setBuffer(buffer)
  const prim = document
    .createPrimitive()
    .setAttribute('POSITION', positions)
    .setAttribute('TEXCOORD_0', uvs)
    .setIndices(indices)
    .setMaterial(material)
  const mesh = document.createMesh(name).addPrimitive(prim)
  const node = document.createNode(name).setMesh(mesh)
  const scene = document.getRoot().listScenes()[0] ?? document.createScene('Scene')
  scene.addChild(node)
}

async function buildMultiTextureFixture(): Promise<Document> {
  const document = new Document()

  // 1. Two fabric materials with distinct patterned baseColor + normal maps
  for (let i = 0; i < 2; i++) {
    const baseTex = document
      .createTexture(`fabric_${i}`)
      .setURI(`fabric_${i}.png`)
      .setImage(await patternedPng(256, 256, i + 1))
      .setMimeType('image/png')
    const normTex = document
      .createTexture(`normal_${i}`)
      .setURI(`normal_${i}.png`)
      .setImage(await patternedPng(256, 256, i + 10))
      .setMimeType('image/png')
    const mat = document
      .createMaterial(`Cotton_Panel_${i}`)
      .setBaseColorTexture(baseTex)
      .setNormalTexture(normTex)
    attachQuad(document, `panel_${i}`, mat, 10)
  }

  // 2. Shared solid texture across two materials (exercises splitSharedSolidTextures)
  const sharedSolid = document
    .createTexture('shared_solid')
    .setImage(await solidPng(128, 128, { r: 240, g: 240, b: 240 }))
    .setMimeType('image/png')
  const solidMatA = document
    .createMaterial('Body_A')
    .setBaseColorFactor([0.8, 0.2, 0.2, 1])
    .setBaseColorTexture(sharedSolid)
  const solidMatB = document
    .createMaterial('Body_B')
    .setBaseColorFactor([0.2, 0.4, 0.8, 1])
    .setBaseColorTexture(sharedSolid)
  attachQuad(document, 'solid_a', solidMatA, 10)
  attachQuad(document, 'solid_b', solidMatB, 10)

  // 3. Constant roughness/metallic texture (exercises foldConstantTextures)
  const constMr = document
    .createTexture('flat_mr')
    .setImage(await solidPng(128, 128, { r: 0, g: 200, b: 0 }))
    .setMimeType('image/png')
  const mrMat = document
    .createMaterial('Matte_Trim')
    .setBaseColorFactor([0.5, 0.5, 0.5, 1])
    .setMetallicRoughnessTexture(constMr)
  attachQuad(document, 'trim', mrMat, 10)

  // 4. Named + anonymous binary-alpha artwork textures (exercises artwork classification + `#N` labels)
  const namedLogo = document
    .createTexture('chest-logo')
    .setURI('chest-logo.png')
    .setImage(await binaryCutoutPng(256, 1))
    .setMimeType('image/png')
  const logoMat = document
    .createMaterial('Chest_Logo')
    .setAlphaMode('BLEND')
    .setBaseColorTexture(namedLogo)
  attachQuad(document, 'logo_quad', logoMat, 1)

  const anonLogo = document
    .createTexture('')
    .setImage(await binaryCutoutPng(256, 2))
    .setMimeType('image/png')
  const anonLogoMat = document
    .createMaterial('Back_Print')
    .setAlphaMode('BLEND')
    .setBaseColorTexture(anonLogo)
  attachQuad(document, 'back_print_quad', anonLogoMat, 1)

  return document
}

describe('concurrency-pool', () => {
  it('bounds concurrency and returns results in original input index order', async () => {
    const items = [0, 1, 2, 3, 4, 5, 6, 7]
    let active = 0
    let maxActive = 0

    const results = await runWithConcurrency(items, 3, async (item, index) => {
      active++
      maxActive = Math.max(maxActive, active)
      // Reverse completion order so earlier indices finish after later ones
      await delay((items.length - index) * 5)
      active--
      return item * 10
    })

    expect(maxActive).toBe(3)
    expect(results).toEqual([0, 10, 20, 30, 40, 50, 60, 70])
  })

  it('returns an empty array for empty input without touching sharp.concurrency', async () => {
    const spy = vi.spyOn(sharp, 'concurrency')
    try {
      expect(await runWithTexturePool([], 4, async () => 1)).toEqual([])
      expect(spy).not.toHaveBeenCalled()
    } finally {
      spy.mockRestore()
    }
  })

  it('sets sharp.concurrency(1) when running > 1 workers and restores it afterward', async () => {
    const initial = sharp.concurrency()
    const observedDuringPool: number[] = []

    await runWithTexturePool([1, 2, 3, 4], 4, async (item) => {
      observedDuringPool.push(sharp.concurrency())
      await delay(5)
      return item
    })

    expect(observedDuringPool).toEqual([1, 1, 1, 1])
    expect(sharp.concurrency()).toBe(initial)
  })

  it('restores sharp.concurrency even when a worker throws', async () => {
    const initial = sharp.concurrency()
    await expect(
      runWithTexturePool([1, 2, 3, 4], 4, async (item) => {
        if (item === 2) throw new Error('boom')
        await delay(5)
        return item
      }),
    ).rejects.toThrow('boom')
    expect(sharp.concurrency()).toBe(initial)
  })

  it('stops scheduling new items, waits for in-flight tasks, and throws the lowest failing index', async () => {
    const started: number[] = []
    const settled: number[] = []

    const error = await runWithConcurrency([0, 1, 2, 3, 4, 5, 6, 7], 4, async (item) => {
      started.push(item)
      if (item === 2) {
        // Fails fastest
        await delay(5)
        settled.push(item)
        throw new Error('error-at-2')
      }
      if (item === 1) {
        // Fails slower, but has a lower index than 2
        await delay(25)
        settled.push(item)
        throw new Error('error-at-1')
      }
      await delay(35)
      settled.push(item)
      return item
    }).catch((err) => err)

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('error-at-1')
    // Only the initial wave of 4 workers should have started
    expect(started.sort((a, b) => a - b)).toEqual([0, 1, 2, 3])
    // All started in-flight tasks must have settled cleanly before rejection
    expect(settled.sort((a, b) => a - b)).toEqual([0, 1, 2, 3])
  })

  it('resolves default and explicit texture concurrency safely', () => {
    expect(defaultTextureConcurrency()).toBeGreaterThanOrEqual(1)
    expect(defaultTextureConcurrency()).toBeLessThanOrEqual(DEFAULT_TEXTURE_CONCURRENCY_CAP)
    expect(resolveTextureConcurrency(undefined)).toBe(defaultTextureConcurrency())
    expect(resolveTextureConcurrency(Number.NaN)).toBe(defaultTextureConcurrency())
    expect(resolveTextureConcurrency(0)).toBe(1)
    expect(resolveTextureConcurrency(-3)).toBe(1)
    expect(resolveTextureConcurrency(4.9)).toBe(4)
  })
})

describe('determinism across concurrency levels', () => {
  it('produces byte-identical GLBs and deeply equal OptimizeTelemetry at concurrency 1 vs 4', async () => {
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    const source = await buildMultiTextureFixture()
    const rawGlb = await io.writeBinary(source)

    const doc1 = await io.readBinary(rawGlb)
    const doc4 = await io.readBinary(rawGlb)

    const telemetry1: OptimizeTelemetry = {}
    const telemetry4: OptimizeTelemetry = {}

    const baseOptions = {
      texture: 'webp' as const,
      maxTextureSize: 128,
      artworkMaxTextureSize: 128,
      opaque: true,
    }

    await optimizeDocument(doc1, { ...baseOptions, textureConcurrency: 1 }, telemetry1)
    await optimizeDocument(doc4, { ...baseOptions, textureConcurrency: 4 }, telemetry4)

    const out1 = await io.writeBinary(doc1)
    const out4 = await io.writeBinary(doc4)

    const sha1 = createHash('sha256').update(out1).digest('hex')
    const sha4 = createHash('sha256').update(out4).digest('hex')

    expect(sha4).toBe(sha1)
    expect(out4.byteLength).toBe(out1.byteLength)
    expect(telemetry4.raw).toEqual(telemetry1.raw)
    expect(telemetry4.fold).toEqual(telemetry1.fold)
    expect(telemetry4.textures).toEqual(telemetry1.textures)
    expect(telemetry4.gpu).toEqual(telemetry1.gpu)
  }, 60_000)
})

describe('fail-closed semantics under concurrency', () => {
  const options = {
    quality: 82,
    maxSize: 2048,
    artworkQuality: 95,
    artworkMaxSize: 4096,
    concurrency: 4,
  }

  it('throws RasterProcessingRefusal for the first failing texture in index order with zero partial mutations', async () => {
    const document = new Document()
    const validImg0 = await patternedPng(64, 64, 1)
    const corruptImg1 = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
    const validImg2 = await patternedPng(64, 64, 2)
    const corruptImg3 = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])

    const t0 = document
      .createTexture('ok-0')
      .setURI('ok-0.png')
      .setImage(validImg0)
      .setMimeType('image/png')
    const t1 = document
      .createTexture('bad-1')
      .setURI('bad-1.png')
      .setImage(corruptImg1)
      .setMimeType('image/png')
    const t2 = document
      .createTexture('ok-2')
      .setURI('ok-2.png')
      .setImage(validImg2)
      .setMimeType('image/png')
    const t3 = document
      .createTexture('bad-3')
      .setURI('bad-3.png')
      .setImage(corruptImg3)
      .setMimeType('image/png')

    const error = await document.transform(compressTexturesForArtwork(options)).catch((err) => err)

    expect(error).toBeInstanceOf(RasterProcessingRefusal)
    expect((error as Error).message).toContain('Could not process texture bad-1')

    // Zero partial mutations: every texture keeps its original bytes, mimeType, and URI
    expect(t0.getImage()).toEqual(validImg0)
    expect(t0.getMimeType()).toBe('image/png')
    expect(t0.getURI()).toBe('ok-0.png')
    expect(t1.getImage()).toEqual(corruptImg1)
    expect(t2.getImage()).toEqual(validImg2)
    expect(t2.getMimeType()).toBe('image/png')
    expect(t3.getImage()).toEqual(corruptImg3)
  })

  it('throws retryable error without partial mutations when a transient encoder error occurs in a batch', async () => {
    const document = new Document()
    const img0 = await patternedPng(64, 64, 10)
    const img1 = await patternedPng(64, 64, 11)
    const img2 = await patternedPng(64, 64, 12)
    const t0 = document.createTexture('tex-0').setImage(img0).setMimeType('image/png')
    const t1 = document.createTexture('tex-1').setImage(img1).setMimeType('image/png')
    const t2 = document.createTexture('tex-2').setImage(img2).setMimeType('image/png')

    let callCount = 0
    const origWebp = sharp.prototype.webp
    const spy = vi.spyOn(sharp.prototype, 'webp').mockImplementation(function (
      this: Sharp,
      ...args
    ) {
      callCount++
      if (callCount === 2) {
        throw new Error('unable to allocate memory temporarily')
      }
      return origWebp.apply(this, args)
    })

    let error: unknown
    try {
      error = await document.transform(compressTexturesForArtwork(options)).catch((err) => err)
    } finally {
      spy.mockRestore()
    }

    expect(error).toBeInstanceOf(Error)
    expect(error).not.toBeInstanceOf(RasterProcessingRefusal)
    expect((error as Error).message).toContain('unable to allocate memory temporarily')
    expect(t0.getMimeType()).toBe('image/png')
    expect(t1.getMimeType()).toBe('image/png')
    expect(t2.getMimeType()).toBe('image/png')
  })
})

describe('concurrency regression guards', () => {
  /**
   * Track peak concurrent calls to a sharp.prototype method by injecting a tiny
   * async yield before delegating to the real implementation.
   */
  function spyPeakSharpConcurrency(method: 'metadata' | 'toBuffer' | 'stats') {
    let active = 0
    let maxActive = 0
    const orig = sharp.prototype[method] as (...args: unknown[]) => Promise<unknown>
    const spy = vi.spyOn(sharp.prototype, method as never).mockImplementation(function (
      this: Sharp,
      ...args: unknown[]
    ) {
      active++
      maxActive = Math.max(maxActive, active)
      return delay(15)
        .then(() => orig.apply(this, args))
        .finally(() => {
          active--
        })
    } as never)
    return {
      getMaxActive: () => maxActive,
      restore: () => spy.mockRestore(),
    }
  }

  it('compressTexturesForArtwork executes sharp concurrently when concurrency > 1', async () => {
    const buildDoc = async () => {
      const doc = new Document()
      for (let i = 0; i < 6; i++) {
        doc
          .createTexture(`tex_${i}`)
          .setImage(await patternedPng(64, 64, i))
          .setMimeType('image/png')
      }
      return doc
    }

    const baseOpts = { quality: 82, maxSize: 2048, artworkQuality: 95, artworkMaxSize: 4096 }

    const docConcurrent = await buildDoc()
    const tracker4 = spyPeakSharpConcurrency('toBuffer')
    try {
      await docConcurrent.transform(compressTexturesForArtwork({ ...baseOpts, concurrency: 4 }))
    } finally {
      tracker4.restore()
    }
    expect(tracker4.getMaxActive()).toBeGreaterThan(1)
    expect(tracker4.getMaxActive()).toBeLessThanOrEqual(4)

    // Control: concurrency 1 stays strictly serial
    const docSerial = await buildDoc()
    const tracker1 = spyPeakSharpConcurrency('toBuffer')
    try {
      await docSerial.transform(compressTexturesForArtwork({ ...baseOpts, concurrency: 1 }))
    } finally {
      tracker1.restore()
    }
    expect(tracker1.getMaxActive()).toBe(1)
  })

  it('measureRawDocument executes dimensions and peakAlphaOf concurrently when concurrency > 1', async () => {
    const doc = new Document()
    for (let i = 0; i < 6; i++) {
      const tex = doc
        .createTexture(`logo_${i}`)
        .setImage(await binaryCutoutPng(64, i))
        .setMimeType('image/png')
      const mat = doc.createMaterial(`Logo_Mat_${i}`).setBaseColorTexture(tex)
      attachQuad(doc, `quad_${i}`, mat, 1)
    }

    const metaTracker = spyPeakSharpConcurrency('metadata')
    const statsTracker = spyPeakSharpConcurrency('stats')
    try {
      await measureRawDocument(doc, { concurrency: 4 })
    } finally {
      metaTracker.restore()
      statsTracker.restore()
    }
    expect(metaTracker.getMaxActive()).toBeGreaterThan(1)
    expect(statsTracker.getMaxActive()).toBeGreaterThan(1)
  })

  it('splitSharedSolidTextures evaluates isSolidPicture concurrently when concurrency > 1', async () => {
    const doc = new Document()
    for (let i = 0; i < 5; i++) {
      const tex = doc
        .createTexture(`shared_${i}`)
        .setImage(await solidPng(64, 64, { r: 100 + i * 10, g: 120, b: 140 }))
        .setMimeType('image/png')
      doc.createMaterial(`Mat_${i}_A`).setBaseColorTexture(tex)
      doc.createMaterial(`Mat_${i}_B`).setBaseColorTexture(tex)
    }

    const tracker = spyPeakSharpConcurrency('toBuffer')
    try {
      await doc.transform(splitSharedSolidTextures({ concurrency: 4 }))
    } finally {
      tracker.restore()
    }
    expect(tracker.getMaxActive()).toBeGreaterThan(1)
  })

  it('foldConstantTextures evaluates sharp stats concurrently when concurrency > 1', async () => {
    const doc = new Document()
    for (let i = 0; i < 6; i++) {
      const tex = doc
        .createTexture(`mr_${i}`)
        .setImage(await solidPng(64, 64, { r: 0, g: 180 + i, b: 0 }))
        .setMimeType('image/png')
      doc.createMaterial(`Fabric_${i}`).setMetallicRoughnessTexture(tex)
    }

    const tracker = spyPeakSharpConcurrency('toBuffer')
    try {
      await doc.transform(foldConstantTextures({ concurrency: 4 }))
    } finally {
      tracker.restore()
    }
    expect(tracker.getMaxActive()).toBeGreaterThan(1)
  })

  it('estimateGpuTextures reads sharp metadata concurrently when concurrency > 1', async () => {
    const doc = new Document()
    for (let i = 0; i < 6; i++) {
      const tex = doc
        .createTexture(`gpu_tex_${i}`)
        .setImage(await patternedPng(64, 64, i + 20))
        .setMimeType('image/png')
      doc.createMaterial(`Cloth_${i}`).setBaseColorTexture(tex)
    }

    const tracker = spyPeakSharpConcurrency('metadata')
    try {
      await doc.transform(estimateGpuTextures({ concurrency: 4 }))
    } finally {
      tracker.restore()
    }
    expect(tracker.getMaxActive()).toBeGreaterThan(1)
  })
})
