import { existsSync } from 'node:fs'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Document, NodeIO } from '@gltf-transform/core'
import { type Browser, chromium } from '@playwright/test'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { OVERLAY_BIAS_FACTOR, OVERLAY_BIAS_UNITS } from './overlay-depth'
import { renderHarnessPage, startHarnessServer } from './render'
import { type ReviewServerHandle, startReviewServer } from './review-server'
import { DECAL_OFFSET_FACTOR, DECAL_OFFSET_UNITS, MIN_NEAR } from './viewer-page'

/**
 * THE INSTRUMENTS, DRIVEN IN A REAL BROWSER — audit HR-7, 2026-09-02.
 *
 * Until now every test of the two local pages checked TEXT: that the page source
 * contained "Object.defineProperty(camera, 'near'". A future model-viewer that
 * renamed one internal symbol would leave every one of those tests green while the
 * page quietly stopped doing any of it. This file loads a fixture into Chromium and
 * reads the internals back: the camera's near plane must be the adaptive value, not
 * model-viewer's own pinned one, and a material that should be biased must come back
 * with polygonOffset set. The negative control is the OLD page — the harness with
 * instruments off — which must read back exactly the way the audit found it.
 *
 * ⚠️ NEEDS CHROMIUM. The unit suite runs in CI's `verify-tests` job on a plain runner with no
 * browser, so this file SKIPS there and says so; the `artwork` job, which runs inside
 * the Playwright container, runs it with `REQUIRE_CHROMIUM=1` via
 * `pnpm --filter @run-apparel/asset-pipeline test:browser` so a missing browser fails closed.
 * A skip here is loud on purpose: a skipped browser test is not a passed one.
 */

const REQUIRE_CHROMIUM = process.env.REQUIRE_CHROMIUM === '1'

const chromiumAvailable = (() => {
  try {
    const path = process.env.PLAYWRIGHT_CHROMIUM_PATH ?? chromium.executablePath()
    return existsSync(path)
  } catch {
    return false
  }
})()

it('has Chromium available whenever REQUIRE_CHROMIUM=1 (the CI artwork job)', () => {
  expect(
    REQUIRE_CHROMIUM && !chromiumAvailable,
    'REQUIRE_CHROMIUM=1 was set, but no Playwright Chromium executable was found',
  ).toBe(false)
})

/**
 * A garment in miniature: a fabric panel (OPAQUE), a printed cut-out on it (MASK,
 * which three.js exposes as alphaTest > 0 — the first bias mechanism) and an opaque
 * printed layer the pipeline flagged with a depthBias record (the second mechanism,
 * which three.js copies from material extras to userData).
 */
async function fixtureGlb(dir: string): Promise<string> {
  const doc = new Document()
  const buffer = doc.createBuffer()
  const quad = (name: string, z: number, size: number) => {
    const position = doc
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([-size, -size, z, size, -size, z, size, size, z, -size, size, z]))
      .setBuffer(buffer)
    const normal = doc
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]))
      .setBuffer(buffer)
    const indices = doc
      .createAccessor()
      .setType('SCALAR')
      .setArray(new Uint16Array([0, 1, 2, 0, 2, 3]))
      .setBuffer(buffer)
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', position)
      .setAttribute('NORMAL', normal)
      .setIndices(indices)
    const mesh = doc.createMesh(name).addPrimitive(prim)
    const node = doc.createNode(name).setMesh(mesh)
    return { prim, node }
  }
  const scene = doc.createScene('scene')
  const fabric = doc.createMaterial('FABRIC 1').setBaseColorFactor([0.5, 0.2, 0.2, 1])
  const cutout = doc
    .createMaterial('RUN LOGO')
    .setBaseColorFactor([1, 1, 1, 1])
    .setAlphaMode('MASK')
    .setAlphaCutoff(0.5)
  const overlay = doc.createMaterial('OPAQUE OVERLAY').setBaseColorFactor([0.1, 0.1, 0.9, 1])
  overlay.setExtras({
    // What the pipeline writes (overlay-depth.ts), not the cut-out constant: since
    // 2026-09-27 that is factor 0 / units -64, which the old band would have refused.
    depthBias: { enabled: true, factor: OVERLAY_BIAS_FACTOR, units: OVERLAY_BIAS_UNITS },
  })
  const a = quad('panel', 0, 0.5)
  a.prim.setMaterial(fabric)
  const b = quad('print', 0.0001, 0.2)
  b.prim.setMaterial(cutout)
  const c = quad('overlay', 0.0002, 0.1)
  c.prim.setMaterial(overlay)
  for (const { node } of [a, b, c]) scene.addChild(node)
  const file = join(dir, 'instruments-fixture.glb')
  await writeFile(file, await new NodeIO().writeBinary(doc))
  return file
}

interface Probe {
  hasInstruments: boolean
  nearPlane: { installed: boolean; skipped: string } | null
  nearIsGetter: boolean
  near: number | null
  bias: { biased: number; overlays: number; unreachable: number } | null
  biased: string[]
}

const PROBE = `(() => {
  const mv = document.getElementById('mv')
  const inst = window.__instruments ?? null
  const internalCamera = (element) => {
    for (const sym of Object.getOwnPropertySymbols(element)) {
      const value = element[sym]
      if (value && value.isObject3D && value.camera) return value.camera
    }
    return null
  }
  const backingOf = (material) => {
    for (const source of [material, Object.getPrototypeOf(material)]) {
      if (!source) continue
      for (const symbol of Object.getOwnPropertySymbols(source)) {
        if (symbol.description !== 'backingThreeMaterial') continue
        const value = material[symbol]
        if (value && typeof value === 'object') return value
      }
    }
    return null
  }
  const cam = internalCamera(mv)
  const d = cam ? Object.getOwnPropertyDescriptor(cam, 'near') : null
  const biased = []
  for (const m of mv.model ? mv.model.materials : []) {
    const b = backingOf(m)
    if (b && b.polygonOffset === true) biased.push(m.name + '@' + b.polygonOffsetFactor + '/' + b.polygonOffsetUnits)
  }
  return {
    hasInstruments: inst !== null,
    nearPlane: inst ? inst.nearPlane : null,
    nearIsGetter: !!(d && typeof d.get === 'function'),
    near: cam ? cam.near : null,
    bias: inst ? inst.bias : null,
    biased,
  }
})()`

describe.skipIf(!chromiumAvailable && !REQUIRE_CHROMIUM)(
  'the instruments, read back from a real browser (HR-7)',
  () => {
    let browser: Browser
    let dir: string
    let glb: string
    let review: ReviewServerHandle
    const harnessServers: { close(): Promise<void> }[] = []

    beforeAll(async () => {
      dir = await mkdtemp(join(tmpdir(), 'instruments-'))
      glb = await fixtureGlb(dir)
      review = await startReviewServer([dir], 0)
      browser = await chromium.launch({
        ...(process.env.PLAYWRIGHT_CHROMIUM_PATH
          ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH }
          : {}),
        args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
      })
    }, 120_000)

    afterAll(async () => {
      await browser?.close()
      await review?.close()
      for (const s of harnessServers) await s.close()
    })

    const harness = async (instruments: boolean) => {
      const { server, port } = await startHarnessServer(glb, renderHarnessPage({ instruments }))
      harnessServers.push({ close: () => new Promise((r) => server.close(() => r())) })
      return `http://127.0.0.1:${port}/`
    }

    const probe = async (url: string): Promise<Probe> => {
      const page = await browser.newPage({ viewport: { width: 400, height: 400 } })
      await page.goto(url, { waitUntil: 'domcontentloaded' })
      // A string, not a function: this package's tsconfig has no DOM types, and the
      // expression only ever runs in the page.
      await page.waitForFunction(
        '(() => { const mv = document.getElementById("mv"); return !!(mv && mv.model && mv.model.materials && mv.model.materials.length) })()',
        null,
        { timeout: 60_000 },
      )
      // One painted frame after 'load', so the load-time install has run.
      await page.waitForTimeout(500)
      const result = (await page.evaluate(PROBE)) as Probe
      await page.close()
      return result
    }

    it('the render harness installs the adaptive near plane and biases both kinds of print', async () => {
      const p = await probe(await harness(true))
      expect(p.hasInstruments).toBe(true)
      expect(p.nearPlane).toEqual({ installed: true, skipped: '' })
      expect(p.nearIsGetter).toBe(true)
      // The adaptive value: never below MIN_NEAR, and well above model-viewer's pin.
      expect(p.near).toBeGreaterThanOrEqual(MIN_NEAR)
      expect(p.bias).toMatchObject({ biased: 2, overlays: 1, unreachable: 0 })
      expect(p.biased.sort()).toEqual([
        `OPAQUE OVERLAY@${OVERLAY_BIAS_FACTOR}/${OVERLAY_BIAS_UNITS}`,
        `RUN LOGO@${DECAL_OFFSET_FACTOR}/${DECAL_OFFSET_UNITS}`,
      ])
    }, 120_000)

    /**
     * THE BLANK MACRO FRAMES, 2026-09-02. The near-plane getter is consulted only when
     * three.js rebuilds the projection, which model-viewer does on a field-of-view
     * change and never on a radius-only move. A far view followed by a near view kept
     * the far plane, clipped the garment, and rendered flat grey — which the compare
     * step scored as a 0.00% match. This drives that exact sequence and asserts the
     * plane in the projection is the plane the current radius calls for.
     */
    it('the near plane follows a radius-only camera move (the blank macro frames)', async () => {
      const page = await browser.newPage({ viewport: { width: 400, height: 400 } })
      await page.goto(await harness(true), { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(
        '(() => { const i = window.__instruments; return !!(i && i.nearPlane.installed) })()',
        null,
        { timeout: 60_000 },
      )
      const result = (await page.evaluate(`(async () => {
      const mv = document.getElementById('mv')
      const inst = window.__instruments
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const projectedNear = () => {
        // What the GPU actually uses: read back from the projection matrix, not the getter.
        const m = inst.camera().projectionMatrix.elements
        return m[14] / (m[10] - 1)
      }
      mv.fieldOfView = '7deg'
      mv.cameraOrbit = '0deg 90deg 300%'
      mv.jumpCameraToGoal(); await mv.updateComplete; await frames()
      const far = { radius: mv.getCameraOrbit().radius, projected: projectedNear() }
      mv.cameraOrbit = '0deg 90deg 40%'
      mv.jumpCameraToGoal(); await mv.updateComplete; await frames()
      const near = { radius: mv.getCameraOrbit().radius, projected: projectedNear(), expected: inst.nearPlaneFor(mv.getCameraOrbit().radius) }
      return { far, near }
    })()`)) as {
        far: { radius: number; projected: number }
        near: { radius: number; projected: number; expected: number }
      }
      await page.close()
      expect(result.near.radius).toBeLessThan(result.far.radius)
      // The projection moved with the radius...
      expect(result.near.projected).toBeLessThan(result.far.projected)
      // ...and to the value the getter defines for THIS radius (1% tolerance on a float
      // read back through the matrix).
      expect(
        Math.abs(result.near.projected - result.near.expected) / result.near.expected,
      ).toBeLessThan(0.01)
    }, 120_000)

    it('NEGATIVE CONTROL: without the refresh, the far plane survives the move — the defect, reproduced', async () => {
      const page = await browser.newPage({ viewport: { width: 400, height: 400 } })
      await page.goto(await harness(true), { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(
        '(() => { const i = window.__instruments; return !!(i && i.nearPlane.installed) })()',
        null,
        { timeout: 60_000 },
      )
      const result = (await page.evaluate(`(async () => {
      const mv = document.getElementById('mv')
      const inst = window.__instruments
      mv.removeEventListener('camera-change', inst.refreshProjection)
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const projectedNear = () => { const m = inst.camera().projectionMatrix.elements; return m[14] / (m[10] - 1) }
      mv.fieldOfView = '7deg'
      mv.cameraOrbit = '0deg 90deg 300%'
      mv.jumpCameraToGoal(); await mv.updateComplete; await frames()
      const far = projectedNear()
      const farRadius = mv.getCameraOrbit().radius
      mv.cameraOrbit = '0deg 90deg 40%'
      mv.jumpCameraToGoal(); await mv.updateComplete; await frames()
      return { far, farRadius, stale: projectedNear(), nearRadius: mv.getCameraOrbit().radius, expected: inst.nearPlaneFor(mv.getCameraOrbit().radius), min: mv.minCameraOrbit, max: mv.maxCameraOrbit, dims: mv.getDimensions() }
    })()`)) as {
        far: number
        farRadius: number
        stale: number
        nearRadius: number
        expected: number
        min: string
        max: string
        dims: unknown
      }
      await page.close()
      // The getter says one thing, the projection still holds the other: the plane did
      // not move with the radius, and it is not the plane this radius calls for.
      expect(result.nearRadius).not.toBeCloseTo(result.farRadius, 1)
      expect(Math.abs(result.stale - result.far) / result.far).toBeLessThan(0.01)
      expect(Math.abs(result.stale - result.expected) / result.expected).toBeGreaterThan(0.05)
    }, 120_000)

    it('NEGATIVE CONTROL: the old page (instruments off) reads back exactly as the audit found it', async () => {
      const instrumented = await probe(await harness(true))
      const p = await probe(await harness(false))
      expect(p.hasInstruments).toBe(false)
      expect(p.nearIsGetter).toBe(false)
      // model-viewer's own pinned near plane: a plain number, and CLOSER than the
      // adaptive value the instrumented page computes for the same camera — which is
      // the whole defect, depth precision spent on a slab of empty space in front of
      // the garment (0.00436 m against 0.799 m on the audit's garment, HR-3).
      expect(p.near).not.toBeNull()
      expect(p.near as number).toBeLessThan(instrumented.near as number)
      expect(p.biased).toEqual([])
    }, 120_000)

    it('the review page carries the same instruments', async () => {
      const p = await probe(`${review.url}g/0/0`)
      expect(p.nearPlane).toEqual({ installed: true, skipped: '' })
      expect(p.nearIsGetter).toBe(true)
      expect(p.biased).toHaveLength(2)
    }, 120_000)
  },
)

if (!chromiumAvailable && !REQUIRE_CHROMIUM) {
  it('⚠️ SKIPPED: no Chromium here — the artwork CI job runs this file in the Playwright container', () => {
    expect(chromiumAvailable).toBe(false)
  })
}
