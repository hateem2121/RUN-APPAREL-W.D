import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  checkGarment,
  modelsFor,
  sitemapSlugs,
  slugsToCheck,
  summarise,
} from './check-live-model-textures.mjs'

// ── Fixtures shaped like production (.claude/rules/tests-and-fixtures.md) ─────────────────────────
// Every live model is meshopt-compressed with WebP pictures behind EXT_texture_webp (audit E-064,
// 47 of 47). The live r-mxt ALSO carried one PNG, the 17,787 × 18,856 "17" print, beside them. So
// the fixture has a meshopt geometry view, WebP pictures, and optionally that PNG.

function webpVp8x(width, height) {
  const b = new Uint8Array(30)
  const v = new DataView(b.buffer)
  b.set(new TextEncoder().encode('RIFF'), 0)
  v.setUint32(4, 22, true)
  b.set(new TextEncoder().encode('WEBPVP8X'), 8)
  v.setUint32(16, 10, true)
  const u24 = (at, n) => {
    b[at] = n & 0xff
    b[at + 1] = (n >> 8) & 0xff
    b[at + 2] = (n >> 16) & 0xff
  }
  u24(24, width - 1)
  u24(27, height - 1)
  return b
}

function pngHeader(width, height) {
  const b = new Uint8Array(33)
  const v = new DataView(b.buffer)
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  v.setUint32(8, 13)
  b.set(new TextEncoder().encode('IHDR'), 12)
  v.setUint32(16, width)
  v.setUint32(20, height)
  return b
}

/** A GLB like the live ones: meshopt geometry, WebP baseColor maps, optionally one PNG print. */
function liveLikeGlb({ print, extra = 0 } = {}) {
  const pictures = [webpVp8x(4096, 1821), webpVp8x(2000, 2000)]
  for (let i = 0; i < extra; i++) pictures.push(webpVp8x(4096, 4096))
  if (print) pictures.push(pngHeader(print[0], print[1]))
  const geometry = new Uint8Array(64) // stands in for meshopt-compressed vertex data
  const parts = [geometry, ...pictures]
  const views = []
  let offset = 0
  for (const [i, part] of parts.entries()) {
    views.push({
      buffer: 0,
      byteOffset: offset,
      byteLength: part.length,
      ...(i === 0
        ? {
            extensions: {
              EXT_meshopt_compression: {
                buffer: 0,
                byteLength: 64,
                byteStride: 8,
                count: 8,
                mode: 'ATTRIBUTES',
              },
            },
          }
        : {}),
    })
    offset += part.length + ((4 - (part.length % 4)) % 4)
  }
  const bin = new Uint8Array(offset)
  for (const [i, part] of parts.entries()) bin.set(part, views[i].byteOffset)
  const images = pictures.map((p, i) => ({
    bufferView: i + 1,
    mimeType: p[0] === 0x89 ? 'image/png' : 'image/webp',
  }))
  const textures = images.map((img, i) =>
    img.mimeType === 'image/webp'
      ? { extensions: { EXT_texture_webp: { source: i } } }
      : { source: i },
  )
  const gltf = {
    asset: { version: '2.0', generator: 'glTF-Transform' },
    extensionsUsed: ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_materials_variants'],
    buffers: [{ byteLength: bin.length }],
    bufferViews: views,
    images,
    textures,
    materials: textures.map((_, i) => ({
      pbrMetallicRoughness: { baseColorTexture: { index: i } },
    })),
  }
  let json = new TextEncoder().encode(JSON.stringify(gltf))
  json = Uint8Array.from([...json, ...Array((4 - (json.length % 4)) % 4).fill(0x20)])
  const out = new Uint8Array(12 + 8 + json.length + 8 + bin.length)
  const v = new DataView(out.buffer)
  v.setUint32(0, 0x46546c67, true)
  v.setUint32(4, 2, true)
  v.setUint32(8, out.length, true)
  v.setUint32(12, json.length, true)
  v.setUint32(16, 0x4e4f534a, true)
  out.set(json, 20)
  v.setUint32(20 + json.length, bin.length, true)
  v.setUint32(24 + json.length, 0x004e4942, true)
  out.set(bin, 28 + json.length)
  return out
}

/** A fake fetch serving one garment's viewer payload and its model, like the live site. */
function fakeSite({ model, apiStatus = [200], modelStatus = [200], payload } = {}) {
  const calls = []
  const api = [...apiStatus]
  const media = [...modelStatus]
  const fetchImpl = async (url) => {
    calls.push(url)
    if (url.includes('/api/public/viewer/')) {
      const status = api.length > 1 ? api.shift() : api[0]
      if (status !== 200) return new Response('', { status })
      return Response.json(
        payload ?? {
          product: {
            variantMode: 'single-glb-variants',
            glbUrl: 'https://media.example/r-mxt-2026-09-28-optimized.glb',
            glbBytes: model.length,
          },
          colourways: [],
        },
      )
    }
    const status = media.length > 1 ? media.shift() : media[0]
    if (status !== 200) return new Response('', { status })
    return new Response(model, { headers: { 'content-type': 'model/gltf-binary' } })
  }
  return { fetchImpl, calls }
}

const opts = (fetchImpl) => ({ apiBase: 'https://cms.example', fetchImpl, pauseMs: 0 })

// ── The negative control, run both ways ───────────────────────────────────────────────────────────

test('a live-like model passes, and the same model with the r-mxt print fails, naming the picture', async () => {
  const good = await checkGarment('r-mxt', opts(fakeSite({ model: liveLikeGlb() }).fetchImpl))
  assert.equal(good.verdict, 'ok', good.lines.join('; '))

  const bad = await checkGarment(
    'r-mxt',
    opts(fakeSite({ model: liveLikeGlb({ print: [17787, 18856] }) }).fetchImpl),
  )
  assert.equal(bad.verdict, 'fail')
  assert.match(bad.lines.join(' '), /Image 2: 17787 × 18856 exceeds the 4096-pixel output limit/)
  assert.equal(summarise([good, bad]).code, 1)
})

test('one pixel over the edge fails; exactly 4096 passes', async () => {
  const at = await checkGarment(
    'x',
    opts(fakeSite({ model: liveLikeGlb({ print: [4096, 4096] }) }).fetchImpl),
  )
  const over = await checkGarment(
    'x',
    opts(fakeSite({ model: liveLikeGlb({ print: [4097, 10] }) }).fetchImpl),
  )
  assert.equal(at.verdict, 'ok', at.lines.join('; '))
  assert.equal(over.verdict, 'fail')
})

test('a model over the 256 MiB texture budget fails although no edge is over 4096', async () => {
  // A 4096² picture decodes to 64 MiB, 85.3 MiB with mipmaps. Two extra beside the live-like
  // pair stay under 256 MiB; three go over — the kaizen case (253.8 MiB estimated, E-064).
  const under = await checkGarment(
    'kaizen',
    opts(fakeSite({ model: liveLikeGlb({ extra: 2 }) }).fetchImpl),
  )
  const over = await checkGarment(
    'kaizen',
    opts(fakeSite({ model: liveLikeGlb({ extra: 3 }) }).fetchImpl),
  )
  assert.equal(under.verdict, 'ok', under.lines.join('; '))
  assert.equal(over.verdict, 'fail')
  assert.match(over.lines.join(' '), /256 MiB review budget/)
})

// ── Not checked is never a pass ───────────────────────────────────────────────────────────────────

test('a 403 twice is "not checked", exits 2, and is retried once before that', async () => {
  const site = fakeSite({ model: liveLikeGlb(), modelStatus: [403, 403] })
  const r = await checkGarment('kura', opts(site.fetchImpl))
  assert.equal(r.verdict, 'not-checked')
  assert.equal(site.calls.filter((u) => u.endsWith('.glb')).length, 2)
  assert.equal(summarise([r]).code, 2)
})

test('a 403 then a good answer is checked normally', async () => {
  const site = fakeSite({ model: liveLikeGlb(), apiStatus: [403, 200] })
  assert.equal((await checkGarment('kura', opts(site.fetchImpl))).verdict, 'ok')
})

test('a missing model (404) on a live garment is a failure, not a skip', async () => {
  const r = await checkGarment(
    'orbx',
    opts(fakeSite({ model: liveLikeGlb(), modelStatus: [404] }).fetchImpl),
  )
  assert.equal(r.verdict, 'fail')
  assert.match(r.lines.join(' '), /missing-media/)
})

test('a garment with no model on purpose is skipped; one with no model by accident fails', async () => {
  const soon = await checkGarment(
    'r-sps',
    opts(fakeSite({ payload: { product: { modelComingSoon: true }, colourways: [] } }).fetchImpl),
  )
  assert.equal(soon.verdict, 'skipped')
  const lost = await checkGarment(
    'r-xyz',
    opts(fakeSite({ payload: { product: { modelComingSoon: false }, colourways: [] } }).fetchImpl),
  )
  assert.equal(lost.verdict, 'fail')
  assert.equal(summarise([soon]).code, 0)
  assert.equal(summarise([]).code, 2, 'an empty list checked nothing')
})

// ── Which garments and which models ───────────────────────────────────────────────────────────────

test('the garment list is the repo list and the sitemap together', () => {
  const xml = `<url><loc>https://wear-run.com/products/kaizen/orange</loc></url>
    <url><loc>https://wear-run.com/products/kaizen/pink</loc></url>
    <url><loc>https://wear-run.com/ru/products/new-one/blue</loc></url>
    <url><loc>https://wear-run.com/journal/a-post</loc></url>`
  assert.deepEqual(sitemapSlugs(xml), ['kaizen', 'new-one'])
  assert.deepEqual(slugsToCheck([{ slug: 'rxps' }, { slug: 'kaizen' }], sitemapSlugs(xml)), [
    'kaizen',
    'new-one',
    'rxps',
  ])
})

test('separate-glb-per-colour checks each colour model once; single-glb checks the product model', () => {
  assert.deepEqual(
    modelsFor({
      product: { variantMode: 'separate-glb-per-colour', glbUrl: 'https://m/ignored.glb' },
      colourways: [
        { glbUrl: 'https://m/a.glb', glbBytes: 10 },
        { glbUrl: 'https://m/a.glb', glbBytes: 10 },
        { glbUrl: 'https://m/b.glb', glbBytes: 20 },
        { glbUrl: null },
      ],
    }),
    [
      { url: 'https://m/a.glb', bytes: 10 },
      { url: 'https://m/b.glb', bytes: 20 },
    ],
  )
  assert.deepEqual(modelsFor({ product: { glbUrl: 'https://m/p.glb', glbBytes: 5 } }), [
    { url: 'https://m/p.glb', bytes: 5 },
  ])
})

test('a download that breaks off once is tried again; twice is "not checked", never "broken"', async () => {
  const model = liveLikeGlb()
  const breaking = (times) => {
    let left = times
    return async (url) => {
      if (url.includes('/api/public/viewer/'))
        return Response.json({
          product: { glbUrl: 'https://media.example/kura.glb', glbBytes: model.length },
        })
      if (left-- > 0)
        return new Response(
          new ReadableStream({
            start(c) {
              c.enqueue(model.subarray(0, 100))
              c.error(new TypeError('terminated'))
            },
          }),
        )
      return new Response(model)
    }
  }
  assert.equal((await checkGarment('kura', opts(breaking(1)))).verdict, 'ok')
  const twice = await checkGarment('kura', opts(breaking(2)))
  assert.equal(twice.verdict, 'not-checked')
  assert.match(twice.lines.join(' '), /download broke off: terminated, twice/)
  assert.equal(summarise([twice]).code, 2)
})
