import { describe, expect, it } from 'vitest'
import { DETECTOR_VERSION, annotateGlbOverlays, type OverlayOverride } from './overlay-annotate'
import type { PrimitiveReading } from './overlay-depth'

/**
 * A hand-built GLB. Deliberately minimal: this unit patches the JSON chunk and copies
 * the BIN chunk, and never looks at geometry — so a real garment would test nothing
 * extra here while hiding what did change. The garments are covered by the sweep the
 * measurements in overlay-depth.test.ts come from.
 */
const BIN = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])

function buildGlb(json: unknown, bin: Uint8Array = BIN): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json))
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4
  const binPad = (4 - (bin.length % 4)) % 4
  const total = 12 + 8 + jsonBytes.length + jsonPad + 8 + bin.length + binPad
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, total, true)
  view.setUint32(12, jsonBytes.length + jsonPad, true)
  view.setUint32(16, 0x4e4f534a, true)
  out.set(jsonBytes, 20)
  out.fill(0x20, 20 + jsonBytes.length, 20 + jsonBytes.length + jsonPad)
  const at = 20 + jsonBytes.length + jsonPad
  view.setUint32(at, bin.length + binPad, true)
  view.setUint32(at + 4, 0x004e4942, true)
  out.set(bin, at + 8)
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
  supportAhead: 0,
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

  it('⚠️ writes 0/-64 only on SOLID layers; a cut-out keeps its own -8 units', () => {
    // 2026-09-27: units -64 was measured on solid (OPAQUE) printed layers only, and 0/-64 on a cut-out
    // never was: 7 cut-out prints of a re-processed Bib would have moved.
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
    expect(materials[0]?.extras?.depthBias).toMatchObject({ factor: 0, units: -8 })
    // NEGATIVE CONTROL in the same file: the solid colourway material gets the other value.
    expect(materials[2]?.extras?.depthBias).toMatchObject({ factor: 0, units: -64 })
  })

  describe('the slope part of the nudge', () => {
    // A number printed over a brush print, both on cloth; the brush has a second colourway.
    const stack = (upper = 'number', brushMode = 'MASK') => ({
      asset: { version: '2.0' },
      materials: [
        { name: upper, alphaMode: 'MASK' },
        { name: 'brush', alphaMode: brushMode },
        { name: 'cloth' },
        { name: 'brush in colour 2', alphaMode: brushMode },
      ],
      meshes: [
        {
          primitives: [
            { material: 0 },
            {
              material: 1,
              extensions: {
                KHR_materials_variants: { mappings: [{ material: 3, variants: [1] }] },
              },
            },
            { material: 2 },
          ],
        },
      ],
    })
    const print = (primitiveIndex: number, materialName: string, alphaMode = 'MASK') =>
      reading({
        index: primitiveIndex,
        primitiveIndex,
        materialName,
        alphaMode,
        supports: [primitiveIndex + 1],
      })
    // Not flagged as an overlay: a picture under other prints reads "underneath", as cloth does.
    const under = (primitiveIndex: number, materialName: string, alphaMode = 'MASK') => ({
      ...print(primitiveIndex, materialName, alphaMode),
      verdict: { overlay: false, confidence: 0, reason: 'UNDERNEATH' },
    })
    const cloth = under(2, 'cloth', 'OPAQUE')
    const biases = (
      glb: ReturnType<typeof stack>,
      readings: PrimitiveReading[],
      overrides: OverlayOverride[] = [],
    ) =>
      parseJson(annotateGlbOverlays(buildGlb(glb), readings, { overrides }).bytes).materials.map(
        (m) => {
          const bias = m.extras?.depthBias as { factor: number; units: number } | undefined
          return bias && [bias.factor, bias.units]
        },
      )
    const flat = [0, -8]
    const none = undefined

    it('⚠️ is taken off every cut-out, in EVERY colourway, and never touches the cloth', () => {
      // 2026-12-25: the skull on the back of The Aggressor Jersey Men showed inside its neck. A cut-out
      // with no record gets the viewer's own -8/-8, slope part included, so silence is not safe.
      expect(biases(stack(), [print(0, 'number'), print(1, 'brush'), cloth])).toEqual([
        flat,
        flat,
        none,
        flat,
      ])
      expect(biases(stack(), [under(0, 'number'), under(1, 'brush'), cloth])).toEqual([
        flat,
        flat,
        none,
        flat,
      ])
    })

    it('⚠️ is taken off a flagged soft (BLEND) print; one nobody flagged still gets no nudge', () => {
      // The Geovent dress: its sheer pattern drew light lines along the skirt's folds.
      const soft = stack('number', 'BLEND')
      expect(biases(soft, [print(0, 'number'), print(1, 'brush', 'BLEND')])).toEqual([
        flat,
        flat,
        none,
        flat,
      ])
      expect(biases(soft, [print(0, 'number'), under(1, 'brush', 'BLEND')])[1]).toBeUndefined()
    })

    it('⚠️ STAYS where the cloth crosses in front, flagged or not', () => {
      // The Aggressor Uniform's "46" and the Kinetic Matrix Jacket's camouflage: the slope part is what
      // hides the cloth there. Without it 4,780 and 130,307 px of cloth came through over ten views.
      const crossed = { supportAhead: 0.002 }
      const upper = print(0, 'number')
      expect(biases(stack(), [upper, { ...print(1, 'brush'), ...crossed }])[1]).toEqual([-8, -8])
      // No record at all: the viewer's own -8/-8 is what this one needs.
      expect(biases(stack(), [upper, { ...under(1, 'brush'), ...crossed }])[1]).toBeUndefined()
      const soft = stack('number', 'BLEND')
      expect(biases(soft, [{ ...print(1, 'brush', 'BLEND'), ...crossed }])[1]).toEqual([-8, -8])
    })

    describe('on a print that lies on one that keeps it', () => {
      // Without this the lower print is pulled over the upper: over 40 views stacked prints swapped on
      // 84,639 px of the Kinetic Matrix Jacket's old file, against 15,952 with it (2026-12-25).
      const crossed = { ...print(1, 'brush'), supportAhead: 0.002 }
      const kept = [-8, -8]

      it('⚠️ STAYS, flagged or not', () => {
        expect(biases(stack(), [print(0, 'number'), crossed])[0]).toEqual(kept)
        // Not flagged: no record, so the viewer's own -8/-8.
        expect(biases(stack(), [under(0, 'number'), crossed])[0]).toBeUndefined()
      })

      it('⚠️ STAYS when only a part of it lies there: most of it is on the cloth', () => {
        const partly = { ...print(0, 'number'), supports: [2, 1] }
        expect(biases(stack(), [partly, crossed, cloth])[0]).toEqual(kept)
      })

      it('⚠️ STAYS through a whole stack, a solid layer in the middle included', () => {
        const three = (middle: string) => {
          const glb = stack()
          glb.materials.push({ name: 'badge', alphaMode: 'MASK' })
          glb.materials[0] = { name: 'number', alphaMode: middle }
          glb.meshes[0]?.primitives.push({ material: 4 })
          return glb
        }
        // The badge comes FIRST, so one pass over the prints would miss it.
        const badge = { ...print(3, 'badge'), supports: [0] }
        for (const middle of ['MASK', 'OPAQUE']) {
          const number = print(0, 'number', middle)
          expect(biases(three(middle), [badge, number, crossed])[4]).toEqual(kept)
          // NEGATIVE CONTROL: the same stack on a brush its cloth never crosses.
          expect(biases(three(middle), [badge, number, print(1, 'brush')])[4]).toEqual(flat)
        }
      })

      it('goes when what lies between is cloth: a panel over a print is not part of its stack', () => {
        const panel = { ...cloth, supports: [1] }
        const onPanel = { ...print(0, 'number'), supports: [2] }
        expect(biases(stack(), [onPanel, crossed, panel])[0]).toEqual(flat)
      })
    })

    describe('when two prints share one material', () => {
      const sharing = (second: PrimitiveReading) => {
        const shared = stack()
        const brush = shared.meshes[0]?.primitives[1]
        if (!brush) throw new Error('fixture drifted')
        shared.meshes[0]?.primitives.push(structuredClone(brush))
        const { bytes, result } = annotateGlbOverlays(buildGlb(shared), [print(1, 'brush'), second])
        const { materials, meshes } = parseJson(bytes)
        // The default colour, then colourway 2.
        const biasesOf = (index: number) => {
          const primitive = meshes[0]?.primitives[index]
          const variants = primitive?.extensions?.KHR_materials_variants as {
            mappings: Array<{ material: number }>
          }
          return [primitive?.material, variants.mappings[0]?.material].map(
            (material) => materials[material ?? -1]?.extras?.depthBias,
          )
        }
        return { clones: result.clones, first: biasesOf(1), second: biasesOf(3) }
      }

      it('⚠️ both lose it when both are safe, flagged or not, and nothing is split', () => {
        // Kinetic Matrix Jacket, 2026-12-24: 2 of 18 camouflage pieces kept it and drew over a zip.
        for (const second of [print(3, 'brush'), under(3, 'brush')])
          expect(sharing(second)).toMatchObject({
            clones: 0,
            first: [{ factor: 0 }, { factor: 0 }],
            second: [{ factor: 0 }, { factor: 0 }],
          })
      })

      it('⚠️ the one its cloth crosses keeps it, in both colourways: the material is split', () => {
        const flagged = sharing({ ...print(3, 'brush'), supportAhead: 0.01 })
        expect(flagged.first).toMatchObject([{ factor: 0 }, { factor: 0 }])
        expect(flagged.second).toMatchObject([{ factor: -8 }, { factor: -8 }])
        const unflagged = sharing({ ...under(3, 'brush'), supportAhead: 0.01 })
        expect(unflagged.first).toMatchObject([{ factor: 0 }, { factor: 0 }])
        expect(unflagged.second).toEqual([undefined, undefined])
      })
    })

    it('writes nothing on thread or hardware, even when it is a cut-out', () => {
      // Straight on the cloth: on a print that keeps the slope part it would be left alone anyway.
      for (const name of ['Topstitch 1_3590', 'Zipper 1_Teeth_92548']) {
        const onCloth = { ...print(0, name), supports: [2] }
        expect(biases(stack(name), [onCloth])).toEqual([none, none, none, none])
      }
    })

    it('writes the solid value on a colourway that is solid, and only when it was flagged', () => {
      const mixed = stack()
      mixed.materials[3] = { name: 'brush in colour 2', alphaMode: 'OPAQUE' }
      expect(biases(mixed, [print(1, 'brush')])).toEqual([none, flat, none, [0, -64]])
      expect(biases(mixed, [under(1, 'brush')])).toEqual([none, flat, none, none])
    })

    it('counts only the prints it writes a record on, not the cloth that carries them', () => {
      const all = [print(0, 'number'), under(1, 'brush'), cloth]
      expect(annotateGlbOverlays(buildGlb(stack()), all).result.overlayPrimitives).toBe(2)
    })

    it('obeys a skip override, a manual override and the alpha-mode filter', () => {
      const both = [print(0, 'number'), under(1, 'brush')]
      const override = { garment: '', material: 'brush', note: 'looked at' }
      expect(biases(stack(), both, [{ ...override, force: 'skip' }])[1]).toBeUndefined()
      expect(biases(stack(), both, [{ ...override, force: 'bias', factor: -16 }])[1]).toEqual([
        -16, -8,
      ])
      const solidOnly = annotateGlbOverlays(buildGlb(stack()), both, { alphaModes: ['OPAQUE'] })
      expect(solidOnly.result.flagged).toEqual([])
    })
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

  it('does not hold a cut-out for review once it has a record: only a print left alone is listed', () => {
    const cutout = structuredClone(SCENE) as { materials: Array<{ alphaMode?: string }> }
    if (cutout.materials[0]) cutout.materials[0].alphaMode = 'MASK'
    const marginal = reading({
      alphaMode: 'MASK',
      verdict: { overlay: true, confidence: 0.4, reason: 'marginal' },
    })
    const safe = annotateGlbOverlays(buildGlb(cutout), [marginal]).result
    expect([safe.review.length, safe.flagged.length]).toEqual([0, 1])
    const crossed = annotateGlbOverlays(buildGlb(cutout), [{ ...marginal, supportAhead: 0.01 }])
    expect([crossed.result.review.length, crossed.result.flagged.length]).toEqual([1, 0])
    // Metro-Shield Suit: a held print shares its material with a safe one, so the material is split
    // and renamed before the list is made. Looking the print up by name then threw.
    const shared = { ...cutout, meshes: [{ primitives: [{ material: 0 }, { material: 0 }] }] }
    const split = annotateGlbOverlays(buildGlb(shared), [
      marginal,
      { ...marginal, primitiveIndex: 1, supportAhead: 0.01 },
    ])
    expect([split.result.review.length, split.result.clones]).toEqual([1, 1])
    const other = annotateGlbOverlays(buildGlb(shared), [
      { ...marginal, supportAhead: 0.01 },
      { ...marginal, primitiveIndex: 1, verdict: { ...marginal.verdict, confidence: 0.9 } },
    ])
    expect([other.result.review.length, other.result.clones]).toEqual([1, 1])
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
})
