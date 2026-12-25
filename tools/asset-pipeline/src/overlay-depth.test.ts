import { Document } from '@gltf-transform/core'
import { describe, expect, it } from 'vitest'
import {
  MAX_ABS_BIAS,
  MIN_ABS_BIAS,
  OVERLAY_AUTO_CONFIDENCE,
  OVERLAY_BIAS_FACTOR,
  OVERLAY_BIAS_UNITS,
  OVERLAY_MIN_ALIGNMENT,
  OVERLAY_MIN_FRONTNESS,
  classifyOverlay,
  isFactorInBand,
  isUnitsInBand,
  measureOverlays,
  type OverlayMetrics,
} from './overlay-depth'

/**
 * ⚠️ EVERY NUMBER BELOW IS A MEASUREMENT, NOT AN INVENTION.
 *
 * Taken 2026-08-28 by running measureOverlays() over all 16 processed GLBs in
 * output/production and output/repair-check. They are pinned here so that changing a
 * threshold has to break a real garment before it can pass — the alternative is the
 * shape this repo keeps paying for, a fixture that cannot exhibit the defect it guards.
 */
const MEASURED = {
  /** Minecut Motion / t003 — the reported defect. Printed OPAQUE layer on cloth. */
  minecutGraphic: { layeredFraction: 0.501, frontness: 0.989, gapMm: 0.101, alignment: 1.0 },
  /** The cloth UNDER that graphic. Same stack, opposite side. Must never be biased. */
  minecutFabric: { layeredFraction: 0.978, frontness: 0.026, gapMm: 0.054, alignment: 1.0 },
  /** KINETIC SPLATTER — the other garment the owner named. */
  kineticBra: { layeredFraction: 1.01, frontness: 0.825, gapMm: 0.092, alignment: 1.0 },
  /** The cloth under it. */
  kineticCloth: { layeredFraction: 1.0, frontness: 0.061, gapMm: 0.028, alignment: 1.0 },
  /** p001's BODY PANEL — worst garment on the crude bias-everything screen test. */
  p001Body: { layeredFraction: 0.94, frontness: 0.34, gapMm: 0.115, alignment: 0.999 },
  /** Topstitch: a round cord lying on flat cloth. Touches along a line, not a plane. */
  topstitch: { layeredFraction: 0.21, frontness: 0.91, gapMm: 0.504, alignment: 0.933 },
  /** n001's zipper stopper — the nearest thing on the LIVE garment to a false positive. */
  n001Stopper: { layeredFraction: 0.42, frontness: 0.62, gapMm: 0.28, alignment: 0.972 },
} satisfies Record<string, OverlayMetrics>

describe('classifyOverlay — a printed layer, told from the cloth it sits on', () => {
  it('accepts the two garments measured to carry the defect', () => {
    for (const key of ['minecutGraphic', 'kineticBra'] as const) {
      const verdict = classifyOverlay(MEASURED[key])
      expect(verdict.overlay, key).toBe(true)
      expect(verdict.confidence, key).toBeGreaterThanOrEqual(OVERLAY_AUTO_CONFIDENCE)
    }
  })

  it('⚠️ THE CONSTRAINT — rejects the CLOTH under each of those prints', () => {
    // Both are OPAQUE, both are in a stack, both are 0.03-0.05 mm from their neighbour.
    // The only thing separating them from the print is which one is in front, and that
    // is the whole rule. A classifier that biased these would pull the garment body
    // through what is behind it.
    for (const key of ['minecutFabric', 'kineticCloth'] as const) {
      const verdict = classifyOverlay(MEASURED[key])
      expect(verdict.overlay, key).toBe(false)
      expect(verdict.reason, key).toContain('UNDERNEATH')
    }
  })

  it('⚠️ THE CONSTRAINT — rejects p001 body panels, the worst bias-everything garment', () => {
    // p001 measured 17.6% of the screen changed when EVERY opaque material was biased.
    // Its fleece interpenetrates its artwork, so 34% of it is in front and 66% behind:
    // genuinely ambiguous, and therefore not biased.
    const verdict = classifyOverlay(MEASURED.p001Body)
    expect(verdict.overlay).toBe(false)
    expect(verdict.confidence).toBe(0)
  })

  it('rejects topstitch and hardware, which touch cloth along a line', () => {
    for (const key of ['topstitch', 'n001Stopper'] as const) {
      expect(classifyOverlay(MEASURED[key]).overlay, key).toBe(false)
    }
  })

  it('rejects a surface too far away to fight for the depth test', () => {
    // Topstitch sits at 0.37-0.50 mm and does not z-fight; real prints are 0.05-0.30.
    const far = { ...MEASURED.minecutGraphic, gapMm: 0.6 }
    expect(classifyOverlay(far).overlay).toBe(false)
    expect(classifyOverlay(far).reason).toContain('too far')
  })

  it('rejects a surface with nothing stacked against it at all', () => {
    const alone = { layeredFraction: 0.02, frontness: 1, gapMm: 0.1, alignment: 1 }
    expect(classifyOverlay(alone).overlay).toBe(false)
    expect(classifyOverlay(alone).reason).toContain('not stacked')
  })

  it('⚠️ frontness is the discriminator, and the boundary is where it was measured', () => {
    // The two populations are 0.026-0.34 (cloth and ambiguous) and 0.82-0.99 (prints).
    // The threshold must sit in the empty band between them, not inside either.
    expect(OVERLAY_MIN_FRONTNESS).toBeGreaterThan(MEASURED.p001Body.frontness)
    expect(OVERLAY_MIN_FRONTNESS).toBeLessThan(MEASURED.kineticBra.frontness)
    const base = MEASURED.minecutGraphic
    expect(classifyOverlay({ ...base, frontness: OVERLAY_MIN_FRONTNESS }).overlay).toBe(true)
    expect(classifyOverlay({ ...base, frontness: OVERLAY_MIN_FRONTNESS - 0.001 }).overlay).toBe(
      false,
    )
  })

  it('⚠️ alignment must exclude topstitch, whose 0.93-0.97 is the real ceiling', () => {
    expect(OVERLAY_MIN_ALIGNMENT).toBeGreaterThan(MEASURED.topstitch.alignment)
    expect(OVERLAY_MIN_ALIGNMENT).toBeGreaterThan(MEASURED.n001Stopper.alignment)
  })

  it('holds a marginal overlay back for review instead of biasing it unattended', () => {
    // Right at every gate: an overlay, but not one to act on without a person looking.
    const marginal = { layeredFraction: 0.3, frontness: 0.76, gapMm: 0.299, alignment: 0.981 }
    const verdict = classifyOverlay(marginal)
    expect(verdict.overlay).toBe(true)
    expect(verdict.confidence).toBeLessThan(OVERLAY_AUTO_CONFIDENCE)
  })
})

describe('the bias value the pipeline writes', () => {
  it('⚠️ is a constant nudge with NO slope term — factor 0, units -64 (2026-09-27)', () => {
    // -8/-8 hid Minecut's waistband and pierced the Soccer collar: the slope term grows
    // on a panel seen at an angle until the print jumps a layer 2.5-5.3 mm in front of it.
    // Factor 0 / units -64 took that damage from 100% to 0.0-0.1% with blink unchanged
    // (docs/3d-viewer-forensics-2026-09-27, local session section 5).
    expect(OVERLAY_BIAS_FACTOR).toBe(0)
    expect(OVERLAY_BIAS_UNITS).toBe(-64)
  })

  it('⚠️ is the same band apps/viewer will obey — a wider one would be ignored', () => {
    // Duplicated as literals, not imported: biome's noRestrictedImports forbids the
    // cross-app import outside tests, and this package installs with plain npm inside
    // the shrink container. review-server.test.ts pins the viewer's own copy.
    expect(MIN_ABS_BIAS).toBe(8)
    expect(MAX_ABS_BIAS).toBe(64)
    expect(isFactorInBand(OVERLAY_BIAS_FACTOR)).toBe(true)
    expect(isUnitsInBand(OVERLAY_BIAS_UNITS)).toBe(true)
    // Files already live carry -8/-8 and must keep working until they are replaced.
    expect(isFactorInBand(-8)).toBe(true)
    expect(isUnitsInBand(-8)).toBe(true)
  })

  it('⚠️ NEGATIVE CONTROL — units: refuses -1, a positive value, 0 and anything past -64', () => {
    expect(isUnitsInBand(-1)).toBe(false)
    expect(isUnitsInBand(-4)).toBe(false)
    expect(isUnitsInBand(0)).toBe(false)
    expect(isUnitsInBand(8)).toBe(false)
    expect(isUnitsInBand(-512)).toBe(false)
    expect(isUnitsInBand(Number.NaN)).toBe(false)
  })

  it('⚠️ NEGATIVE CONTROL — factor: refuses any positive value and anything past -64', () => {
    // A positive factor pushes the print BEHIND the cloth it is printed on.
    expect(isFactorInBand(1)).toBe(false)
    expect(isFactorInBand(512)).toBe(false)
    expect(isFactorInBand(-65)).toBe(false)
    expect(isFactorInBand(Number.NaN)).toBe(false)
  })
})

/**
 * measureOverlays over REAL geometry.
 *
 * ⚠️ THE FIXTURE HAS TO BE ABLE TO EXHIBIT THE DEFECT, which here means two actual
 * surfaces stacked 0.1 mm apart — the separation measured on Minecut Motion. A fixture
 * of one lone quad would exercise every line of this function and prove nothing, which
 * is the failure shape recorded at the top of the root CLAUDE.md.
 */
describe('measureOverlays — geometry, not names', () => {
  /** A unit quad in the XZ plane at height `y`, facing +Y. */
  function quad(document: Document, y: number, name: string, flip = false) {
    const n = flip ? -1 : 1
    const position = document
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([0, y, 0, 1, y, 0, 1, y, 1, 0, y, 1]))
    const normal = document
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([0, n, 0, 0, n, 0, 0, n, 0, 0, n, 0]))
    const indices = document
      .createAccessor()
      .setType('SCALAR')
      .setArray(new Uint16Array([0, 1, 2, 0, 2, 3]))
    const primitive = document
      .createPrimitive()
      .setAttribute('POSITION', position)
      .setAttribute('NORMAL', normal)
      .setIndices(indices)
      .setMaterial(document.createMaterial(name))
    return document.createMesh(name).addPrimitive(primitive)
  }

  /** `y` values in METRES; the model is read in its own units and converted. */
  function scene(...layers: Array<{ y: number; name: string; flip?: boolean }>) {
    const document = new Document()
    document.createBuffer()
    const root = document.createScene()
    for (const layer of layers)
      root.addChild(
        document.createNode(layer.name).setMesh(quad(document, layer.y, layer.name, layer.flip)),
      )
    return document
  }

  const by = (readings: ReturnType<typeof measureOverlays>, name: string) =>
    readings.find((r) => r.materialName === name)

  it('⚠️ calls the FRONT layer of a 0.1 mm stack an overlay and the BACK layer not', () => {
    // The exact separation measured on Minecut Motion's graphic and the cloth under it.
    const readings = measureOverlays(scene({ y: 0, name: 'cloth' }, { y: 0.0001, name: 'print' }))
    const print = by(readings, 'print')
    const cloth = by(readings, 'cloth')
    expect(print?.verdict.overlay).toBe(true)
    expect(print?.gapMm).toBeCloseTo(0.1, 2)
    expect(print?.frontness).toBe(1)
    expect(print?.supportPrimitive).toBe('cloth')
    // THE CONSTRAINT: the surface underneath is never biased, whatever it is called.
    expect(cloth?.verdict.overlay).toBe(false)
    expect(cloth?.frontness).toBe(0)
  })

  it('⚠️ reports how much of a print its OWN cloth crosses in front of', () => {
    // 2026-12-23, The Aggressor Uniform: cloth and print are separate meshes, and on a fold the
    // cloth cuts through the "46". Only a print whose cloth never does may lose its slope term.
    const flat = scene({ y: 0, name: 'cloth' }, { y: 0.0001, name: 'print' })
    expect(by(measureOverlays(flat), 'print')?.supportAhead).toBe(0)

    // One of the print's two triangles dips 0.05 mm behind the cloth.
    const dips = scene({ y: 0, name: 'cloth' }, { y: 0.0001, name: 'print' })
    const print = dips.getRoot().listMeshes()[1]?.listPrimitives()[0]
    const [up, down] = [0.0001, -0.00005]
    print?.setIndices(null)
    print
      ?.getAttribute('POSITION')
      ?.setArray(
        new Float32Array([0, up, 0, 1, up, 0, 1, up, 1, 0, down, 0, 1, down, 1, 0, down, 1]),
      )
    print
      ?.getAttribute('NORMAL')
      ?.setArray(new Float32Array(18).map((_, i) => (i % 3 === 1 ? 1 : 0)))
    expect(by(measureOverlays(dips), 'print')?.supportAhead).toBe(0.5)

    // Wholly behind its cloth: nothing is behind it, so what covers it must count, not read "never".
    const buried = scene({ y: 0.0001, name: 'cloth' }, { y: 0, name: 'print' })
    expect(by(measureOverlays(buried), 'print')?.supportAhead).toBe(1)

    // Another PRINT in front is not the cloth: that is the case the slope term is dropped for.
    const stacked = scene(
      { y: 0, name: 'cloth' },
      { y: 0.0001, name: 'print' },
      { y: 0.0002, name: 'number' },
    )
    expect(by(measureOverlays(stacked), 'print')?.supportAhead).toBe(0)
  })

  it('⚠️ names EVERY surface right behind a print, not only the most common one', () => {
    // The robot's stack rule reads this list and nothing else (overlay-annotate.ts). Without it a number
    // lying partly on a pattern would be drawn under that pattern, and nothing else would notice.
    const partly = scene(
      { y: 0, name: 'cloth' },
      { y: 0.0001, name: 'pattern' },
      { y: 0.0002, name: 'number' },
    )
    // The pattern covers the half of the number where x is above 0.5: one of its two triangles.
    partly.getRoot().listNodes()[1]?.setTranslation([0.5, 0, 0])
    const readings = measureOverlays(partly)
    const index = (name: string) => by(readings, name)?.index
    const under = (name: string) => by(readings, name)?.supports?.slice().sort()
    expect(under('number')).toEqual([index('cloth'), index('pattern')])
    expect(under('pattern')).toEqual([index('cloth')])
    expect(under('cloth')).toEqual([])
  })

  it('leaves a surface with nothing behind it alone', () => {
    const readings = measureOverlays(scene({ y: 0, name: 'cloth' }))
    expect(by(readings, 'cloth')?.verdict.overlay).toBe(false)
    expect(by(readings, 'cloth')?.layeredFraction).toBe(0)
  })

  it('leaves two surfaces too far apart to fight for the depth test alone', () => {
    // 1.5 mm. Still inside the SEARCH radius, so it IS seen — and then rejected on the
    // gap, which is the branch that matters: seen and judged, not missed.
    const readings = measureOverlays(scene({ y: 0, name: 'cloth' }, { y: 0.0015, name: 'print' }))
    const print = by(readings, 'print')
    expect(print?.gapMm).toBeCloseTo(1.5, 1)
    expect(print?.verdict.overlay).toBe(false)
    expect(print?.verdict.reason).toContain('too far')
  })

  it('does not pair two surfaces whose normals face away from each other', () => {
    // A cloth panel with thickness: its outer and inner faces are 0.1 mm apart and
    // point in OPPOSITE directions. Pairing them would bias every panel in the
    // catalogue against its own back face.
    const readings = measureOverlays(
      scene({ y: 0, name: 'outer' }, { y: 0.0001, name: 'inner', flip: true }),
    )
    expect(by(readings, 'outer')?.verdict.overlay).toBe(false)
    expect(by(readings, 'inner')?.verdict.overlay).toBe(false)
  })

  it('reads a model authored in CENTIMETRES without putting every gap 10x out', () => {
    // glTF is metres by convention and every garment here measures ~1.0 tall, but a
    // 100-unit model is centimetres — and assuming metres would report a 0.1 mm stack
    // as 0.001 mm and classify nothing.
    const readings = measureOverlays(
      scene({ y: 0, name: 'cloth' }, { y: 0.01, name: 'print' }, { y: 100, name: 'far-marker' }),
    )
    expect(by(readings, 'print')?.gapMm).toBeCloseTo(0.1, 2)
    expect(by(readings, 'print')?.verdict.overlay).toBe(true)
  })

  it('falls back to the geometric normal when a primitive has none', () => {
    const document = scene({ y: 0, name: 'cloth' }, { y: 0.0001, name: 'print' })
    for (const mesh of document.getRoot().listMeshes())
      for (const primitive of mesh.listPrimitives()) primitive.setAttribute('NORMAL', null)
    const readings = measureOverlays(document)
    expect(readings).toHaveLength(2)
    // Winding gives both quads the same facing here, so one is in front of the other.
    expect(readings.filter((r) => r.verdict.overlay)).toHaveLength(1)
  })

  it('returns nothing for a document with no geometry', () => {
    expect(measureOverlays(new Document())).toEqual([])
  })

  it('reports mesh and primitive indices in glTF order, which the annotator relies on', () => {
    const readings = measureOverlays(scene({ y: 0, name: 'a' }, { y: 0.0001, name: 'b' }))
    expect(readings.map((r) => [r.meshIndex, r.primitiveIndex])).toEqual([
      [0, 0],
      [1, 0],
    ])
  })

  it('measures multi-cell triangles accurately across grid cell boundaries', () => {
    // Two 1 m × 1 m quads on a 256-cell grid (~3.9 mm cells) span 256 × 256 cells each,
    // plus a second smaller patch offset in X/Z so rays cross multiple cell buckets.
    const document = new Document()
    document.createBuffer()
    const root = document.createScene()
    root.addChild(document.createNode('cloth').setMesh(quad(document, 0, 'cloth')))
    root.addChild(document.createNode('print').setMesh(quad(document, 0.0001, 'print')))
    // A non-indexed triangle spanning the full diagonal at y = 0.0002 (0.1 mm above print).
    const pos = document
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([0, 0.0002, 0, 1, 0.0002, 0, 0.5, 0.0002, 1]))
    const norm = document
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]))
    const topPrim = document
      .createPrimitive()
      .setAttribute('POSITION', pos)
      .setAttribute('NORMAL', norm)
      .setMaterial(document.createMaterial('top-print'))
    root.addChild(
      document
        .createNode('top-print')
        .setMesh(document.createMesh('top-print').addPrimitive(topPrim)),
    )

    const readings = measureOverlays(document)
    const top = by(readings, 'top-print')
    const mid = by(readings, 'print')
    const bottom = by(readings, 'cloth')
    expect(top?.verdict.overlay).toBe(true)
    expect(top?.gapMm).toBeCloseTo(0.1, 2)
    expect(top?.frontness).toBe(1)
    expect(top?.alignment).toBeCloseTo(1, 5)
    expect(top?.supportPrimitive).toBe('print')
    expect(top?.supportMeshIndex).toBe(1)
    expect(top?.supportPrimitiveIndex).toBe(0)
    // Middle layer has cloth behind and top-print ahead: not front-most.
    expect(mid?.frontness).toBeLessThan(1)
    expect(bottom?.verdict.overlay).toBe(false)
    expect(bottom?.frontness).toBe(0)
  })

  it('applies non-identity node transforms (translation, rotation, scale) to vertices and normals', () => {
    const document = new Document()
    document.createBuffer()
    const root = document.createScene()
    // Parent rotates +90° around X (so local +Y becomes world +Z), translates by [2, 3, 4],
    // and scales uniformly by 2× — a 0.00005 local gap becomes 0.0001 m (0.1 mm) in world space.
    const parent = document
      .createNode('parent')
      .setTranslation([2, 3, 4])
      .setRotation([Math.SQRT1_2, 0, 0, Math.SQRT1_2])
      .setScale([2, 2, 2])
    parent.addChild(document.createNode('cloth').setMesh(quad(document, 0, 'cloth')))
    parent.addChild(document.createNode('print').setMesh(quad(document, 0.00005, 'print')))
    root.addChild(parent)

    const readings = measureOverlays(document)
    const print = by(readings, 'print')
    const cloth = by(readings, 'cloth')
    expect(print?.verdict.overlay).toBe(true)
    expect(print?.gapMm).toBeCloseTo(0.1, 2)
    expect(print?.frontness).toBe(1)
    expect(print?.alignment).toBeCloseTo(1, 5)
    expect(print?.supportPrimitive).toBe('cloth')
    expect(cloth?.verdict.overlay).toBe(false)
    expect(cloth?.frontness).toBe(0)
  })

  it('skips primitives without POSITION and preserves index slots for < 3 vertex primitives', () => {
    const document = new Document()
    document.createBuffer()
    const root = document.createScene()

    // 1. Primitive without POSITION: must skip without claiming a meta slot.
    const noPosPrim = document.createPrimitive().setMaterial(document.createMaterial('no-pos'))
    root.addChild(
      document.createNode('no-pos').setMesh(document.createMesh('no-pos').addPrimitive(noPosPrim)),
    )

    // 2. Primitive with POSITION but only 2 vertices (< 3): claims index 0, emits no reading.
    const twoVertsPos = document
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([0, 0, 0, 1, 0, 0]))
    const shortPrim = document
      .createPrimitive()
      .setAttribute('POSITION', twoVertsPos)
      .setMaterial(document.createMaterial('two-verts'))
    root.addChild(
      document
        .createNode('two-verts')
        .setMesh(document.createMesh('two-verts').addPrimitive(shortPrim)),
    )

    // 3. Valid stacked pair: must get index 1 (cloth) and index 2 (print).
    root.addChild(document.createNode('cloth').setMesh(quad(document, 0, 'cloth')))
    root.addChild(document.createNode('print').setMesh(quad(document, 0.0001, 'print')))

    const readings = measureOverlays(document)
    expect(readings.map((r) => [r.index, r.materialName])).toEqual([
      [1, 'cloth'],
      [2, 'print'],
    ])
    const print = by(readings, 'print')
    expect(print?.verdict.overlay).toBe(true)
    expect(print?.supportPrimitive).toBe('cloth')
    expect(print?.supportMeshIndex).toBe(2)
    expect(print?.supportPrimitiveIndex).toBe(0)
  })

  it('handles zero-length normals and degenerate zero-extent geometry without NaN', () => {
    const document = new Document()
    document.createBuffer()
    const root = document.createScene()

    // Degenerate zero-area triangle at the origin with explicit zero-length normals.
    const pos = document
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0]))
    const zeroNorm = document
      .createAccessor()
      .setType('VEC3')
      .setArray(new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 0]))
    const p1 = document
      .createPrimitive()
      .setAttribute('POSITION', pos)
      .setAttribute('NORMAL', zeroNorm)
      .setMaterial(document.createMaterial('zero-normal'))
    const p2 = document
      .createPrimitive()
      .setAttribute('POSITION', pos)
      .setMaterial(document.createMaterial('degenerate-no-normal'))
    root.addChild(
      document
        .createNode('degenerate')
        .setMesh(document.createMesh('degenerate').addPrimitive(p1).addPrimitive(p2)),
    )

    const readings = measureOverlays(document)
    expect(readings).toHaveLength(2)
    for (const r of readings) {
      expect(r.verdict.overlay).toBe(false)
      expect(r.layeredFraction).toBe(0)
      expect(r.frontness).toBe(0)
    }
  })

  it('detects overlays accurately on a 50,000-triangle, 10-primitive synthetic mesh', () => {
    const document = new Document()
    document.createBuffer()
    const root = document.createScene()

    const numPrimitives = 10
    const pairs = numPrimitives / 2
    // 50 quads × 50 quads × 2 tris = 5,000 tris per primitive × 10 primitives = 50,000 tris.
    const cols = 50
    const rows = 50
    const vertsPerRow = cols + 1
    const vertsCount = (rows + 1) * vertsPerRow

    for (let p = 0; p < numPrimitives; p++) {
      const isOverlay = p % 2 === 1
      const pairIdx = Math.floor(p / 2)
      const xStart = (pairIdx / pairs) * 0.9
      const xSpan = (0.9 / pairs) * 0.95
      const y = isOverlay ? 0.0001 : 0

      const positions = new Float32Array(vertsCount * 3)
      const normals = new Float32Array(vertsCount * 3)
      let vi = 0
      for (let r = 0; r <= rows; r++) {
        const z = r / rows
        for (let c = 0; c <= cols; c++) {
          positions[vi] = xStart + (c / cols) * xSpan
          positions[vi + 1] = y
          positions[vi + 2] = z
          normals[vi] = 0
          normals[vi + 1] = 1
          normals[vi + 2] = 0
          vi += 3
        }
      }

      const indices = new Uint32Array(rows * cols * 6)
      let ii = 0
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i0 = r * vertsPerRow + c
          const i1 = i0 + 1
          const i2 = i0 + vertsPerRow + 1
          const i3 = i0 + vertsPerRow
          indices[ii++] = i0
          indices[ii++] = i1
          indices[ii++] = i2
          indices[ii++] = i0
          indices[ii++] = i2
          indices[ii++] = i3
        }
      }

      const name = isOverlay ? `print_${pairIdx}` : `cloth_${pairIdx}`
      const prim = document
        .createPrimitive()
        .setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(positions))
        .setAttribute('NORMAL', document.createAccessor().setType('VEC3').setArray(normals))
        .setIndices(document.createAccessor().setType('SCALAR').setArray(indices))
        .setMaterial(document.createMaterial(name))
      root.addChild(document.createNode(name).setMesh(document.createMesh(name).addPrimitive(prim)))
    }

    const readings = measureOverlays(document)
    expect(readings).toHaveLength(10)
    expect(readings.map((r) => r.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])

    const overlays = readings.filter((r) => r.verdict.overlay)
    expect(overlays).toHaveLength(5)
    for (let pairIdx = 0; pairIdx < pairs; pairIdx++) {
      const print = by(readings, `print_${pairIdx}`)
      const cloth = by(readings, `cloth_${pairIdx}`)
      expect(print?.verdict.overlay).toBe(true)
      expect(print?.frontness).toBe(1)
      expect(print?.gapMm).toBeCloseTo(0.1, 2)
      expect(print?.alignment).toBeCloseTo(1, 5)
      expect(print?.supportPrimitive).toBe(`cloth_${pairIdx}`)
      expect(cloth?.verdict.overlay).toBe(false)
      expect(cloth?.frontness).toBe(0)
    }
  })
})
