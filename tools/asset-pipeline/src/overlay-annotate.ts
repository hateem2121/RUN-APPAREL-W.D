import { isThreadOrHardwareName } from './artwork-geometry'
import {
  CUTOUT_OVERLAY_BIAS_FACTOR,
  CUTOUT_OVERLAY_BIAS_UNITS,
  isFactorInBand,
  isUnitsInBand,
  MAX_ABS_BIAS,
  MIN_ABS_BIAS,
  OVERLAY_AUTO_CONFIDENCE,
  OVERLAY_BIAS_FACTOR,
  OVERLAY_BIAS_UNITS,
  type PrimitiveReading,
} from './overlay-depth'

/**
 * Write the overlay decision INTO the asset, as glTF material `extras`.
 *
 * WHY THE ASSET AND NOT THE VIEWER. Adjacency is a property of the geometry, and the
 * pipeline is the only place that can see it — `model-viewer` at runtime has a flat list
 * of materials with no idea which panel any of them sits on. A viewer-side rule would
 * have to guess from names, which is the thing this repo has been burned by. So the
 * pipeline measures once, records the answer, and the viewer simply obeys.
 *
 * ⚠️ THE BIN CHUNK IS COPIED BYTE FOR BYTE AND THAT IS DELIBERATE. Re-serialising through
 * @gltf-transform would re-encode EXT_meshopt_compression and re-quantize every vertex
 * attribute — the root CLAUDE.md's first pipeline trap is "never run the pipeline on its
 * own output", because a second pass silently loses artwork protection. Nothing here
 * needs the binary: `extras` and the material array live entirely in the JSON chunk, and
 * adding a material never moves a bufferView. So this patches the JSON chunk and leaves
 * geometry, textures and compression bit-identical, which is verifiable rather than
 * argued — `binIdentical` in the result is asserted, not assumed.
 */

const MAGIC_GLTF = 0x46546c67
const CHUNK_JSON = 0x4e4f534a
const CHUNK_BIN = 0x004e4942

/**
 * Bumped when the detector's thresholds or the value it writes change, so a stale
 * annotation is identifiable. @2 (2026-09-27): factor 0 / units -64 replaced -8/-8.
 * @3 (2026-12-23): a cut-out print with another print on it is written factor 0.
 * @4 (2026-12-23): also when the print itself was not flagged; never when its own cloth crosses
 * in front of it. A flagged print that shares the material follows, under the same condition.
 * @5 (2026-12-24): an unflagged one follows too.
 * @6 (2026-12-25): every cut-out and every flagged soft print is written factor 0, except where its own
 * cloth crosses in front of it, where it lies on a print that keeps the factor, and on thread or hardware.
 */
export const DETECTOR_VERSION = 'overlay-depth@6'

/** The default alpha-mode filter: none. See AnnotateOptions.alphaModes. */
const ALL_ALPHA_MODES: readonly string[] = ['OPAQUE', 'MASK', 'BLEND']

interface DepthBiasRecord {
  enabled: true
  factor: number
  units: number
  reason: string
  confidence: number
  supportPrimitive: string | null
  distanceMm: number
  detector: string
}

/**
 * A human's override of the detector, for one material on one garment.
 *
 * ⚠️ THIS IS KEYED BY MATERIAL NAME AND THE DETECTOR IS NOT. The rule that decides what
 * gets biased is geometric on purpose (see overlay-depth.ts). This file is the escape
 * hatch for a garment the owner has LOOKED AT and disagrees with, so a name is the right
 * key — a person can read it. Nothing here runs unless a name matches exactly, and an
 * override that matches nothing is REPORTED, never silent: a stale entry after a CLO
 * re-export would otherwise read as "still applied" while doing nothing, which is the
 * failure mode `REFERENCE_PATHS` and `isArtworkMaterialByName` both had.
 */
export interface OverlayOverride {
  garment: string
  material: string
  force: 'bias' | 'skip'
  factor?: number
  /** Defaults to OVERLAY_BIAS_UNITS. Until 2026-09-27 an override's factor was copied here. */
  units?: number
  note: string
}

export interface AnnotateOptions {
  /**
   * Only these alpha modes are annotated. Default: ALL of them, since 2026-09-03.
   *
   * ⚠️ IT DEFAULTED TO ['OPAQUE'] UNTIL THEN, AND THAT MADE THE TOOL SILENT ON EVERY
   * REAL EXPORT (audit CI-04, A-07, B-04, MAT-07). CLO's printed layers arrive as MASK
   * after solidify and as BLEND when soft, so the default filter discarded every reading
   * the detector produced and the summary said "flagged 0" beside 112 readings that said
   * overlay. A cut-out is biased by the viewer's alphaTest path too, always at -8/-8: only
   * a record can take the slope part off it. A BLEND print with no record gets no nudge.
   */
  alphaModes?: readonly string[]
  overrides?: readonly OverlayOverride[]
  /** Garment key the overrides are matched against (usually the file's basename). */
  garment?: string
}

export interface AnnotateResult {
  /** Materials that received a depthBias record, by glTF material index. */
  flagged: Array<{ index: number; name: string; clonedFrom?: number }>
  /** Primitives given a record: overlays, and every cut-out that loses the slope part. */
  overlayPrimitives: number
  /** Primitives measured, and how many the detector called an overlay at any confidence. */
  measured: number
  overlayReadings: number
  /**
   * Overlay readings dropped by the alpha-mode filter. Zero under the default; the
   * number that was invisible while the filter was ['OPAQUE'] (audit F1-08).
   */
  skippedByAlphaMode: number
  /**
   * Overlay readings on THREAD or HARDWARE, ignored by name. Found the moment the
   * alpha filter opened (2026-09-03): AERO's flat BLEND topstitch ribbons read as 56
   * stacked layers at 0.26 mm and flooded the review list. Thread is never a print,
   * and a nudge on it was never measured; it is counted, not silently dropped.
   */
  threadIgnored: number
  /** Detected overlays below OVERLAY_AUTO_CONFIDENCE that got no record. Report, do not bias. */
  review: Array<{ material: string; confidence: number; reason: string; alphaMode: string }>
  /** Overrides that matched no material in this file. A stale entry, and a real fault. */
  staleOverrides: OverlayOverride[]
  clones: number
  binIdentical: boolean
  bytesIn: number
  bytesOut: number
}

interface Chunks {
  json: Record<string, unknown>
  bin: Uint8Array | null
}

function readGlb(bytes: Uint8Array): Chunks {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint32(0, true) !== MAGIC_GLTF) throw new Error('not a GLB: bad magic')
  const total = view.getUint32(8, true)
  let offset = 12
  let json: Record<string, unknown> | null = null
  let bin: Uint8Array | null = null
  while (offset + 8 <= total) {
    const length = view.getUint32(offset, true)
    const type = view.getUint32(offset + 4, true)
    const start = offset + 8
    if (type === CHUNK_JSON)
      json = JSON.parse(new TextDecoder().decode(bytes.subarray(start, start + length)))
    else if (type === CHUNK_BIN) bin = bytes.subarray(start, start + length)
    offset = start + length + ((4 - (length % 4)) % 4)
  }
  if (!json) throw new Error('GLB has no JSON chunk')
  return { json, bin }
}

function writeGlb(json: Record<string, unknown>, bin: Uint8Array | null): Uint8Array {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json))
  const jsonPad = (4 - (jsonBytes.length % 4)) % 4
  const binPad = bin ? (4 - (bin.length % 4)) % 4 : 0
  const total = 12 + 8 + jsonBytes.length + jsonPad + (bin ? 8 + bin.length + binPad : 0)
  const out = new Uint8Array(total)
  const view = new DataView(out.buffer)
  view.setUint32(0, MAGIC_GLTF, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, total, true)
  view.setUint32(12, jsonBytes.length + jsonPad, true)
  view.setUint32(16, CHUNK_JSON, true)
  out.set(jsonBytes, 20)
  // JSON is padded with SPACES and BIN with ZEROES. Required by the spec; a zero-padded
  // JSON chunk parses in Node and is rejected by some loaders.
  out.fill(0x20, 20 + jsonBytes.length, 20 + jsonBytes.length + jsonPad)
  if (bin) {
    const at = 20 + jsonBytes.length + jsonPad
    view.setUint32(at, bin.length + binPad, true)
    view.setUint32(at + 4, CHUNK_BIN, true)
    out.set(bin, at + 8)
  }
  return out
}

type GltfPrimitive = {
  material?: number
  extensions?: {
    KHR_materials_variants?: { mappings?: Array<{ material: number; variants: number[] }> }
  }
}
type GltfMesh = { primitives?: GltfPrimitive[] }
type GltfMaterial = { name?: string; alphaMode?: string; extras?: Record<string, unknown> }

/**
 * Annotate every material reachable from an overlay primitive, including its colourways.
 *
 * ⚠️ THE COLOURWAY LOOP IS NOT OPTIONAL AND ITS ABSENCE IS A SHIPPED BUG IN THIS REPO.
 * A primitive carries one base material plus one KHR_materials_variants mapping per
 * colourway, and they are DIFFERENT materials: Minecut's graphic panel resolves to
 * materials #3, #19, #32, #45 and #58. Flagging only the base would fix one colourway of
 * five — exactly the shape of the 2026-08-27 decal fix that reached 6 of 26 decals.
 */
export function annotateGlbOverlays(
  bytes: Uint8Array,
  readings: readonly PrimitiveReading[],
  options: AnnotateOptions = {},
): { bytes: Uint8Array; result: AnnotateResult } {
  const alphaModes = options.alphaModes ?? ALL_ALPHA_MODES
  const overrides = options.overrides ?? []
  const garment = options.garment ?? ''
  const { json, bin } = readGlb(bytes)
  const materials = (json.materials as GltfMaterial[] | undefined) ?? []
  const meshes = (json.meshes as GltfMesh[] | undefined) ?? []

  const overrideFor = (name: string): OverlayOverride | undefined =>
    overrides.find((o) => o.material === name && (!o.garment || o.garment === garment))
  const used = new Set<OverlayOverride>()

  // Decide per primitive. A reading is annotated when the geometry says overlay AND the
  // confidence clears the bar, unless a human override says otherwise.
  const held: PrimitiveReading[] = []
  const chosen: PrimitiveReading[] = []
  let overlayReadings = 0
  let skippedByAlphaMode = 0
  let threadIgnored = 0
  for (const reading of readings) {
    const override = overrideFor(reading.materialName)
    if (override) used.add(override)
    if (override?.force === 'skip') continue
    const forced = override?.force === 'bias'
    if (!forced) {
      if (!reading.verdict.overlay) continue
      overlayReadings++
      if (isThreadOrHardwareName(reading.materialName)) {
        threadIgnored++
        continue
      }
      if (!alphaModes.includes(reading.alphaMode)) {
        skippedByAlphaMode++
        continue
      }
      if (reading.verdict.confidence < OVERLAY_AUTO_CONFIDENCE) {
        held.push(reading)
        continue
      }
    }
    chosen.push(reading)
  }

  // Map each chosen primitive to its raw-JSON primitive, and assert the two agree.
  // gltf-transform preserves mesh and primitive ORDER, but "preserves" is exactly the
  // kind of claim this repo has paid for assuming. The material name is checked on every
  // primitive, so a reader change fails loudly instead of annotating the wrong surface.
  const primitiveOf = (reading: PrimitiveReading): GltfPrimitive => {
    const primitive = meshes[reading.meshIndex]?.primitives?.[reading.primitiveIndex]
    if (!primitive)
      throw new Error(`primitive ${reading.meshIndex}/${reading.primitiveIndex} not in JSON`)
    const name = primitive.material === undefined ? '' : (materials[primitive.material]?.name ?? '')
    if (name !== reading.materialName)
      throw new Error(
        `primitive order drifted: JSON says "${name}", detector says "${reading.materialName}" ` +
          `at mesh ${reading.meshIndex} primitive ${reading.primitiveIndex}`,
      )
    return primitive
  }

  /** Every material index a primitive can resolve to, across all colourways. */
  const resolved = (primitive: GltfPrimitive): number[] => {
    const out: number[] = []
    if (primitive.material !== undefined) out.push(primitive.material)
    for (const m of primitive.extensions?.KHR_materials_variants?.mappings ?? [])
      out.push(m.material)
    return out
  }

  const overlaySet = new Set(chosen.map(primitiveOf))
  const rawPrimitive = (reading: PrimitiveReading): GltfPrimitive | undefined =>
    meshes[reading.meshIndex]?.primitives?.[reading.primitiveIndex]

  // The slope part of the nudge grows with a surface's tilt, so it pulls a tilted print through whatever
  // is in front of it: the skull on the back of The Aggressor Jersey Men showed inside its neck, the
  // Geovent dress had light lines along its folds, stacked prints traded places in specks. Over 40 views
  // of all 54 live garments, 1,790,350 px drew the wrong layer before this rule, 1,719 with it (2026-12-25).
  // So every cut-out loses it, flagged or not, because one with no record gets the viewer's own -8/-8;
  // and so does a soft print that was flagged. Thread, hardware and skipped materials are left alone.
  // ⚠️ Except where a print's own cloth crosses in front of it: there the slope part is what hides the
  // cloth, and without it The Aggressor Uniform's "46" fills with holes. Every live print that carries
  // another was measured on 2026-12-23: the cloth was in front in 0.0% of samples on each one that was
  // safe without it, and in 0.4 to 9.1% on each one that was not.
  // Looked up fresh each time: a material that is split below gets a new index.
  const slopes = (primitive: GltfPrimitive): number[] =>
    resolved(primitive).filter((i) => {
      const mode = materials[i]?.alphaMode ?? 'OPAQUE'
      if (!alphaModes.includes(mode)) return false
      return mode === 'MASK' || (mode === 'BLEND' && overlaySet.has(primitive))
    })
  const flat = new Map<GltfPrimitive, PrimitiveReading>()
  for (const reading of readings) {
    if (reading.supportAhead !== 0 || isThreadOrHardwareName(reading.materialName)) continue
    if (overrideFor(reading.materialName)?.force === 'skip') continue
    const raw = rawPrimitive(reading)
    if (raw && slopes(raw).length) flat.set(primitiveOf(reading), reading)
  }
  // ⚠️ And a print lying even partly on one that keeps the slope part keeps it too, up the whole stack, or the
  // lower one is pulled over it: over 40 views stacked prints swapped on 84,639 px of the Kinetic Matrix
  // Jacket's old file that way, against 15,952 with this. A cloth panel ends a stack. So does a solid or
  // unflagged soft print mostly covered by the one on it: it reads "underneath", as cloth does, and nothing
  // here tells the two apart. No live garment has one (2026-12-25).
  const keeps = new Set<number>()
  for (const reading of readings) {
    const primitive = rawPrimitive(reading)
    if (primitive && !flat.has(primitive) && slopes(primitive).length) keeps.add(reading.index)
  }
  for (let before = -1; before !== keeps.size; ) {
    before = keeps.size
    for (const reading of readings) {
      if (keeps.has(reading.index) || !reading.supports?.some((i) => keeps.has(i))) continue
      const primitive = rawPrimitive(reading)
      if ((primitive && flat.delete(primitive)) || reading.verdict.overlay) keeps.add(reading.index)
    }
  }

  /** What a primitive needs from one of its materials: no nudge, the full one, or one without slope. */
  const needOf = (primitive: GltfPrimitive, index: number): 'flat' | 'overlay' | 'none' => {
    if (flat.has(primitive) && slopes(primitive).includes(index)) return 'flat'
    return overlaySet.has(primitive) ? 'overlay' : 'none'
  }

  // A material shared by primitives that need different things must be cloned: biasing the overlay
  // would drag a BODY primitive forward too (the failure the viewer's own comment guards against),
  // and a print its cloth crosses would lose the slope term to a neighbour that may lose it.
  const needs = new Map<number, Set<string>>()
  for (const mesh of meshes)
    for (const primitive of mesh.primitives ?? [])
      for (const i of resolved(primitive))
        needs.set(i, (needs.get(i) ?? new Set()).add(needOf(primitive, i)))

  const cloneOf = new Map<string, number>()
  const clonedFrom = new Map<number, number>()
  for (const [index, wanted] of needs) {
    const source = materials[index]
    // The original stays with whoever needs least; every other need gets a clone.
    const [, ...others] = ['none', 'overlay', 'flat'].filter((need) => wanted.has(need))
    if (!source) continue
    for (const need of others) {
      const clone = structuredClone(source) as GltfMaterial
      clone.name = `${source.name ?? `material_${index}`}__overlay`
      cloneOf.set(`${index}/${need}`, materials.push(clone) - 1)
      clonedFrom.set(materials.length - 1, index)
    }
  }
  if (clonedFrom.size) {
    for (const mesh of meshes)
      for (const primitive of mesh.primitives ?? []) {
        const swap = (i: number) => cloneOf.get(`${i}/${needOf(primitive, i)}`) ?? i
        if (primitive.material !== undefined) primitive.material = swap(primitive.material)
        for (const m of primitive.extensions?.KHR_materials_variants?.mappings ?? [])
          m.material = swap(m.material)
      }
  }

  const record: Omit<DepthBiasRecord, 'reason' | 'confidence' | 'supportPrimitive' | 'distanceMm'> =
    {
      enabled: true,
      factor: OVERLAY_BIAS_FACTOR,
      units: OVERLAY_BIAS_UNITS,
      detector: DETECTOR_VERSION,
    }
  const byMaterial = new Map<number, { reading: PrimitiveReading; need: string }>()
  for (const reading of [...chosen, ...flat.values()]) {
    const primitive = rawPrimitive(reading)
    if (!primitive) continue
    for (const i of resolved(primitive)) {
      const need = needOf(primitive, i)
      if (need !== 'none' && !byMaterial.has(i)) byMaterial.set(i, { reading, need })
    }
  }

  const flagged: AnnotateResult['flagged'] = []
  for (const [index, { reading, need }] of byMaterial) {
    const material = materials[index]
    if (!material) continue
    const override = overrideFor(reading.materialName)
    // The material's OWN mode, so a colourway-only material is judged on itself.
    const solid = (material.alphaMode ?? 'OPAQUE') === 'OPAQUE'
    const factor =
      override?.factor ??
      (solid || need === 'flat' ? OVERLAY_BIAS_FACTOR : CUTOUT_OVERLAY_BIAS_FACTOR)
    const units = override?.units ?? (solid ? OVERLAY_BIAS_UNITS : CUTOUT_OVERLAY_BIAS_UNITS)
    if (!isFactorInBand(factor))
      throw new Error(
        `override factor ${factor} for "${reading.materialName}" is outside the ` +
          `[-${MAX_ABS_BIAS}, 0] band the viewer will obey`,
      )
    if (!isUnitsInBand(units))
      throw new Error(
        `override units ${units} for "${reading.materialName}" is outside the ` +
          `[-${MAX_ABS_BIAS}, -${MIN_ABS_BIAS}] band the viewer will obey`,
      )
    const bias: DepthBiasRecord = {
      ...record,
      factor,
      units,
      reason: override ? `override: ${override.note}` : reading.verdict.reason,
      confidence: override ? 1 : reading.verdict.confidence,
      supportPrimitive: reading.supportPrimitive,
      distanceMm: Number(reading.gapMm.toFixed(4)),
    }
    material.extras = { ...(material.extras ?? {}), depthBias: bias }
    const from = clonedFrom.get(index)
    flagged.push({
      index,
      name: material.name ?? '',
      ...(from === undefined ? {} : { clonedFrom: from }),
    })
  }

  const out = writeGlb(json, bin)
  const after = readGlb(out)
  const binIdentical =
    !bin ||
    (!!after.bin &&
      after.bin.length === bin.length &&
      Buffer.from(after.bin).equals(Buffer.from(bin)))

  return {
    bytes: out,
    result: {
      flagged,
      overlayPrimitives: new Set([...overlaySet, ...flat.keys()]).size,
      measured: readings.length,
      overlayReadings,
      skippedByAlphaMode,
      threadIgnored,
      review: held
        .filter((reading) => {
          const primitive = rawPrimitive(reading)
          return !primitive || !flat.has(primitive)
        })
        .map((reading) => ({
          material: reading.materialName,
          confidence: reading.verdict.confidence,
          reason: reading.verdict.reason,
          alphaMode: reading.alphaMode,
        })),
      staleOverrides: overrides.filter(
        (o) => !used.has(o) && (!o.garment || o.garment === garment),
      ),
      clones: clonedFrom.size,
      binIdentical,
      bytesIn: bytes.length,
      bytesOut: out.length,
    },
  }
}
