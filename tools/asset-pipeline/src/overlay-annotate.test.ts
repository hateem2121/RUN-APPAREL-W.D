import { describe, expect, it, vi } from 'vitest'
import { DETECTOR_VERSION, annotateGlbOverlays, type OverlayOverride } from './overlay-annotate'
import type { PrimitiveReading } from './overlay-depth'

/**
 * A hand-built GLB. Deliberately minimal: this unit patches the JSON chunk and copies
 * the BIN chunk, and never looks at geometry — so a real garment would test nothing
 * extra here while hiding what did change. The garments are covered by the sweep the
 * measurements in overlay-depth.test.ts come from.
 */
const BIN = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])

function buildGlb(json: unknown, bin: Uint8Array | null = BIN): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json))
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4
  const binPad = bin ? (4 - (bin.length % 4)) % 4 : 0
  const total = 12 + 8 + jsonBytes.length + jsonPad + (bin ? 8 + bin.length + binPad : 0)
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, total, true)
  view.setUint32(12, jsonBytes.length + jsonPad, true)
  view.setUint32(16, 0x4e4f534a, true)
  out.set(jsonBytes, 20)
  out.fill(0x20, 20 + jsonBytes.length, 20 + jsonBytes.length + jsonPad)
  if (bin) {
    const at = 20 + jsonBytes.length + jsonPad
    view.setUint32(at, bin.length + binPad, true)
    view.setUint32(at + 4, 0x004e4942, true)
    out.set(bin, at + 8)
  }
  return out
}

function parseJson(bytes: Uint8Array): {
  materials: Array<{ name?: string; extras?: Record<string, unknown> }>
  meshes: Array<{ primitives: Array<{ material?: number; extensions?: Record<string, unknown> }> }>
} {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const length = view.getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)))
}

/** Two colourways of one printed panel, plus the fabric behind it. */
const SCENE = {
  asset: { version: '2.0' },
  materials: [
    { name: 'Material_Graphic_330411' },
    { name: 'Default Fabric_2915' },
    { name: 'Material_Graphic_331044' },
  ],
  meshes: [
    {
      primitives: [
        {
          material: 0,
          extensions: { KHR_materials_variants: { mappings: [{ material: 2, variants: [1] }] } },
        },
      ],
    },
    { primitives: [{ material: 1 }] },
  ],
}

const reading = (over: Partial<PrimitiveReading> = {}): PrimitiveReading => ({
  index: 0,
  meshIndex: 0,
  primitiveIndex: 0,
  materialName: 'Material_Graphic_330411',
  alphaMode: 'OPAQUE',
  layeredFraction: 0.501,
  frontness: 0.989,
  gapMm: 0.1014,
  alignment: 1,
  supportPrimitive: 'Default Fabric_2915',
  verdict: { overlay: true, confidence: 0.987, reason: 'sits 0.101 mm in front' },
  ...over,
})

describe('annotateGlbOverlays', () => {
  it('⚠️ flags EVERY COLOURWAY of an overlay, not just the base material', () => {
    // Flagging only the base fixes one colourway of five. That is exactly the shape of
    // the 2026-08-27 decal fix, which reached 6 of 26 decals on the live garment.
    const { bytes, result } = annotateGlbOverlays(buildGlb(SCENE), [reading()])
    const { materials } = parseJson(bytes)
    expect(result.flagged.map((f) => f.name)).toEqual([
      'Material_Graphic_330411',
      'Material_Graphic_331044',
    ])
    for (const index of [0, 2]) {
      expect(materials[index]?.extras?.depthBias).toMatchObject({
        enabled: true,
        factor: 0,
        units: -64,
        detector: DETECTOR_VERSION,
        supportPrimitive: 'Default Fabric_2915',
      })
    }
    // The fabric behind it is untouched. This is the constraint, at file level.
    expect(materials[1]?.extras).toBeUndefined()
  })

  it('⚠️ leaves the BIN chunk byte-identical — geometry and textures are not re-encoded', () => {
    // The root CLAUDE.md's first pipeline trap is "never run the pipeline on its own
    // output": re-serialising would re-encode meshopt and re-quantize every vertex.
    // Nothing here needs the binary, so nothing here touches it.
    const { bytes, result } = annotateGlbOverlays(buildGlb(SCENE), [reading()])
    expect(result.binIdentical).toBe(true)
    expect(bytes.subarray(bytes.length - BIN.length - 2, bytes.length - 2)).toEqual(BIN)
  })

  it('⚠️ CLONES a material shared between an overlay and a body primitive', () => {
    // Otherwise biasing the print drags the panel it is printed on forward with it.
    const shared = structuredClone(SCENE)
    const body = shared.meshes[1]?.primitives[0]
    if (!body) throw new Error('fixture drifted')
    body.material = 0 // the body panel now shares the graphic's material
    const { bytes, result } = annotateGlbOverlays(buildGlb(shared), [reading()])
    const { materials, meshes } = parseJson(bytes)
    expect(result.clones).toBe(1)
    expect(meshes[0]?.primitives[0]?.material).not.toBe(0)
    expect(meshes[1]?.primitives[0]?.material).toBe(0)
    expect(materials[0]?.extras).toBeUndefined()
    const cloned = meshes[0]?.primitives[0]?.material as number
    expect(materials[cloned]?.name).toBe('Material_Graphic_330411__overlay')
    expect(materials[cloned]?.extras?.depthBias).toBeTruthy()
  })

  it('annotates EVERY alpha mode by default — OPAQUE-only was the silent default (CI-04)', () => {
    // CLO's printed layers arrive as MASK (after solidify) or BLEND (soft); the old
    // ['OPAQUE'] default dropped all of them and reported "flagged 0" beside readings
    // that said overlay.
    const masked = annotateGlbOverlays(buildGlb(SCENE), [reading({ alphaMode: 'MASK' })])
    expect(masked.result.flagged.length).toBeGreaterThan(0)
    expect(masked.result.skippedByAlphaMode).toBe(0)
    expect(masked.result.overlayReadings).toBe(1)
    expect(masked.result.measured).toBe(1)

    // The narrow filter is still available, and now SAYS what it dropped.
    const opaqueOnly = annotateGlbOverlays(buildGlb(SCENE), [reading({ alphaMode: 'MASK' })], {
      alphaModes: ['OPAQUE'],
    })
    expect(opaqueOnly.result.flagged).toEqual([])
    expect(opaqueOnly.result.skippedByAlphaMode).toBe(1)
  })

  it('⚠️ writes the new fixed nudge only on SOLID layers; a flagged cut-out keeps -8/-8', () => {
    // 2026-09-27: factor 0 / units -64 was measured on solid (OPAQUE) printed layers only.
    // A cut-out is already nudged -8/-8 by the viewer's own rule, and 0/-64 on one was
    // never measured — found by reading the drawn offsets on a re-processed Bib, where 7
    // cut-out prints would otherwise have changed.
    const scene = {
      ...SCENE,
      materials: [
        { name: 'Material_Graphic_330411', alphaMode: 'MASK', alphaCutoff: 0.5 },
        { name: 'Default Fabric_2915' },
        { name: 'Material_Graphic_331044' },
      ],
    }
    const { bytes } = annotateGlbOverlays(buildGlb(scene), [reading()])
    const { materials } = parseJson(bytes)
    expect(materials[0]?.extras?.depthBias).toMatchObject({ factor: -8, units: -8 })
    // NEGATIVE CONTROL in the same file: the solid colourway material gets the new value.
    expect(materials[2]?.extras?.depthBias).toMatchObject({ factor: 0, units: -64 })
  })

  it('ignores THREAD and HARDWARE by name, and counts them (found the day the alpha filter opened)', () => {
    // AERO's flat BLEND topstitch ribbons measure as 56 stacked layers at 0.26 mm.
    // Thread is never a print; a nudge on it was never measured.
    const thread = {
      ...SCENE,
      materials: [
        { name: 'Default Topstitch_3569' },
        { name: 'Default Fabric_2915' },
        { name: 'Zipper 1_Teeth_92548' },
      ],
    }
    const { result } = annotateGlbOverlays(buildGlb(thread), [
      reading({ materialName: 'Default Topstitch_3569', alphaMode: 'BLEND' }),
    ])
    expect(result.flagged).toEqual([])
    expect(result.review).toEqual([])
    expect(result.threadIgnored).toBe(1)
    expect(result.overlayReadings).toBe(1)
  })

  it('reports a low-confidence overlay for REVIEW instead of biasing it', () => {
    const marginal = reading({ verdict: { overlay: true, confidence: 0.4, reason: 'marginal' } })
    const { result } = annotateGlbOverlays(buildGlb(SCENE), [marginal])
    expect(result.flagged).toEqual([])
    expect(result.review).toEqual([
      {
        material: 'Material_Graphic_330411',
        confidence: 0.4,
        reason: 'marginal',
        alphaMode: 'OPAQUE',
      },
    ])
  })

  it('writes nothing at all when no primitive is an overlay', () => {
    const body = reading({ verdict: { overlay: false, confidence: 0, reason: 'UNDERNEATH' } })
    const { result } = annotateGlbOverlays(buildGlb(SCENE), [body])
    expect(result.flagged).toEqual([])
    expect(result.overlayPrimitives).toBe(0)
  })

  it('⚠️ THROWS if the detector and the file disagree about primitive order', () => {
    // gltf-transform preserving mesh order is an assumption, and this repo has paid for
    // assumptions of exactly that shape. Checked on every primitive so a reader change
    // fails loudly instead of annotating the wrong surface.
    const drifted = reading({ materialName: 'Something Else' })
    expect(() => annotateGlbOverlays(buildGlb(SCENE), [drifted])).toThrow(/primitive order drifted/)
  })

  describe('manual overrides', () => {
    const override = (over: Partial<OverlayOverride>): OverlayOverride => ({
      garment: 'Minecut Motion',
      material: 'Default Fabric_2915',
      force: 'bias',
      note: 'owner looked at it',
      ...over,
    })

    it('can force a material the detector rejected', () => {
      const body = reading({
        materialName: 'Default Fabric_2915',
        meshIndex: 1,
        verdict: { overlay: false, confidence: 0, reason: 'UNDERNEATH' },
      })
      const { bytes } = annotateGlbOverlays(buildGlb(SCENE), [body], {
        garment: 'Minecut Motion',
        overrides: [override({})],
      })
      expect(parseJson(bytes).materials[1]?.extras?.depthBias).toMatchObject({
        reason: 'override: owner looked at it',
        confidence: 1,
      })
    })

    it('can skip a material the detector accepted', () => {
      const { result } = annotateGlbOverlays(buildGlb(SCENE), [reading()], {
        garment: 'Minecut Motion',
        overrides: [override({ material: 'Material_Graphic_330411', force: 'skip' })],
      })
      expect(result.flagged).toEqual([])
    })

    it('⚠️ REPORTS an override that matched nothing rather than passing silently', () => {
      // A stale entry after a CLO re-export reads as "still applied" while doing
      // nothing — the failure REFERENCE_PATHS and isArtworkMaterialByName both had.
      const stale = override({ material: 'a name nothing has' })
      const { result } = annotateGlbOverlays(buildGlb(SCENE), [reading()], {
        garment: 'Minecut Motion',
        overrides: [stale],
      })
      expect(result.staleOverrides).toEqual([stale])
    })

    it('⚠️ REFUSES an override outside the band the viewer will obey', () => {
      // An override the viewer silently ignores is worse than no override: the file
      // says the garment is repaired and it is not.
      for (const factor of [1, 8, -65, -512]) {
        expect(() =>
          annotateGlbOverlays(buildGlb(SCENE), [reading()], {
            garment: 'Minecut Motion',
            overrides: [override({ material: 'Material_Graphic_330411', factor })],
          }),
        ).toThrow(/override factor .* outside the/)
      }
      for (const units of [0, -1, -4, 8, -512]) {
        expect(() =>
          annotateGlbOverlays(buildGlb(SCENE), [reading()], {
            garment: 'Minecut Motion',
            overrides: [override({ material: 'Material_Graphic_330411', units })],
          }),
        ).toThrow(/override units .* outside the/)
      }
    })

    it('accepts an override inside the band and writes that value', () => {
      const { bytes } = annotateGlbOverlays(buildGlb(SCENE), [reading()], {
        garment: 'Minecut Motion',
        overrides: [override({ material: 'Material_Graphic_330411', factor: -8, units: -32 })],
      })
      expect(parseJson(bytes).materials[0]?.extras?.depthBias).toMatchObject({
        factor: -8,
        units: -32,
      })
    })

    it('⚠️ an override naming only a factor keeps the default units (they were once copied)', () => {
      // Until 2026-09-27 `units` was set equal to the override's factor. With a factor
      // of 0 that would write units 0 — no nudge at all, refused by the viewer.
      const { bytes } = annotateGlbOverlays(buildGlb(SCENE), [reading()], {
        garment: 'Minecut Motion',
        overrides: [override({ material: 'Material_Graphic_330411', factor: 0 })],
      })
      expect(parseJson(bytes).materials[0]?.extras?.depthBias).toMatchObject({
        factor: 0,
        units: -64,
      })
    })
  })

  describe('no-op, dryRun, and zero-copy BIN verification', () => {
    it('returns the exact input Uint8Array reference on no-op calls without rebuilding', () => {
      const input = buildGlb(SCENE)
      const body = reading({ verdict: { overlay: false, confidence: 0, reason: 'UNDERNEATH' } })
      const { bytes, result } = annotateGlbOverlays(input, [body])
      expect(bytes).toBe(input)
      expect(result.binIdentical).toBe(true)
      expect(result.bytesIn).toBe(input.length)
      expect(result.bytesOut).toBe(input.length)
      expect(result.flagged).toEqual([])
      expect(result.clones).toBe(0)
    })

    it('returns the exact input Uint8Array reference when chosen primitives resolve to no materials', () => {
      const noMatScene = {
        asset: { version: '2.0' },
        materials: [],
        meshes: [{ primitives: [{}] }],
      }
      const input = buildGlb(noMatScene)
      const { bytes, result } = annotateGlbOverlays(input, [reading({ materialName: '' })])
      expect(bytes).toBe(input)
      expect(result.flagged).toEqual([])
      expect(result.clones).toBe(0)
      expect(result.overlayPrimitives).toBe(1)
      expect(result.binIdentical).toBe(true)
      expect(result.bytesOut).toBe(input.length)
    })

    it('returns the exact input Uint8Array reference on dryRun: true while reporting exact bytesOut', () => {
      const input = buildGlb(SCENE)
      const dry = annotateGlbOverlays(input, [reading()], { dryRun: true })
      const real = annotateGlbOverlays(input, [reading()])
      expect(dry.bytes).toBe(input)
      expect(real.bytes).not.toBe(input)
      expect(dry.result).toEqual(real.result)
    })

    it('still throws on drifted primitive order and invalid overrides when dryRun: true', () => {
      const drifted = reading({ materialName: 'Something Else' })
      expect(() => annotateGlbOverlays(buildGlb(SCENE), [drifted], { dryRun: true })).toThrow(
        /primitive order drifted/,
      )
      expect(() =>
        annotateGlbOverlays(buildGlb(SCENE), [reading()], {
          dryRun: true,
          garment: 'Minecut Motion',
          overrides: [
            {
              garment: 'Minecut Motion',
              material: 'Material_Graphic_330411',
              force: 'bias',
              factor: 1,
              note: 'out of band',
            },
          ],
        }),
      ).toThrow(/override factor .* outside the/)
    })

    it('still throws on invalid GLB inputs on the chosen.length === 0 fast path', () => {
      const body = reading({ verdict: { overlay: false, confidence: 0, reason: 'UNDERNEATH' } })
      expect(() => annotateGlbOverlays(new Uint8Array([0, 1, 2, 3]), [body])).toThrow(
        /not a GLB: bad magic/,
      )
      // Valid GLB magic header (12 bytes) with no chunks at all -> missing JSON chunk.
      const noJson = new Uint8Array(12)
      const view = new DataView(noJson.buffer)
      view.setUint32(0, 0x46546c67, true)
      view.setUint32(4, 2, true)
      view.setUint32(8, 12, true)
      expect(() => annotateGlbOverlays(noJson, [body])).toThrow(/GLB has no JSON chunk/)
    })

    it('returns binIdentical: true for GLBs without a BIN chunk on all paths', () => {
      const input = buildGlb(SCENE, null)
      const body = reading({ verdict: { overlay: false, confidence: 0, reason: 'UNDERNEATH' } })

      const noop = annotateGlbOverlays(input, [body])
      expect(noop.bytes).toBe(input)
      expect(noop.result.binIdentical).toBe(true)
      expect(noop.result.bytesOut).toBe(input.length)

      const dry = annotateGlbOverlays(input, [reading()], { dryRun: true })
      const real = annotateGlbOverlays(input, [reading()])
      expect(dry.bytes).toBe(input)
      expect(dry.result.binIdentical).toBe(true)
      expect(real.result.binIdentical).toBe(true)
      expect(dry.result).toEqual(real.result)
    })

    it('keeps the same binIdentical padding check when an input BIN chunk is not 4-byte aligned', () => {
      const jsonBytes = new TextEncoder().encode(JSON.stringify(SCENE))
      const jsonPad = (4 - (jsonBytes.length % 4)) % 4
      const unalignedBin = new Uint8Array([1, 2, 3, 4, 5]) // 5 bytes, not 4-byte aligned
      const total = 12 + 8 + jsonBytes.length + jsonPad + 8 + unalignedBin.length
      const glb = new Uint8Array(total)
      const view = new DataView(glb.buffer)
      view.setUint32(0, 0x46546c67, true)
      view.setUint32(4, 2, true)
      view.setUint32(8, total, true)
      view.setUint32(12, jsonBytes.length + jsonPad, true)
      view.setUint32(16, 0x4e4f534a, true)
      glb.set(jsonBytes, 20)
      glb.fill(0x20, 20 + jsonBytes.length, 20 + jsonBytes.length + jsonPad)
      const at = 20 + jsonBytes.length + jsonPad
      view.setUint32(at, unalignedBin.length, true)
      view.setUint32(at + 4, 0x004e4942, true)
      glb.set(unalignedBin, at + 8)

      const { result } = annotateGlbOverlays(glb, [reading()])
      expect(result.binIdentical).toBe(false)
    })

    it('never reparses JSON or copies BIN buffers during equality checks', () => {
      const largeBin = new Uint8Array(1024 * 1024)
      largeBin[0] = 42
      largeBin[largeBin.length - 1] = 99
      const input = buildGlb(SCENE, largeBin)
      const body = reading({ verdict: { overlay: false, confidence: 0, reason: 'UNDERNEATH' } })

      const jsonParseSpy = vi.spyOn(JSON, 'parse')
      const bufferFromSpy = vi.spyOn(Buffer, 'from')
      try {
        // 1. No-op path: zero JSON.parse calls, zero Buffer.from calls.
        annotateGlbOverlays(input, [body])
        expect(jsonParseSpy).toHaveBeenCalledTimes(0)
        expect(bufferFromSpy).toHaveBeenCalledTimes(0)

        // 2. dryRun path: exactly one JSON.parse call, zero Buffer.from calls.
        jsonParseSpy.mockClear()
        bufferFromSpy.mockClear()
        annotateGlbOverlays(input, [reading()], { dryRun: true })
        expect(jsonParseSpy).toHaveBeenCalledTimes(1)
        expect(bufferFromSpy).toHaveBeenCalledTimes(0)

        // 3. Annotated write path: exactly one JSON.parse call (no reparse of output),
        //    and Buffer.from is only called as a zero-copy ArrayBuffer view (3 args).
        jsonParseSpy.mockClear()
        bufferFromSpy.mockClear()
        const { result } = annotateGlbOverlays(input, [reading()])
        expect(result.binIdentical).toBe(true)
        expect(jsonParseSpy).toHaveBeenCalledTimes(1)
        expect(bufferFromSpy).toHaveBeenCalledTimes(2)
        for (const call of bufferFromSpy.mock.calls) {
          expect(call).toHaveLength(3)
          expect(call[0]).toBeInstanceOf(ArrayBuffer)
        }
      } finally {
        jsonParseSpy.mockRestore()
        bufferFromSpy.mockRestore()
      }
    })
  })
})
