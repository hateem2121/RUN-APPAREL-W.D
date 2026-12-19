import { crc32, deflateSync } from 'node:zlib'
import { expect, test } from '@playwright/test'

/**
 * A GARMENT'S 3D STARTS IN SHORT STEPS — visual audit finding 8 (2026-12-19).
 *
 * The live garment page kept a phone (Chrome, CPU slowed 4x) busy for 465-691 ms on a first visit while
 * the 3D started: model-viewer walked every vertex of the garment three times in one task to measure it,
 * then sent all of its pictures to the graphics card inside the first draw. The model-viewer patch
 * (`patches/@google__model-viewer@4.4.0.patch`, guarded by `apps/cms/src/modelViewerSteps.test.ts`)
 * measures in steps of about 8 ms and sends one picture per task before the first draw.
 *
 * The seeded fixture cannot show either: n001.glb is 86 KB with small pictures, so its whole start fits
 * in one short task. This file therefore builds its own garment in memory, heavy where production is
 * heavy: six 2048x2048 pictures (rxps has fifteen, 1-8 megapixels each) and 3.6 million vertices (rxps has
 * 237,776 after decompression), stored as 16-bit numbers as production stores them (KHR_mesh_quantization).
 * Upload cost follows pixels and the walk follows vertices, so solid colours are enough.
 *
 * Two measurements, with the CPU slowed 4x as on a mid-range phone:
 *  1. No long task (over 50 ms) carries more than one of the big pictures. Before the patch all six
 *     went up inside the first draw.
 *  2. During the measuring walk — after the last of the six 2048x2048 pictures finishes decoding
 *     (`createImageBitmap`, which `GLTFLoader` awaits before `setupScene()` starts the walk) and
 *     before the first WebGL call of `updateShadow()` / `compileAsync()` / texture upload — no task
 *     runs longer than 400 ms. Before the patch the walk was one task several times that (760-823 ms
 *     on a 2026 Mac; 2,087-3,845 ms on a 4-CPU Linux runner).
 *     The window used to start at the GLB download's `responseEnd` and end at `firstUpload`, which
 *     also swept in the HDR lighting prefilter (up to 692 ms solo / 2,036 ms under `--workers=3` on
 *     SwiftShader), reading and parsing the 43 MB synthetic GLB (459-479 ms), decoding the six PNGs,
 *     and `compileAsync()` shader compilation (154-594 ms) — causing CI flakes while the walk itself
 *     produced zero long tasks. Bracketing the walk by `lastDecode` and each task's first WebGL call
 *     excludes those unrelated unchunked phases without weakening the check on the walk.
 * Both were checked against a build without the patch (see the pull request).
 *
 * In the `webgl` project on purpose (its `testMatch`): without a WebGL context nothing here runs.
 */

const SIZE = 2048
const PICTURES = 6
const VERTICES_PER_PIECE = 600_000 // 200,000 non-indexed triangles; 3,600,000 vertices in all
const STRIDE = 8 // a 16-bit VEC3 padded to 4-byte rows, as glTF requires

/** A solid-colour RGB PNG, written by hand (zlib only) so the test needs no image library. */
function png(width: number, height: number, rgb: [number, number, number]) {
  const row = Buffer.alloc(1 + width * 3)
  for (let x = 0; x < width; x++) row.set(rgb, 1 + x * 3)
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4)
    length.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 2, 0, 0, 0], 8) // 8-bit RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** A GLB of PICTURES pieces of cloth, each a cloud of tiny triangles with its own picture. */
function heavyGarment() {
  const parts: Buffer[] = []
  const bufferViews: object[] = []
  let offset = 0
  const push = (data: Buffer, byteStride?: number) => {
    const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)])
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length, byteStride })
    parts.push(padded)
    offset += padded.length
    return bufferViews.length - 1
  }
  const accessors: object[] = []
  const primitives: object[] = []
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  for (let piece = 0; piece < PICTURES; piece++) {
    // Normalized 16-bit: -32767..32767 means -1..1, which the node's scale makes garment-sized.
    const positions = new Int16Array((VERTICES_PER_PIECE * STRIDE) / 2)
    const uvs = new Uint16Array(VERTICES_PER_PIECE * 2)
    const q = () => Math.round(random() * 65000 - 32500)
    for (let v = 0; v < VERTICES_PER_PIECE; v += 3) {
      const [x, y, z] = [q(), q(), q()]
      for (let k = 0; k < 3; k++) {
        positions.set([x + (k === 1 ? 160 : 0), y + (k === 2 ? 160 : 0), z], ((v + k) * STRIDE) / 2)
        uvs.set([Math.floor(random() * 65535), Math.floor(random() * 65535)], (v + k) * 2)
      }
    }
    const position = push(Buffer.from(positions.buffer), STRIDE)
    const uv = push(Buffer.from(uvs.buffer))
    accessors.push(
      {
        bufferView: position,
        componentType: 5122,
        normalized: true,
        count: VERTICES_PER_PIECE,
        type: 'VEC3',
        min: [-32500, -32500, -32500],
        max: [32660, 32660, 32500],
      },
      {
        bufferView: uv,
        componentType: 5123,
        normalized: true,
        count: VERTICES_PER_PIECE,
        type: 'VEC2',
      },
    )
    primitives.push({
      attributes: { POSITION: accessors.length - 2, TEXCOORD_0: accessors.length - 1 },
      material: piece,
    })
  }
  const images = Array.from({ length: PICTURES }, (_, i) => ({
    bufferView: push(png(SIZE, SIZE, [40 * i, 255 - 30 * i, 120])),
    mimeType: 'image/png',
  }))
  const json = {
    asset: { version: '2.0' },
    extensionsUsed: ['KHR_mesh_quantization'],
    extensionsRequired: ['KHR_mesh_quantization'],
    scene: 0,
    scenes: [{ nodes: [0] }],
    // A garment-sized box: 0.6 m wide, 1.6 m tall, 0.3 m deep.
    nodes: [{ mesh: 0, translation: [0, 0.8, 0], scale: [0.3, 0.8, 0.15] }],
    meshes: [{ primitives }],
    materials: images.map((_, i) => ({
      pbrMetallicRoughness: { baseColorTexture: { index: i }, metallicFactor: 0 },
    })),
    textures: images.map((_, i) => ({ source: i })),
    images,
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }],
  }
  let text = Buffer.from(JSON.stringify(json))
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
  const bin = Buffer.concat(parts)
  const head = Buffer.alloc(12)
  head.writeUInt32LE(0x46546c67, 0)
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8)
  const chunkHead = (length: number, type: number) => {
    const b = Buffer.alloc(8)
    b.writeUInt32LE(length, 0)
    b.writeUInt32LE(type, 4)
    return b
  }
  return Buffer.concat([
    head,
    chunkHead(text.length, 0x4e4f534a),
    text,
    chunkHead(bin.length, 0x004e4942),
    bin,
  ])
}

test('a heavy garment starts in short steps: one picture per task, the measuring walk split', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000)
  const glb = heavyGarment()
  await page.route('**/api/public/viewer/**', async (route) => {
    const response = await route.fetch()
    const json = await response.json()
    json.product.glbUrl = `${new URL(json.product.glbUrl).origin}/fixtures/start-in-steps.glb`
    json.product.glbBytes = glb.length
    await route.fulfill({ response, json })
  })
  await page.route('**/fixtures/start-in-steps.glb', (route) =>
    route.fulfill({ body: glb, contentType: 'model/gltf-binary' }),
  )
  await page.addInitScript((size) => {
    const w = window as unknown as {
      __longTasks: { start: number; end: number }[]
      __uploads: number[]
      __decodes: number[]
      __glCalls: number[]
    }
    w.__longTasks = []
    w.__uploads = []
    w.__decodes = []
    w.__glCalls = []
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        w.__longTasks.push({ start: e.startTime, end: e.startTime + e.duration })
    }).observe({ type: 'longtask', buffered: true })
    // GLTFLoader decodes every embedded PNG via createImageBitmap before setupScene() begins the
    // measuring walk; recording each completion marks the exact start of the walk.
    const origCreateImageBitmap = window.createImageBitmap
    if (typeof origCreateImageBitmap === 'function') {
      window.createImageBitmap = function (
        this: unknown,
        ...args: Parameters<typeof createImageBitmap>
      ) {
        return origCreateImageBitmap.apply(this, args).then((bitmap) => {
          if (bitmap && bitmap.width === size) w.__decodes.push(performance.now())
          return bitmap
        })
      } as typeof createImageBitmap
    }
    // three.js sends a decoded picture with texSubImage2D (texImage2D on older paths), and
    // updateShadow() / compileAsync() touch bufferData / createProgram / compileShader / linkProgram
    // only after the measuring walk finishes.
    const proto = WebGL2RenderingContext.prototype as unknown as Record<string, unknown>
    for (const name of [
      'texSubImage2D',
      'texImage2D',
      'bufferData',
      'createProgram',
      'compileShader',
      'linkProgram',
    ] as const) {
      const original = proto[name] as (...args: unknown[]) => unknown
      proto[name] = function (this: unknown, ...args: unknown[]) {
        const now = performance.now()
        w.__glCalls.push(now)
        if (name === 'texSubImage2D' || name === 'texImage2D') {
          const source = args[args.length - 1] as { width?: number } | null
          if (source && typeof source === 'object' && source.width === size) w.__uploads.push(now)
        }
        return original.apply(this, args)
      }
    }
  }, SIZE)

  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await page.goto('/n001/wine')
  await page.waitForFunction(() => document.querySelector('model-viewer')?.loaded === true, null, {
    timeout: 90_000,
  })
  await page.waitForTimeout(1500)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })

  const { longTasks, uploads, decodes, glCalls, arrived } = await page.evaluate(() => {
    const w = window as unknown as {
      __longTasks: { start: number; end: number }[]
      __uploads: number[]
      __decodes: number[]
      __glCalls: number[]
    }
    const model = performance
      .getEntriesByType('resource')
      .find((e) => e.name.includes('/fixtures/start-in-steps.glb')) as PerformanceResourceTiming
    return {
      longTasks: w.__longTasks,
      uploads: w.__uploads,
      decodes: w.__decodes,
      glCalls: w.__glCalls,
      arrived: model?.responseEnd ?? -1,
    }
  })

  // The instrument saw the garment: every big picture decoded and went up once, after the model arrived.
  expect(arrived, 'the heavy model was never fetched').toBeGreaterThan(0)
  expect(decodes.length, 'the big pictures were not seen decoding').toBe(PICTURES)
  expect(uploads.length, 'the big pictures were not seen going to the graphics card').toBe(PICTURES)

  // 1. No long task carries more than one big picture. (Soft, so a failure here still reports 2.)
  const crowded = longTasks
    .map((t) => ({ ...t, pictures: uploads.filter((u) => u >= t.start && u <= t.end).length }))
    .filter((t) => t.pictures > 1)
  expect
    .soft(crowded.map((t) => `${Math.round(t.end - t.start)} ms task with ${t.pictures} pictures`))
    .toEqual([])

  // 2. During the measuring walk (after the last big picture finishes decoding and before the first
  // WebGL call inside each task prior to the first texture upload), no task runs past 400 ms.
  const lastDecode = Math.max(...decodes)
  const firstUpload = Math.min(...uploads)
  expect(firstUpload, 'textures uploaded before finishing decode').toBeGreaterThan(lastDecode)
  const walkDurations = longTasks
    .filter((t) => t.end > lastDecode && t.start < firstUpload)
    .map((t) => {
      const start = Math.max(t.start, lastDecode)
      const cap = Math.min(t.end, firstUpload)
      const firstGlInTask = glCalls.find((g) => g >= start && g <= cap)
      return (firstGlInTask ?? cap) - start
    })
    .filter((d) => d > 0)
  const longest = Math.max(0, ...walkDurations)
  expect(
    longest,
    `walk tasks: ${walkDurations.map((d) => Math.round(d)).join(', ')} ms`,
  ).toBeLessThan(400)
})
