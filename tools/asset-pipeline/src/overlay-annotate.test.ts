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

  describe('a cut-out print with another print ON it', () => {
    // 2026-12-23, Athletic V-Neck Jersey: a brush print with the "17" printed over it, both cut-outs,
    // both -8/-8. The slope term is per triangle, so the brush print beat the number in specks:
    // 3,357 px of white print over five views, 63 once the lower print had factor 0.
    const stack = (upper = 'number', lowerMode = 'MASK') => ({
      asset: { version: '2.0' },
      materials: [
        { name: upper, alphaMode: 'MASK' },
        { name: 'brush', alphaMode: lowerMode },
        { name: 'cloth' },
        { name: 'brush in colour 2', alphaMode: lowerMode },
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
        primitiveIndex,
        materialName,
        alphaMode,
        supportMeshIndex: 0,
        supportPrimitiveIndex: primitiveIndex + 1,
      })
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
    const cutout = [-8, -8]

    it('⚠️ loses the slope term in EVERY colourway, so the upper one wins', () => {
      expect(biases(stack(), [print(0, 'number'), print(1, 'brush')])).toEqual([
        cutout,
        [0, -8],
        undefined,
        [0, -8],
      ])
    })

    it('keeps the measured cut-out nudge when nothing, or only thread, lies on it', () => {
      const alone = [undefined, cutout, undefined, cutout]
      expect(biases(stack(), [print(1, 'brush')])).toEqual(alone)
      const thread = 'Topstitch 1_3590'
      expect(biases(stack(thread), [print(0, thread), print(1, 'brush')])).toEqual(alone)
    })

    it('⚠️ KEEPS it when the cloth crosses in front, flagged or not', () => {
      // The Aggressor Uniform's "46" and the Kinetic Matrix Jacket's camouflage: the slope term is what
      // hides the cloth there. Without it 4,780 and 130,307 px of cloth came through over ten views.
      const crossed = { ...print(1, 'brush'), supportAhead: 0.002 }
      expect(biases(stack(), [print(0, 'number'), crossed])[1]).toEqual(cutout)
      const unflagged = { overlay: false, confidence: 0, reason: 'UNDERNEATH' }
      const both = [print(0, 'number'), { ...crossed, verdict: unflagged }]
      expect(biases(stack(), both)[1]).toBeUndefined()
    })

    it('⚠️ does not take it off a print that shares the material and that the cloth crosses', () => {
      const shared = stack()
      const brush = shared.meshes[0]?.primitives[1]
      if (!brush) throw new Error('fixture drifted')
      shared.meshes[0]?.primitives.push(structuredClone(brush))
      const { bytes } = annotateGlbOverlays(buildGlb(shared), [
        print(0, 'number'),
        print(1, 'brush'),
        { ...print(3, 'brush'), supportAhead: 0.01 },
      ])
      const { materials, meshes } = parseJson(bytes)
      // The default colour, then colourway 2: both are shared, so both must be split.
      const biasesOf = (index: number) => {
        const primitive = meshes[0]?.primitives[index]
        const variants = primitive?.extensions?.KHR_materials_variants as {
          mappings: Array<{ material: number }>
        }
        return [primitive?.material, variants.mappings[0]?.material].map(
          (material) => materials[material ?? -1]?.extras?.depthBias,
        )
      }
      expect(biasesOf(1)).toMatchObject([{ factor: 0 }, { factor: 0 }])
      expect(biasesOf(3)).toMatchObject([{ factor: -8 }, { factor: -8 }])
    })

    it('takes a print that shares the material along when that is safe, and splits nothing', () => {
      // Athletic V-Neck Jersey: the sleeves share the body's brush print and went live this way.
      // Splitting them off would give 749 px of pattern back at the armpits for nothing cleaned.
      const shared = stack()
      shared.meshes[0]?.primitives.push({ material: 1 })
      const all = [print(0, 'number'), print(1, 'brush'), print(3, 'brush')]
      const { bytes, result } = annotateGlbOverlays(buildGlb(shared), all)
      expect(result.clones).toBe(0)
      expect(parseJson(bytes).meshes[0]?.primitives[3]?.material).toBe(1)
      expect(biases(shared, all)[1]).toEqual([0, -8])
    })

    it('counts only the prints it writes a record on, not the cloth that carries them', () => {
      const cloth = {
        ...print(2, 'cloth', 'OPAQUE'),
        verdict: { overlay: false, confidence: 0, reason: 'UNDERNEATH' },
      }
      const all = [print(0, 'number'), print(1, 'brush'), cloth]
      expect(annotateGlbOverlays(buildGlb(stack()), all).result.overlayPrimitives).toBe(2)
    })

    it('leaves a soft (BLEND) print alone: it was measured on cut-outs only', () => {
      const soft = [print(0, 'number'), print(1, 'brush', 'BLEND')]
      expect(biases(stack('number', 'BLEND'), soft)[1]).toEqual(cutout)
    })

    describe('and is not flagged itself', () => {
      // 2026-12-23, Core Slogan Oversize: the picture under the blue letters reads "underneath", so it
      // got no record, and the viewer gives every cut-out without one -8/-8, slope term included.
      const under = (primitiveIndex: number, materialName: string, alphaMode = 'MASK') => ({
        ...print(primitiveIndex, materialName, alphaMode),
        verdict: { overlay: false, confidence: 0, reason: 'UNDERNEATH' },
      })
      const cloth = under(2, 'cloth', 'OPAQUE')

      it('⚠️ still loses the slope term, in EVERY colourway, and its cloth stays untouched', () => {
        const readings = [print(0, 'number'), under(1, 'brush'), cloth]
        expect(biases(stack(), readings)).toEqual([cutout, [0, -8], undefined, [0, -8]])
      })

      it('gets nothing when only thread lies on it, when it IS thread, or when it is soft', () => {
        const thread = 'Topstitch 1_3590'
        const onThread = [print(0, thread), under(1, 'brush'), cloth]
        expect(biases(stack(thread), onThread)).toEqual([
          undefined,
          undefined,
          undefined,
          undefined,
        ])

        const isThread = stack()
        isThread.materials[1] = { name: thread, alphaMode: 'MASK' }
        expect(biases(isThread, [print(0, 'number'), under(1, thread)])[1]).toBeUndefined()

        const soft = [print(0, 'number'), under(1, 'brush', 'BLEND')]
        expect(biases(stack('number', 'BLEND'), soft)[1]).toBeUndefined()
      })

      it('gets nothing when what lies on it is not a print but a surface underneath another', () => {
        const readings = [under(0, 'number'), under(1, 'brush'), cloth]
        expect(biases(stack(), readings)).toEqual([undefined, undefined, undefined, undefined])
      })

      it('writes only the colourways that ARE cut-outs', () => {
        const mixed = stack()
        mixed.materials[3] = { name: 'brush in colour 2', alphaMode: 'OPAQUE' }
        expect(biases(mixed, [print(0, 'number'), under(1, 'brush')])).toEqual([
          cutout,
          [0, -8],
          undefined,
          undefined,
        ])
      })

      // Two brush pieces, one material, neither flagged; only the first carries the number.
      const sharing = (supportAhead: number) => {
        const shared = stack()
        shared.meshes[0]?.primitives.push({ material: 1 })
        const { bytes, result } = annotateGlbOverlays(buildGlb(shared), [
          print(0, 'number'),
          under(1, 'brush'),
          { ...under(3, 'brush'), supportAhead },
        ])
        const { materials, meshes } = parseJson(bytes)
        const [, carrier, , other] = meshes[0]?.primitives ?? []
        const bias = (index?: number) => materials[index ?? -1]?.extras?.depthBias
        return { result, carrier: bias(carrier?.material), other: bias(other?.material) }
      }

      it('⚠️ takes an unflagged print that shares its material along when that is safe', () => {
        // 2026-12-24, Kinetic Matrix Jacket: 16 of 18 camouflage pieces lost the slope term, and the two
        // that read "underneath" kept it. They drew over a pocket zip and cut a line through the shine.
        const { result, carrier, other } = sharing(0)
        expect(result.clones).toBe(0)
        expect(carrier).toMatchObject({ factor: 0, units: -8 })
        expect(other).toMatchObject({ factor: 0, units: -8 })
      })

      it('⚠️ is cloned when the cloth crosses in front of the print that shares its material', () => {
        const { result, carrier, other } = sharing(0.002)
        expect(result.clones).toBe(1)
        expect(carrier).toMatchObject({ factor: 0, units: -8 })
        expect(other).toBeUndefined()
      })

      it('obeys a skip override and the alpha-mode filter', () => {
        const both = [print(0, 'number'), under(1, 'brush')]
        const skip: OverlayOverride = {
          garment: '',
          material: 'brush',
          force: 'skip',
          note: 'looked at',
        }
        expect(biases(stack(), both, [skip])[1]).toBeUndefined()
        const solidOnly = annotateGlbOverlays(buildGlb(stack()), both, { alphaModes: ['OPAQUE'] })
        expect(solidOnly.result.flagged).toEqual([])
      })
    })

    it('still obeys a manual override', () => {
      const override: OverlayOverride = {
        garment: '',
        material: 'brush',
        force: 'bias',
        factor: -16,
        note: 'looked at',
      }
      const both = [print(0, 'number'), print(1, 'brush')]
      expect(biases(stack(), both, [override])[1]).toEqual([-16, -8])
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
