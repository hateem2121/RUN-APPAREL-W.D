/**
 * Repeatable benchmark harness comparing `optimizeDocument` with
 * `textureConcurrency: 1` (serial baseline) vs `textureConcurrency: 4`
 * on a synthetic GLB carrying 24 distinct 2048x2048 PNG textures
 * (mix of fabric, normal, solid shared, and binary-alpha artwork textures).
 *
 * Run from `tools/asset-pipeline`:
 *   npx --yes pnpm@12.15.0 --filter @run-apparel/asset-pipeline exec tsx scripts/benchmark-texture-concurrency.mts
 */
import { createHash } from 'node:crypto'
import { availableParallelism } from 'node:os'
import { performance } from 'node:perf_hooks'
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import sharp from 'sharp'
import { type OptimizeTelemetry, optimizeDocument } from '../src/optimize'

const SIZE = 2048

function fillNoiseRgb(width: number, height: number, seed: number): Buffer {
  const buf = Buffer.allocUnsafe(width * height * 3)
  let s = (seed + 1) * 2654435761
  for (let i = 0; i < buf.length; i += 3) {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    buf[i] = s & 255
    buf[i + 1] = (s >>> 8) & 255
    buf[i + 2] = (s >>> 16) & 255
  }
  return buf
}

async function makeFabricPng(seed: number): Promise<Uint8Array> {
  const raw = fillNoiseRgb(SIZE, SIZE, seed)
  return new Uint8Array(
    await sharp(raw, { raw: { width: SIZE, height: SIZE, channels: 3 } })
      .png({ compressionLevel: 1 })
      .toBuffer(),
  )
}

async function makeNormalPng(seed: number): Promise<Uint8Array> {
  const buf = Buffer.allocUnsafe(SIZE * SIZE * 3)
  let s = (seed + 101) * 2654435761
  for (let i = 0; i < buf.length; i += 3) {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    buf[i] = 100 + (s & 63)
    buf[i + 1] = 100 + ((s >>> 8) & 63)
    buf[i + 2] = 240 + ((s >>> 16) & 15)
  }
  return new Uint8Array(
    await sharp(buf, { raw: { width: SIZE, height: SIZE, channels: 3 } })
      .png({ compressionLevel: 1 })
      .toBuffer(),
  )
}

async function makeSolidPng(seed: number): Promise<Uint8Array> {
  return new Uint8Array(
    await sharp({
      create: {
        width: SIZE,
        height: SIZE,
        channels: 3,
        background: { r: 180 + seed * 5, g: 190 + seed * 3, b: 200 + seed * 2 },
      },
    })
      .png({ compressionLevel: 1 })
      .toBuffer(),
  )
}

async function makeArtworkCutoutPng(seed: number): Promise<Uint8Array> {
  const buf = Buffer.allocUnsafe(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const inside = x >= 512 && x < 1536 && y >= 640 && y < 1408
      const i = (y * SIZE + x) * 4
      buf[i] = (seed * 41 + x) & 255
      buf[i + 1] = (seed * 73 + y) & 255
      buf[i + 2] = (seed * 109) & 255
      buf[i + 3] = inside ? 255 : 0
    }
  }
  return new Uint8Array(
    await sharp(buf, { raw: { width: SIZE, height: SIZE, channels: 4 } })
      .png({ compressionLevel: 1 })
      .toBuffer(),
  )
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
  const mesh = document.createMesh(name).addPrimitive(prim)
  const node = document.createNode(name).setMesh(mesh)
  const scene = document.getRoot().listScenes()[0] ?? document.createScene('Scene')
  scene.addChild(node)
}

async function buildBenchmarkGlb(): Promise<Uint8Array> {
  const document = new Document()

  // 8 fabric baseColor + 8 normal maps = 16 textures
  for (let i = 0; i < 8; i++) {
    const base = document
      .createTexture(`fabric_${i}`)
      .setImage(await makeFabricPng(i))
      .setMimeType('image/png')
    const normal = document
      .createTexture(`normal_${i}`)
      .setImage(await makeNormalPng(i))
      .setMimeType('image/png')
    const mat = document
      .createMaterial(`Fabric_Panel_${i}`)
      .setBaseColorTexture(base)
      .setNormalTexture(normal)
    attachQuad(document, `fabric_quad_${i}`, mat, 10)
  }

  // 4 distinct shared solid textures (each bound to 2 materials) = 4 textures
  for (let i = 0; i < 4; i++) {
    const solid = document
      .createTexture(`solid_shared_${i}`)
      .setImage(await makeSolidPng(i))
      .setMimeType('image/png')
    const matA = document
      .createMaterial(`Solid_A_${i}`)
      .setBaseColorFactor([0.8, 0.3, 0.2, 1])
      .setBaseColorTexture(solid)
    const matB = document
      .createMaterial(`Solid_B_${i}`)
      .setBaseColorFactor([0.2, 0.5, 0.8, 1])
      .setBaseColorTexture(solid)
    attachQuad(document, `solid_a_${i}`, matA, 10)
    attachQuad(document, `solid_b_${i}`, matB, 10)
  }

  // 4 binary-alpha artwork textures = 4 textures (total = 24 distinct 2048x2048 PNGs)
  for (let i = 0; i < 4; i++) {
    const art = document
      .createTexture(`chest-logo-${i}`)
      .setImage(await makeArtworkCutoutPng(i))
      .setMimeType('image/png')
    const mat = document
      .createMaterial(`Logo_Print_${i}`)
      .setAlphaMode('BLEND')
      .setBaseColorTexture(art)
    attachQuad(document, `logo_quad_${i}`, mat, 1)
  }

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  return io.writeBinary(document)
}

async function runPass(rawGlb: Uint8Array, textureConcurrency: number) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const doc = await io.readBinary(rawGlb)
  const telemetry: OptimizeTelemetry = {}

  let peakRss = process.memoryUsage().rss
  const sampler = setInterval(() => {
    const rss = process.memoryUsage().rss
    if (rss > peakRss) peakRss = rss
  }, 25)

  const t0 = performance.now()
  try {
    await optimizeDocument(
      doc,
      {
        texture: 'webp',
        maxTextureSize: 2048,
        artworkMaxTextureSize: 4096,
        opaque: true,
        textureConcurrency,
      },
      telemetry,
    )
  } finally {
    clearInterval(sampler)
  }
  const elapsedMs = performance.now() - t0
  peakRss = Math.max(peakRss, process.memoryUsage().rss)

  const outGlb = await io.writeBinary(doc)
  const sha256 = createHash('sha256').update(outGlb).digest('hex')
  return { elapsedMs, peakRss, sha256, bytes: outGlb.byteLength, telemetry }
}

const rawGlb = await buildBenchmarkGlb()
console.log(
  `Synthetic 24x 2048x2048 GLB built (${(rawGlb.byteLength / 1048576).toFixed(1)} MB) on ${availableParallelism()} vCPUs`,
)

const baseline = await runPass(rawGlb, 1)
const concurrent = await runPass(rawGlb, 4)

const speedup = baseline.elapsedMs / concurrent.elapsedMs
const giB = (bytes: number) => `${(bytes / (1024 * 1024 * 1024)).toFixed(3)} GiB`

console.log(
  `concurrency=1: ${baseline.elapsedMs.toFixed(0)} ms | peak RSS ${giB(baseline.peakRss)} | sha256 ${baseline.sha256.slice(0, 12)}`,
)
console.log(
  `concurrency=4: ${concurrent.elapsedMs.toFixed(0)} ms | peak RSS ${giB(concurrent.peakRss)} | sha256 ${concurrent.sha256.slice(0, 12)}`,
)
console.log(
  `speedup: ${speedup.toFixed(2)}x | byte-identical: ${baseline.sha256 === concurrent.sha256}`,
)

if (baseline.sha256 !== concurrent.sha256) {
  console.error('ERROR: GLB outputs differ between concurrency=1 and concurrency=4!')
  process.exit(1)
}
