import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Document } from '@gltf-transform/core'
import { KHRMaterialsVariants } from '@gltf-transform/extensions'
import sharp, { type Sharp } from 'sharp'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { shrinkFile } from '../../../apps/shrink/container/shrink-file'
import { shrinkFlagsFor } from '../../../packages/shared/src/shrink'
import * as concurrencyPool from './concurrency-pool'
import { measureInkContrast } from './ink-contrast'
import { createIO } from './io'
import { optimizeDocument, optimizeGlb, parseOptimizeArgs, solidifyMaterials } from './optimize'
import {
  auditArtworkAlpha,
  classifyArtworkForGate,
  compressTexturesForArtwork,
  findCrushedArtwork,
} from './texture-artwork'
import { estimateGpuTextures, foldConstantTextures } from './texture-fold'
import { TextureProbeCache } from './texture-probe-cache'
import * as texturesModule from './textures'
import { inspectGlb } from './validate'

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function rgbaPng(
  width: number,
  height: number,
  mode: 'opaque-alpha' | 'binary' | 'graded',
  seed = 1,
): Promise<Uint8Array> {
  const raw = Buffer.alloc(width * height * 4)
  let s = (seed + 1) * 2654435761
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      s ^= s << 13
      s ^= s >>> 17
      s ^= s << 5
      const i = (y * width + x) * 4
      raw[i] = s & 255
      raw[i + 1] = (s >>> 8) & 255
      raw[i + 2] = (s >>> 16) & 255
      if (mode === 'opaque-alpha') {
        raw[i + 3] = 255
      } else if (mode === 'binary') {
        const inside =
          x >= width / 4 && x < (width * 3) / 4 && y >= height / 4 && y < (height * 3) / 4
        raw[i + 3] = inside ? 255 : 0
      } else {
        raw[i + 3] = Math.round((255 * x) / Math.max(1, width - 1))
      }
    }
  }
  const buf = await sharp(raw, { raw: { width, height, channels: 4 } })
    .png({ compressionLevel: 1 })
    .toBuffer()
  return new Uint8Array(buf)
}

/**
 * Multi-colour striped PNG that encodes well below CRUSHED_BYTES_PER_PIXEL (0.012 bpp)
 * while carrying > 4 distinct colours and colour edges so `isFlatInk` does not exempt it.
 */
async function crushedDetailedWebp(
  width: number,
  height: number,
  seed: number,
): Promise<Uint8Array> {
  const raw = Buffer.alloc(width * height * 4)
  const palette: [number, number, number][] = [
    [220, 20, 40],
    [20, 180, 60],
    [30, 80, 220],
    [240, 200, 20],
    [200, 40, 200],
    [20, 200, 210],
  ]
  for (let y = 0; y < height; y++) {
    const band = Math.floor((y + seed * 7) / 8) % palette.length
    const [r, g, b] = palette[band]!
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
      raw[i + 3] = 255
    }
  }
  const buf = await sharp(raw, { raw: { width, height, channels: 4 } })
    .webp({ quality: 5 })
    .toBuffer()
  return new Uint8Array(buf)
}

function attachQuad(
  document: Document,
  name: string,
  material: ReturnType<Document['createMaterial']>,
  uvScale: number,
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
  const scene = document.getRoot().listScenes()[0] ?? document.createScene('Scene')
  scene.addChild(document.createNode(name).setMesh(document.createMesh(name).addPrimitive(prim)))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('TextureProbeCache', () => {
  it('deduplicates concurrent in-flight metadata() and alpha() calls by SHA-256 content digest', async () => {
    const cache = new TextureProbeCache()
    const imgA = await rgbaPng(64, 64, 'binary', 1)
    const imgB = new Uint8Array(imgA) // distinct Uint8Array instance with identical bytes
    const imgC = await rgbaPng(64, 64, 'binary', 2) // distinct content

    const origMeta = sharp.prototype.metadata as (...args: unknown[]) => Promise<unknown>
    const metaSpy = vi.spyOn(sharp.prototype, 'metadata').mockImplementation(function (
      this: Sharp,
      ...args: unknown[]
    ) {
      return delay(10).then(() => origMeta.apply(this, args))
    } as never)
    const alphaSpy = vi.spyOn(texturesModule, 'profileAlpha')

    const [m1, m2, m3, m4] = await Promise.all([
      cache.metadata(imgA),
      cache.metadata(imgA),
      cache.metadata(imgB),
      cache.metadata(imgC),
    ])
    expect(m1.width).toBe(64)
    expect(m2).toBe(m1)
    expect(m3).toBe(m1)
    expect(m4.width).toBe(64)
    expect(metaSpy).toHaveBeenCalledTimes(2)

    const [a1, a2, a3, a4] = await Promise.all([
      cache.alpha(imgA),
      cache.alpha(imgA),
      cache.alpha(imgB),
      cache.alpha(imgC),
    ])
    expect(a1.character).toBe('binary')
    expect(a2).toBe(a1)
    expect(a3).toBe(a1)
    expect(a4.character).toBe('binary')
    expect(alphaSpy).toHaveBeenCalledTimes(2)
  })

  it('propagates metadata rejection on invalid image bytes', async () => {
    const cache = new TextureProbeCache()
    const corrupt = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
    await expect(cache.metadata(corrupt)).rejects.toThrow()
    const profile = await cache.alpha(corrupt)
    expect(profile.character).toBe('unknown')
  })
})

describe('profileAlpha single-decode invariant across optimizeDocument and inspectGlb', () => {
  it('invokes profileAlpha at most once per unique Uint8Array across optimizeDocument', async () => {
    const doc = new Document()
    // Fabric BLEND materials with wide UV span (300, real fabric median is ~295)
    // so neither artworkByGeometry nor name checks skip them in fold/compress/gpu passes.
    const fabricImgs = [
      await rgbaPng(128, 128, 'opaque-alpha', 1),
      await rgbaPng(128, 128, 'opaque-alpha', 2),
    ]
    for (let i = 0; i < fabricImgs.length; i++) {
      const tex = doc.createTexture(`fabric_${i}`).setImage(fabricImgs[i]!).setMimeType('image/png')
      // Bind each fabric texture to two BLEND materials to exercise deduplication too.
      const matA = doc
        .createMaterial(`Cotton_${i}_A`)
        .setAlphaMode('BLEND')
        .setBaseColorTexture(tex)
      const matB = doc
        .createMaterial(`Cotton_${i}_B`)
        .setAlphaMode('BLEND')
        .setBaseColorTexture(tex)
      attachQuad(doc, `fabric_${i}_a`, matA, 300)
      attachQuad(doc, `fabric_${i}_b`, matB, 300)
    }

    // Unnamed binary-cutout decal on BLEND with wide UV span so isArtworkTexture must probe alpha.
    const decalImg = await rgbaPng(128, 128, 'binary', 3)
    const decalTex = doc.createTexture('').setImage(decalImg).setMimeType('image/png')
    const decalMat = doc.createMaterial('76197').setAlphaMode('BLEND').setBaseColorTexture(decalTex)
    attachQuad(doc, 'decal', decalMat, 300)

    const counts = new Map<Uint8Array, number>()
    const orig = texturesModule.profileAlpha
    vi.spyOn(texturesModule, 'profileAlpha').mockImplementation((buf: Uint8Array) => {
      counts.set(buf, (counts.get(buf) ?? 0) + 1)
      return orig(buf)
    })

    await optimizeDocument(doc, {
      texture: 'webp',
      opaque: true,
      maxTextureSize: 128,
      artworkMaxTextureSize: 128,
      textureConcurrency: 4,
    })

    // Raw buffers were profiled in solidifyMaterials, then reused in foldConstantTextures
    // and compressTexturesForArtwork without a second profileAlpha call.
    expect(counts.size).toBeGreaterThanOrEqual(3)
    for (const count of counts.values()) {
      expect(count).toBe(1)
    }
  })

  it('invokes profileAlpha at most once per unique Uint8Array across inspectGlb (findCrushedArtwork + auditArtworkAlpha)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'probe-cache-inspect-'))
    try {
      const file = join(dir, 'garment.glb')
      const doc = new Document()

      // Unnamed binary-cutout material on BLEND — triggers profileAlpha in both
      // findCrushedArtwork (classifyArtworkForGate) and auditArtworkAlpha.
      const cutoutImg = await rgbaPng(64, 64, 'binary', 10)
      const cutoutTex = doc.createTexture('').setImage(cutoutImg).setMimeType('image/png')
      attachQuad(
        doc,
        'unnamed_cutout',
        doc.createMaterial('76197').setAlphaMode('BLEND').setBaseColorTexture(cutoutTex),
        10,
      )

      // Named artwork on BLEND with graded alpha — skipped in findCrushedArtwork's
      // classifyArtworkForGate, then lazily profiled in auditArtworkAlpha.
      const softImg = await rgbaPng(64, 64, 'graded', 11)
      const softTex = doc.createTexture('brush').setImage(softImg).setMimeType('image/png')
      attachQuad(
        doc,
        'soft_logo',
        doc.createMaterial('RUN BRUSH LOGO').setAlphaMode('BLEND').setBaseColorTexture(softTex),
        10,
      )

      // Crushed unnamed artwork texture on BLEND — exercises crushed path + audit path sharing.
      const crushedImg = await crushedDetailedWebp(512, 512, 1)
      const crushedTex = doc.createTexture('').setImage(crushedImg).setMimeType('image/webp')
      attachQuad(
        doc,
        'crushed_mat',
        doc.createMaterial('Untitled_99').setAlphaMode('BLEND').setBaseColorTexture(crushedTex),
        1,
      )

      const io = await createIO()
      await io.write(file, doc)

      // First verify shared-cache inspectGlb profiles each Uint8Array at most once.
      const counts = new Map<Uint8Array, number>()
      const orig = texturesModule.profileAlpha
      vi.spyOn(texturesModule, 'profileAlpha').mockImplementation((buf: Uint8Array) => {
        counts.set(buf, (counts.get(buf) ?? 0) + 1)
        return orig(buf)
      })

      const report = await inspectGlb(file)
      expect(report.artworkAlphaProblems.length).toBeGreaterThan(0)
      expect(counts.size).toBeGreaterThanOrEqual(2)
      for (const count of counts.values()) {
        expect(count).toBe(1)
      }

      // Negative control: running findCrushedArtwork and auditArtworkAlpha WITHOUT a
      // shared cache decodes the unnamed cutout buffer twice, proving the test catches
      // a removed shared cache.
      counts.clear()
      const reloaded = await io.read(file)
      await findCrushedArtwork(reloaded)
      await auditArtworkAlpha(reloaded)
      const maxWithoutSharedCache = Math.max(...counts.values())
      expect(maxWithoutSharedCache).toBeGreaterThan(1)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('lazy classifyArtworkForGate and auditArtworkAlpha', () => {
  it('triggers zero profileAlpha calls for isThreadOrHardwareName and byName materials', async () => {
    const doc = new Document()
    const img = await rgbaPng(64, 64, 'binary', 20)
    const anonTex = doc.createTexture('').setImage(img).setMimeType('image/png')
    const namedTex = doc.createTexture('chest-logo').setImage(img).setMimeType('image/png')

    const threadMat = doc
      .createMaterial('Default Topstitch_3569')
      .setAlphaMode('BLEND')
      .setBaseColorTexture(anonTex)
    const hardwareMat = doc
      .createMaterial('Zipper_Pull')
      .setAlphaMode('BLEND')
      .setBaseColorTexture(anonTex)
    const byMatName = doc
      .createMaterial('RUN LOGO_3183')
      .setAlphaMode('BLEND')
      .setBaseColorTexture(anonTex)
    const byTexName = doc
      .createMaterial('Body_01')
      .setAlphaMode('BLEND')
      .setBaseColorTexture(namedTex)
    const byEmissiveName = doc
      .createMaterial('Body_02')
      .setAlphaMode('BLEND')
      .setBaseColorTexture(anonTex)
      .setEmissiveTexture(namedTex)

    const spy = vi.spyOn(texturesModule, 'profileAlpha')

    expect(await classifyArtworkForGate(threadMat)).toEqual({
      artwork: false,
      reason: null,
      excluded: true,
      alpha: null,
    })
    expect(await classifyArtworkForGate(hardwareMat)).toEqual({
      artwork: false,
      reason: null,
      excluded: true,
      alpha: null,
    })
    expect(await classifyArtworkForGate(byMatName)).toEqual({
      artwork: true,
      reason: 'name',
      excluded: false,
      alpha: null,
    })
    expect(await classifyArtworkForGate(byTexName)).toEqual({
      artwork: true,
      reason: 'name',
      excluded: false,
      alpha: null,
    })
    expect(await classifyArtworkForGate(byEmissiveName)).toEqual({
      artwork: true,
      reason: 'name',
      excluded: false,
      alpha: null,
    })
    expect(spy).not.toHaveBeenCalled()
  })

  it('skips alpha decodes for MASK and thread materials in auditArtworkAlpha while lazily profiling BLEND artwork', async () => {
    const doc = new Document()
    const cutout = await rgbaPng(64, 64, 'binary', 30)
    const soft = await rgbaPng(64, 64, 'graded', 31)

    const threadTex = doc.createTexture('t_thread').setImage(cutout).setMimeType('image/png')
    const maskGoodTex = doc.createTexture('t_mask_ok').setImage(cutout).setMimeType('image/png')
    const maskBadTex = doc.createTexture('t_mask_bad').setImage(cutout).setMimeType('image/png')
    const blendCutoutTex = doc
      .createTexture('t_blend_cut')
      .setImage(cutout)
      .setMimeType('image/png')
    const blendSoftTex = doc.createTexture('t_blend_soft').setImage(soft).setMimeType('image/png')
    const blendSheerTex = doc
      .createTexture('t_blend_sheer')
      .setImage(cutout)
      .setMimeType('image/png')
    const blendCorruptTex = doc
      .createTexture('t_blend_bad')
      .setImage(new Uint8Array([0x89, 0x50]))
      .setMimeType('image/png')

    doc.createMaterial('Default Topstitch_1').setAlphaMode('BLEND').setBaseColorTexture(threadTex)
    doc
      .createMaterial('RUN LOGO_MASK_OK')
      .setAlphaMode('MASK')
      .setAlphaCutoff(0.5)
      .setBaseColorTexture(maskGoodTex)
    doc
      .createMaterial('RUN LOGO_MASK_BAD')
      .setAlphaMode('MASK')
      .setAlphaCutoff(0.2)
      .setBaseColorTexture(maskBadTex)
    doc
      .createMaterial('RUN LOGO_BLEND_CUTOUT')
      .setAlphaMode('BLEND')
      .setBaseColorTexture(blendCutoutTex)
    doc.createMaterial('RUN BRUSH LOGO').setAlphaMode('BLEND').setBaseColorTexture(blendSoftTex)
    doc
      .createMaterial('RUN LOGO_SHEER')
      .setAlphaMode('BLEND')
      .setBaseColorFactor([1, 1, 1, 0.4])
      .setBaseColorTexture(blendSheerTex)
    doc
      .createMaterial('RUN LOGO_CORRUPT')
      .setAlphaMode('BLEND')
      .setBaseColorTexture(blendCorruptTex)
    doc.createMaterial('RUN LOGO_UNTEXTURED').setAlphaMode('BLEND')

    const spy = vi.spyOn(texturesModule, 'profileAlpha')
    const audit = await auditArtworkAlpha(doc)

    // Only the 4 textured BLEND artwork materials should have decoded alpha;
    // thread, MASK_OK, MASK_BAD, and UNTEXTURED must trigger zero profileAlpha calls.
    // Note: blendCutoutTex and blendSheerTex share the same `cutout` Uint8Array buffer,
    // so TextureProbeCache deduplicates them to 1 call -> 3 unique buffers total!
    expect(spy).toHaveBeenCalledTimes(3)
    expect(audit.problems).toEqual([
      { material: 'RUN LOGO_MASK_BAD', problem: 'cutoff' },
      { material: 'RUN LOGO_BLEND_CUTOUT', problem: 'blend' },
      { material: 'RUN LOGO_UNTEXTURED', problem: 'blend' },
    ])
    expect(audit.soft).toEqual([
      {
        material: 'RUN BRUSH LOGO',
        reason: 'graded',
        factor: 1,
        midFraction: expect.any(Number),
      },
      {
        material: 'RUN LOGO_SHEER',
        reason: 'sheer-factor',
        factor: 0.4,
        midFraction: expect.any(Number),
      },
      {
        material: 'RUN LOGO_CORRUPT',
        reason: 'undecodable',
        factor: 1,
        midFraction: 0,
      },
    ])
  })
})

describe('pooled passes use runWithTexturePool and preserve document order', () => {
  it('solidifyMaterials invokes runWithTexturePool concurrently and preserves deterministic results', async () => {
    const doc = new Document()
    const imgs: Uint8Array[] = []
    for (let i = 0; i < 6; i++) {
      const mode = i % 3 === 0 ? 'opaque-alpha' : i % 3 === 1 ? 'binary' : 'graded'
      const img = await rgbaPng(64, 64, mode, 100 + i)
      imgs.push(img)
      const tex = doc.createTexture(`tex_${i}`).setImage(img).setMimeType('image/png')
      doc.createMaterial(`Mat_${i}`).setAlphaMode('BLEND').setBaseColorTexture(tex)
    }

    const poolSpy = vi.spyOn(concurrencyPool, 'runWithTexturePool')
    let active = 0
    let maxActive = 0
    const origProfile = texturesModule.profileAlpha
    vi.spyOn(texturesModule, 'profileAlpha').mockImplementation(async (buf: Uint8Array) => {
      const idx = imgs.indexOf(buf)
      active++
      maxActive = Math.max(maxActive, active)
      // Reverse completion order so later indices finish first.
      await delay((imgs.length - Math.max(0, idx)) * 8)
      try {
        return await origProfile(buf)
      } finally {
        active--
      }
    })

    const result = await solidifyMaterials(doc, { concurrency: 4 })
    expect(poolSpy).toHaveBeenCalled()
    expect(maxActive).toBeGreaterThan(1)
    expect(maxActive).toBeLessThanOrEqual(4)
    expect(result).toEqual({
      opaqued: 2,
      masked: 2,
      keptBlend: 2,
      threadSoft: 0,
      doubleSided: 4,
    })
    const modes = doc
      .getRoot()
      .listMaterials()
      .map((m) => m.getAlphaMode())
    expect(modes).toEqual(['OPAQUE', 'MASK', 'BLEND', 'OPAQUE', 'MASK', 'BLEND'])
  })

  it('findCrushedArtwork invokes runWithTexturePool and returns results in original texture order', async () => {
    const doc = new Document()
    const imgs: Uint8Array[] = []
    for (let i = 0; i < 5; i++) {
      const img = await crushedDetailedWebp(512, 512, i + 1)
      imgs.push(img)
      const tex = doc.createTexture(`logo_${i}`).setImage(img).setMimeType('image/webp')
      doc.createMaterial(`Logo_Mat_${i}`).setBaseColorTexture(tex)
    }

    const poolSpy = vi.spyOn(concurrencyPool, 'runWithTexturePool')
    let active = 0
    let maxActive = 0
    const origProfile = texturesModule.profileAlpha
    vi.spyOn(texturesModule, 'profileAlpha').mockImplementation(async (buf: Uint8Array) => {
      const idx = imgs.indexOf(buf)
      active++
      maxActive = Math.max(maxActive, active)
      await delay((imgs.length - Math.max(0, idx)) * 8)
      try {
        return await origProfile(buf)
      } finally {
        active--
      }
    })

    const crushed = await findCrushedArtwork(doc, { concurrency: 4 })
    expect(poolSpy).toHaveBeenCalled()
    expect(maxActive).toBeGreaterThan(1)
    expect(crushed.map((c) => c.name)).toEqual(['logo_0', 'logo_1', 'logo_2', 'logo_3', 'logo_4'])
    expect(crushed.map((c) => c.index)).toEqual([0, 1, 2, 3, 4])
  })

  it('auditArtworkAlpha invokes runWithTexturePool and returns problems and soft lists in original material order', async () => {
    const doc = new Document()
    const imgs: Uint8Array[] = []
    for (let i = 0; i < 6; i++) {
      const isSoft = i % 2 === 1
      const img = await rgbaPng(64, 64, isSoft ? 'graded' : 'binary', 200 + i)
      imgs.push(img)
      const tex = doc.createTexture(`art_${i}`).setImage(img).setMimeType('image/png')
      doc.createMaterial(`RUN LOGO_${i}`).setAlphaMode('BLEND').setBaseColorTexture(tex)
    }

    const poolSpy = vi.spyOn(concurrencyPool, 'runWithTexturePool')
    let active = 0
    let maxActive = 0
    const origProfile = texturesModule.profileAlpha
    vi.spyOn(texturesModule, 'profileAlpha').mockImplementation(async (buf: Uint8Array) => {
      const idx = imgs.indexOf(buf)
      active++
      maxActive = Math.max(maxActive, active)
      await delay((imgs.length - Math.max(0, idx)) * 8)
      try {
        return await origProfile(buf)
      } finally {
        active--
      }
    })

    const audit = await auditArtworkAlpha(doc, { concurrency: 4 })
    expect(poolSpy).toHaveBeenCalled()
    expect(maxActive).toBeGreaterThan(1)
    expect(audit.problems.map((p) => p.material)).toEqual([
      'RUN LOGO_0',
      'RUN LOGO_2',
      'RUN LOGO_4',
    ])
    expect(audit.soft.map((s) => s.material)).toEqual(['RUN LOGO_1', 'RUN LOGO_3', 'RUN LOGO_5'])
  })
})

describe('extended content-keyed TextureProbeCache methods and cross-stage threading', () => {
  it('derives AlphaProfile inside solid() and reuses it in alpha() without calling profileAlpha', async () => {
    const cache = new TextureProbeCache()
    const binaryImg = await rgbaPng(64, 64, 'binary', 301)
    const binaryCopy = new Uint8Array(binaryImg)
    const rgbRaw = Buffer.alloc(64 * 64 * 3, 128)
    const rgbImg = new Uint8Array(
      await sharp(rgbRaw, { raw: { width: 64, height: 64, channels: 3 } })
        .png()
        .toBuffer(),
    )

    const expectedBinary = await texturesModule.profileAlpha(binaryImg)
    const alphaSpy = vi.spyOn(texturesModule, 'profileAlpha')

    expect(await cache.solid(binaryImg)).toBe(false)
    expect(await cache.solid(binaryCopy)).toBe(false)
    expect(await cache.alpha(binaryImg)).toEqual(expectedBinary)
    expect(await cache.alpha(binaryCopy)).toEqual(expectedBinary)

    expect(await cache.solid(rgbImg)).toBe(true)
    expect(await cache.alpha(rgbImg)).toEqual(texturesModule.NO_ALPHA_PROFILE)
    expect(alphaSpy).not.toHaveBeenCalled()
  })

  it('shares the 256 px resized RGBA decode between foldConstantTextures and measureInkContrast without retaining raw pixel buffers', async () => {
    const cache = new TextureProbeCache()
    const doc = new Document()
    const fabricImg = await rgbaPng(128, 128, 'opaque-alpha', 302)
    const logoImg = await rgbaPng(128, 128, 'binary', 303)

    const fabricTex = doc.createTexture('Fabric_Body').setImage(fabricImg).setMimeType('image/png')
    const logoTex = doc.createTexture('Chest_Logo').setImage(logoImg).setMimeType('image/png')

    const fabricMat = doc.createMaterial('Cotton_Body').setBaseColorTexture(fabricTex)
    const logoMat = doc.createMaterial('RUN LOGO').setBaseColorTexture(logoTex)
    attachQuad(doc, 'body', fabricMat, 300)
    attachQuad(doc, 'logo', logoMat, 1)

    const resizeSpy = vi.spyOn(sharp.prototype, 'resize')
    await doc.transform(foldConstantTextures({ probeCache: cache, concurrency: 1 }))
    expect(resizeSpy).toHaveBeenCalledTimes(1)

    // measureInkContrast reuses the cached 256 px decode for fabricTex (0 extra resize calls for fabricTex;
    // only logoTex, which foldConstantTextures skipped as artwork, decodes once).
    await measureInkContrast(
      doc,
      [
        {
          index: 1,
          meshIndex: 1,
          primitiveIndex: 0,
          materialName: 'RUN LOGO',
          alphaMode: 'MASK',
          layeredFraction: 0.9,
          frontness: 0.99,
          gapMm: 0.2,
          alignment: 1,
          supportPrimitive: null,
          supportMeshIndex: 0,
          supportPrimitiveIndex: 0,
          supportAhead: 0,
          verdict: { overlay: true, confidence: 0.95, reason: 'test' },
        },
      ],
      { probeCache: cache },
    )
    expect(resizeSpy).toHaveBeenCalledTimes(2)

    // Summary contains only derived numbers — never a raw pixel Buffer or Uint8Array.
    const summary = await cache.resizedRgba256(fabricImg)
    expect(summary).not.toBeNull()
    expect(Object.keys(summary!).sort()).toEqual(['channels', 'opaqueMeanLinear'])
    expect(summary?.channels).toHaveLength(4)
  })

  it('skips profileAlpha in findCrushedArtwork on OPAQUE materials whose textures clear CRUSHED_BYTES_PER_PIXEL', async () => {
    const doc = new Document()
    // 64x64 RGBA PNG (~16 KB -> ~4.0 bpp, well above CRUSHED_BYTES_PER_PIXEL = 0.02)
    const healthyFabric = await rgbaPng(64, 64, 'binary', 304)
    const tex = doc.createTexture('').setImage(healthyFabric).setMimeType('image/png')
    const mat = doc.createMaterial('Cotton_Opaque').setAlphaMode('OPAQUE').setBaseColorTexture(tex)
    attachQuad(doc, 'body', mat, 300)

    const alphaSpy = vi.spyOn(texturesModule, 'profileAlpha')
    const crushed = await findCrushedArtwork(doc)
    expect(crushed).toEqual([])
    expect(alphaSpy).not.toHaveBeenCalled()
  })

  it('hits seeded TextureProbeCache metadata in estimateGpuTextures and inspectGlb without re-reading WebP headers', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'probe-cache-seed-'))
    try {
      const outPath = join(dir, 'seeded.glb')
      const doc = new Document()
      const fabricImg = await rgbaPng(128, 128, 'opaque-alpha', 305)
      const normalImg = await rgbaPng(128, 128, 'opaque-alpha', 306)
      const logoTex = doc.createTexture('logo').setImage(fabricImg).setMimeType('image/png')
      const normalTex = doc.createTexture('normal').setImage(normalImg).setMimeType('image/png')
      const mat = doc
        .createMaterial('RUN LOGO')
        .setAlphaMode('OPAQUE')
        .setBaseColorTexture(logoTex)
        .setNormalTexture(normalTex)
      attachQuad(doc, 'body', mat, 300)

      const cache = new TextureProbeCache()
      await doc.transform(
        compressTexturesForArtwork({
          quality: 82,
          maxSize: 128,
          artworkQuality: 95,
          artworkMaxSize: 128,
          concurrency: 1,
          probeCache: cache,
        }),
      )

      const io = await createIO()
      const bytes = await io.writeBinary(doc)
      const reloaded = await io.readBinary(bytes)

      // After WebP encoding seeded metadata, estimateGpuTextures and inspectGlb's
      // findCrushedArtwork must hit the seeded metadata without calling sharp.metadata().
      const metaSpy = vi.spyOn(sharp.prototype, 'metadata')
      await doc.transform(estimateGpuTextures({ concurrency: 1, probeCache: cache }))
      await findCrushedArtwork(reloaded, { concurrency: 1, probeCache: cache })
      await inspectGlb(outPath, { document: reloaded, bytes, probeCache: cache })
      expect(metaSpy).not.toHaveBeenCalled()
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('cuts Sharp pixel decodes by at least 50% across shrinkFile on a multi-material shared-texture fixture and preserves byte-identical output', {
    timeout: 30_000,
  }, async () => {
    const dir = await mkdtemp(join(tmpdir(), 'probe-cache-shrink-'))
    try {
      const rawPath = join(dir, 'garment-raw.glb')
      const cachedOutPath = join(dir, 'garment-cached.glb')
      const uncachedOutPath = join(dir, 'garment-uncached.glb')

      // Build a multi-material, multi-colourway fixture with shared RGBA textures that
      // retain alpha through WebP encoding (a few edge pixels have alpha 250, still
      // opaque to solidifyMaterials, plus a binary logo and graded brush graphic).
      const doc = new Document()
      const variantsExt = doc.createExtension(KHRMaterialsVariants)
      const variants = ['Wine', 'Black', 'Slate'].map((n) => variantsExt.createVariant(n))
      const buffer = doc.createBuffer()

      const sharedFabricA = await rgbaPng(128, 128, 'graded', 401)
      const sharedFabricB = await rgbaPng(128, 128, 'graded', 402)
      const sharedLogo = await rgbaPng(128, 64, 'binary', 403)

      const texA = doc.createTexture('Fabric_A').setImage(sharedFabricA).setMimeType('image/png')
      const texB = doc.createTexture('Fabric_B').setImage(sharedFabricB).setMimeType('image/png')
      const texLogo = doc.createTexture('Logo').setImage(sharedLogo).setMimeType('image/png')

      const matsA = variants.map((_, i) =>
        doc
          .createMaterial(`Cloth_A_${i}`)
          .setAlphaMode('BLEND')
          .setBaseColorFactor([0.2 + i * 0.2, 0.2, 0.3, 1])
          .setBaseColorTexture(texA),
      )
      const matsB = variants.map((_, i) =>
        doc
          .createMaterial(`Cloth_B_${i}`)
          .setAlphaMode('BLEND')
          .setBaseColorFactor([0.3, 0.2 + i * 0.2, 0.2, 1])
          .setBaseColorTexture(texB),
      )
      const logoMats = variants.map((_, i) =>
        doc
          .createMaterial(`RUN LOGO_${i}`)
          .setAlphaMode('BLEND')
          .setBaseColorFactor([0.95, 0.95, 0.95, 1])
          .setBaseColorTexture(texLogo),
      )

      const addVariantQuad = (
        name: string,
        uvScale: number,
        mats: ReturnType<Document['createMaterial']>[],
      ) => {
        const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0])
        const uv = new Float32Array([0, 0, uvScale, 0, uvScale, uvScale, 0, uvScale])
        const idx = new Uint16Array([0, 1, 2, 0, 2, 3])
        const prim = doc
          .createPrimitive()
          .setAttribute(
            'POSITION',
            doc.createAccessor().setType('VEC3').setArray(pos).setBuffer(buffer),
          )
          .setAttribute(
            'TEXCOORD_0',
            doc.createAccessor().setType('VEC2').setArray(uv).setBuffer(buffer),
          )
          .setIndices(doc.createAccessor().setType('SCALAR').setArray(idx).setBuffer(buffer))
          .setMaterial(mats[0]!)
        const mappingList = variantsExt.createMappingList()
        for (let i = 0; i < variants.length; i++) {
          mappingList.addMapping(
            variantsExt.createMapping().addVariant(variants[i]!).setMaterial(mats[i]!),
          )
        }
        prim.setExtension('KHR_materials_variants', mappingList)
        const scene = doc.getRoot().listScenes()[0] ?? doc.createScene('Scene')
        scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)))
      }

      addVariantQuad('Body_A', 300, matsA)
      addVariantQuad('Body_B', 300, matsB)
      addVariantQuad('Chest_Logo', 1, logoMats)

      const io = await createIO()
      await io.write(rawPath, doc)

      // Spy on pipeline Sharp pixel decodes (excluding WebP encode outputs and
      // gltf-transform's internal ndarray-pixels calls inside prune()).
      const countPipelinePixelDecodes = async <T>(
        fn: () => Promise<T>,
      ): Promise<{ result: T; decodes: number }> => {
        let decodes = 0
        const webpInstances = new WeakSet<object>()
        const origWebp = sharp.prototype.webp
        const origToBuffer = sharp.prototype.toBuffer
        const origStats = sharp.prototype.stats
        const webpSpy = vi.spyOn(sharp.prototype, 'webp').mockImplementation(function (
          this: Sharp,
          ...args: unknown[]
        ) {
          webpInstances.add(this)
          return origWebp.apply(this, args as never)
        } as never)
        const toBufferSpy = vi.spyOn(sharp.prototype, 'toBuffer').mockImplementation(function (
          this: Sharp,
          ...args: unknown[]
        ) {
          if (!webpInstances.has(this)) {
            const stack = new Error().stack ?? ''
            if (!stack.includes('ndarray-pixels')) decodes++
          }
          return origToBuffer.apply(this, args as never)
        } as never)
        const statsSpy = vi.spyOn(sharp.prototype, 'stats').mockImplementation(function (
          this: Sharp,
          ...args: unknown[]
        ) {
          decodes++
          return origStats.apply(this, args as never)
        } as never)
        try {
          const result = await fn()
          return { result, decodes }
        } finally {
          webpSpy.mockRestore()
          toBufferSpy.mockRestore()
          statsSpy.mockRestore()
        }
      }

      const flags = shrinkFlagsFor('balanced')
      const { result: cachedRun, decodes: cachedDecodes } = await countPipelinePixelDecodes(() =>
        shrinkFile(rawPath, cachedOutPath, flags, 'garment-raw.glb'),
      )

      // Negative control: disable cross-pass caching by making TextureProbeCache return
      // a fresh uncached digest per call, simulating reverted cache threading.
      let seq = 0
      const uncachedDigestSpy = vi
        .spyOn(TextureProbeCache.prototype, 'digest')
        .mockImplementation(() => `uncached-${++seq}`)
      let uncachedDecodes = 0
      let uncachedBytes: Buffer
      let uncachedReport: Record<string, unknown>
      try {
        const uncached = await countPipelinePixelDecodes(() =>
          shrinkFile(rawPath, uncachedOutPath, flags, 'garment-raw.glb'),
        )
        uncachedDecodes = uncached.decodes
        uncachedBytes = uncached.result.bytes
        uncachedReport = uncached.result.report
      } finally {
        uncachedDigestSpy.mockRestore()
      }

      // At least 50% fewer Sharp pixel decodes than uncached baseline.
      expect(cachedDecodes).toBeLessThanOrEqual(Math.floor(uncachedDecodes * 0.5))
      // Output GLB bytes and report fields are identical.
      expect(cachedRun.bytes.equals(uncachedBytes)).toBe(true)
      expect(cachedRun.report).toEqual(uncachedReport)

      // Also verify standalone optimizeGlb with vs without a shared probeCache produces identical bytes.
      const standalonePathA = join(dir, 'garment-standalone-a.glb')
      const standalonePathB = join(dir, 'garment-standalone-b.glb')
      const { options } = parseOptimizeArgs([rawPath, '--out', standalonePathA, ...flags])
      await optimizeGlb(rawPath, standalonePathA, options)
      await optimizeGlb(rawPath, standalonePathB, {
        ...options,
        probeCache: new TextureProbeCache(),
      })
      expect((await readFile(standalonePathA)).equals(await readFile(standalonePathB))).toBe(true)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
