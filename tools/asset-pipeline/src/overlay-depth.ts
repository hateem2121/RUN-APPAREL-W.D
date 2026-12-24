import type { Document, Node as GNode, Primitive } from '@gltf-transform/core'

/**
 * Find printed layers that sit a hair IN FRONT of the cloth, geometrically.
 *
 * THE DEFECT, reported from the first message of 2026-08-27 and still open at the end
 * of 2026-08-28: small white specks scattered over the fabric that appear and vanish as
 * the garment turns. The owner called it "sparkling" and "bits of the garment are
 * missing". A CLO garment stacks TWO OPAQUE surfaces at almost the same depth — a
 * printed layer over a plain fabric layer. Hiding Minecut Motion's `Material_Graphic`
 * turns the skirt 100% white, exposing the layer behind it. The two fight for the depth
 * test, the winner changes per pixel and per frame, and the pale layer punches through.
 * It is NOT in any texture: every base-colour image was measured and none has light
 * flecks on a dark field. See `git show bd384f3c:docs/archive/sessions/SESSION-2026-08-28.md` (deleted 2026-10-23) section 0.
 *
 * ⚠️ WHY NOT MATCH ON THE MATERIAL NAME. `Material_Graphic` is the name on the one
 * garment that was looked at, and this repo has already shipped a name-based artwork
 * check that was silently inert — 0 of 5,048 textures in the catalogue carry a name at
 * all (material-class.ts), and real artwork materials are called `ZZ00000ZZZZ0`, `01`,
 * `Untitled-1` and `ルン ろご。`. A name is a hint. Geometry is a measurement.
 *
 * ⚠️ WHY NOT BIAS EVERY OPAQUE MATERIAL. That is the failure the comment in
 * apps/viewer/src/lib/decal-depth-bias.ts guards: pulling the garment BODY forward
 * pushes it through whatever is behind it. Measured here on p001 — the garment worst
 * affected on the crude "bias everything" screen measurement — the body panel
 * `Fleece_Terry_FCL1PSK002_4036` scores frontness 0.34 and is correctly REJECTED,
 * while its artwork scores 0.58-0.64 and is kept.
 *
 * WHAT IS MEASURED INSTEAD. From area-weighted samples over each primitive, a short ray
 * is cast both ways along the surface normal. A surface sitting immediately in front of
 * another, with a closely aligned normal, IS an overlay whatever its material is called.
 */

/**
 * Share of a primitive's samples that must take part in a near-coplanar stack.
 *
 * Rejects thread and hardware, which touch cloth only along a narrow line. Measured
 * 2026-08-28 across all 16 processed GLBs: topstitch scores 0.13-0.21 and zipper parts
 * 0.03-0.29, against 0.50 for Minecut's graphic layer and 1.01 for KINETIC's.
 */
const OVERLAY_MIN_LAYERED_FRACTION = 0.3

/**
 * Of the stacked part of a surface, the share that must be the FRONT-most layer.
 *
 * ⚠️ THIS IS A RATIO, NOT A RAW FRACTION, AND THAT IS THE WHOLE POINT. The obvious
 * measure — "what share of this surface has something behind it" — is badly conditioned
 * because CLO writes a printed layer as DOUBLE-SIDED geometry: Minecut's graphic has
 * exactly 2.00x the area of the fabric under it, half of it facing inward, so only 48%
 * of its samples can ever find support. Dividing by the stacked share instead turns that
 * 48% into 0.964 and leaves the cloth beneath it at 0.026 — three orders of separation
 * in a number that does not care how the sheet was authored.
 *
 * Measured, OPAQUE primitives, all 16 files:
 *     Minecut/t003 Material_Graphic  0.964    KINETIC 2Sublimated Sports Bra  0.82
 *     Minecut Default Fabric (cloth) 0.026    p001 Fleece_Terry (body)        0.34
 * 0.75 sits in the empty band between the body panels and the prints.
 */
export const OVERLAY_MIN_FRONTNESS = 0.75

/**
 * How close two surfaces must sit, in millimetres, to fight for the depth test.
 *
 * Real overlays in this catalogue land at 0.05-0.30 mm. Topstitch sits at 0.37-0.50 mm
 * and does not z-fight. n001 — the tightest cloth in the catalogue and the source of the
 * LIVE product — has its front and back panels far outside this.
 */
const OVERLAY_MAX_GAP_MM = 0.3

/**
 * How parallel the two surfaces must be. Below this they are crossing, not stacked.
 *
 * Rejects topstitch (0.93-0.97, a round cord lying on flat cloth) and zipper hardware.
 * Every real print measures 0.999-1.000.
 */
export const OVERLAY_MIN_ALIGNMENT = 0.98

/**
 * Below this the pipeline REPORTS the primitive and refuses to bias it unattended. A cut-out is the
 * exception: the viewer nudges it anyway, so it may still get the record that takes the slope part off.
 */
export const OVERLAY_AUTO_CONFIDENCE = 0.7

/**
 * Pulled TOWARD the camera so the printed layer wins the depth test against the cloth —
 * by a CONSTANT step (`units`), with NO slope term (`factor` 0).
 *
 * ⚠️ IT WAS -8/-8 UNTIL 2026-09-27, AND THE SLOPE TERM HID WHOLE LAYERS. A polygon
 * offset is `factor x depth slope + units x smallest depth step`. The slope grows as a
 * panel turns away from the camera, so on a curved skirt -8 pulled Minecut's marble print
 * forward by more than the 2.5 mm to the white waistband in front of it: the waistband
 * vanished at the normal view on every screen, iOS included, and the Soccer print pierced
 * a collar 5.3 mm ahead. The detector cannot see those layers (SEARCH_MM is 2 mm), and the
 * safety argument on classifyOverlay holds only inside the 0.3 mm z-fight window.
 * Measured on the Mac GPU (docs/3d-viewer-forensics-2026-09-27, local session section 5):
 * factor 0 / units -64 took Minecut and Soccer damage from 100% to 0.0-0.1% at the
 * default, side, oblique, close and zoomed-out views, with blink unchanged; factor -4
 * still left 13-41%. The z-fight it exists for is a 0.05-0.30 mm tie, which a constant
 * step wins without reaching a layer millimetres away.
 *
 * History: -8 replaced -1 on 2026-08-28 (Minecut white specks: none 5.196%, -1 1.586%,
 * -8 0.002%) — measured before the adaptive near plane, which now carries most of that.
 */
export const OVERLAY_BIAS_FACTOR = 0
export const OVERLAY_BIAS_UNITS = -64

/**
 * What a CUT-OUT (MASK) or flagged soft (BLEND) print is recorded with: the viewer's own cut-out
 * nudge. Since 2026-12-25 the factor is only for a print its own cloth crosses, or one that lies on
 * such a print; every other one is written factor 0 (overlay-annotate.ts). The units stay -8: 0/-64 above was measured on SOLID layers
 * only, and without this 7 cut-out prints of the re-processed Bib changed (2026-09-27).
 */
export const CUTOUT_OVERLAY_BIAS_FACTOR = -8
export const CUTOUT_OVERLAY_BIAS_UNITS = -8

/**
 * The bands the viewer will honour (`readOverlayBias` in apps/viewer). Units: -8 to -64,
 * never -1 (measured too weak) and never positive. Factor: 0 to -64, never positive (that
 * pushes the print BEHIND its cloth). Old files carry -8/-8, which both bands still accept.
 */
export const MIN_ABS_BIAS = 8
export const MAX_ABS_BIAS = 64

export interface OverlayMetrics {
  /** Share of samples with an aligned neighbour within OVERLAY_MAX_GAP_MM, either way. */
  layeredFraction: number
  /** back / (back + front). 1 = always the front-most layer of its stack. */
  frontness: number
  /** Median distance to the surface immediately behind, in millimetres. */
  gapMm: number
  /** Median dot product of the two surface normals. */
  alignment: number
}

export interface OverlayVerdict {
  overlay: boolean
  /** 0..1. Below OVERLAY_AUTO_CONFIDENCE the caller must not bias unattended. */
  confidence: number
  reason: string
}

const clamp01 = (n: number): number => (n < 0 ? 0 : n > 1 ? 1 : n)

/**
 * Decide whether one primitive is a printed layer sitting on cloth. PURE, so the whole
 * rule is testable without a GLB, a browser or a GPU — the shape decal-depth-bias.ts
 * already uses for the same reason.
 *
 * ⚠️ THE FAILURE DIRECTION IS DELIBERATE AND IT IS THE SAFETY ARGUMENT. A false
 * positive biases a surface that is ALREADY in front of what is behind it, so it merely
 * wins a fight it was already winning. A cut-out lying on one that keeps the slope part keeps it
 * too (overlay-annotate.ts). A false negative leaves the
 * owner looking at white specks. Same reasoning as ARTWORK_MAX_UV_SPAN in
 * artwork-geometry.ts: bias toward catching more.
 */
export function classifyOverlay(m: OverlayMetrics): OverlayVerdict {
  if (!(m.layeredFraction >= OVERLAY_MIN_LAYERED_FRACTION))
    return { overlay: false, confidence: 0, reason: 'not stacked: nothing sits against it' }
  if (!(m.alignment >= OVERLAY_MIN_ALIGNMENT))
    return {
      overlay: false,
      confidence: 0,
      reason: `crossing, not stacked (align ${m.alignment.toFixed(3)})`,
    }
  if (!(m.gapMm <= OVERLAY_MAX_GAP_MM))
    return {
      overlay: false,
      confidence: 0,
      reason: `too far to z-fight (${m.gapMm.toFixed(3)} mm)`,
    }
  if (!(m.frontness >= OVERLAY_MIN_FRONTNESS))
    return {
      overlay: false,
      confidence: 0,
      reason: `this is the surface UNDERNEATH (frontness ${m.frontness.toFixed(3)})`,
    }

  // Confidence is frontness, damped by how comfortably the other three cleared their
  // gates. A print that is unambiguously in front, well inside the z-fight zone and
  // exactly parallel scores ~1; anything marginal drops below OVERLAY_AUTO_CONFIDENCE
  // and goes to the review report instead of being biased unattended.
  const damping = Math.min(
    clamp01(m.layeredFraction / (OVERLAY_MIN_LAYERED_FRACTION + 0.2)),
    clamp01((OVERLAY_MAX_GAP_MM - m.gapMm) / (OVERLAY_MAX_GAP_MM * 0.5)),
    clamp01((m.alignment - OVERLAY_MIN_ALIGNMENT) / 0.015),
  )
  const confidence = m.frontness * damping
  return {
    overlay: true,
    confidence,
    reason: `sits ${m.gapMm.toFixed(3)} mm in front of an aligned surface (frontness ${m.frontness.toFixed(2)})`,
  }
}

/** Is a depth bias `units` value one the viewer is allowed to obey? */
export function isUnitsInBand(value: number): boolean {
  return Number.isFinite(value) && value <= -MIN_ABS_BIAS && value >= -MAX_ABS_BIAS
}

/** Is a depth bias `factor` (the slope term) one the viewer is allowed to obey? */
export function isFactorInBand(value: number): boolean {
  return Number.isFinite(value) && value <= 0 && value >= -MAX_ABS_BIAS
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

/** Stride in `triData`: ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz. */
const TRI_STRIDE = 12

export interface PrimitiveReading extends OverlayMetrics {
  /** Index into the flattened primitive list, in glTF mesh/primitive order. */
  index: number
  meshIndex: number
  primitiveIndex: number
  materialName: string
  alphaMode: string
  /** The primitive found immediately behind this one, if any (its material name). */
  supportPrimitive: string | null
  /**
   * The same support primitive by position, so a caller can resolve ITS material per
   * colourway — the material name above is the default material's only. Added
   * 2026-09-03 for the ink report (fix plan Rank 9); absent on an older reading.
   */
  supportMeshIndex?: number | null
  supportPrimitiveIndex?: number | null
  /**
   * EVERY surface found right behind this one, by `index`; the support above is only the most common.
   * A number can lie mostly on cloth and partly on a pattern (overlay-annotate.ts needs both).
   */
  supports?: number[]
  /**
   * Share of samples where that same support surface is the nearest thing IN FRONT, 0..1. Cloth and
   * print are separate meshes, and on a fold the cloth's triangles can cut through the print.
   */
  supportAhead: number
  verdict: OverlayVerdict
}

/** Samples per primitive. 500 keeps a 1.3M-triangle garment under two seconds. */
const SAMPLES_PER_PRIMITIVE = 500
/** Normals closer than this are treated as the same surface direction when pairing. */
const PAIRING_ALIGNMENT = 0.85

/**
 * How far to look for a neighbouring surface, in millimetres. DELIBERATELY WIDER THAN
 * OVERLAY_MAX_GAP_MM, and they are not the same question.
 *
 * The gap threshold decides "are these two close enough to fight for the depth test".
 * The SEARCH radius decides "is anything in front of me at all" — and a surface 1 mm
 * ahead still means this primitive is not the front-most layer, so it must be seen.
 * Searching only to the threshold would count such a primitive as unoccluded and could
 * bias a middle layer as if it were the top one.
 */
const SEARCH_MM = 2

type Vec3 = [number, number, number]
// prettier-ignore
type Mat4 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
]

const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/**
 * Measure every primitive in a document. Read-only; touches no material and no accessor.
 *
 * ⚠️ THE MODEL IS READ IN ITS OWN UNITS AND CONVERTED. glTF is metres by convention and
 * every processed garment here measures ~1.0 tall, but a file authored in centimetres
 * would put every gap 10x out and silently classify nothing. The scale is taken from the
 * scene bounding box rather than assumed.
 */
export function measureOverlays(document: Document): PrimitiveReading[] {
  const root = document.getRoot()
  const meshIndexOf = new Map(root.listMeshes().map((mesh, i) => [mesh, i]))

  interface PrimEntry {
    prim: Primitive
    world: Mat4
    meshIndex: number
    primitiveIndex: number
    triCount: number
  }

  const primEntries: PrimEntry[] = []
  let totalTris = 0

  const walk = (node: GNode, parent: Mat4) => {
    const world = (node.getWorldMatrix?.() as Mat4 | undefined) ?? parent
    const mesh = node.getMesh()
    if (mesh) {
      const meshIndex = meshIndexOf.get(mesh) ?? -1
      mesh.listPrimitives().forEach((prim, primitiveIndex) => {
        const position = prim.getAttribute('POSITION')
        if (!position) return
        const indices = prim.getIndices()
        const count = indices ? indices.getCount() : position.getCount()
        const triCount = Math.floor(count / 3)
        primEntries.push({ prim, world, meshIndex, primitiveIndex, triCount })
        totalTris += triCount
      })
    }
    for (const child of node.listChildren()) walk(child, world)
  }
  for (const scene of root.listScenes())
    for (const node of scene.listChildren()) walk(node, IDENTITY)

  if (totalTris === 0) return []

  // Flat typed arrays keep 1M-triangle garments off the V8 object heap.
  const triData = new Float64Array(totalTris * TRI_STRIDE)
  const triPrim = new Uint32Array(totalTris)
  const primStart = new Uint32Array(primEntries.length)
  const primLen = new Uint32Array(primEntries.length)
  const meta: Array<{
    meshIndex: number
    primitiveIndex: number
    materialName: string
    alphaMode: string
  }> = []

  let bminX = Infinity
  let bminY = Infinity
  let bminZ = Infinity
  let bmaxX = -Infinity
  let bmaxY = -Infinity
  let bmaxZ = -Infinity

  const A: Vec3 = [0, 0, 0]
  const B: Vec3 = [0, 0, 0]
  const C: Vec3 = [0, 0, 0]
  const NA: Vec3 = [0, 0, 0]
  const NB: Vec3 = [0, 0, 0]
  const NC: Vec3 = [0, 0, 0]

  let triCursor = 0
  for (let self = 0; self < primEntries.length; self++) {
    const entry = primEntries[self]!
    const { prim, world, meshIndex, primitiveIndex, triCount } = entry
    const position = prim.getAttribute('POSITION')!
    const normal = prim.getAttribute('NORMAL')
    const indices = prim.getIndices()
    const count = indices ? indices.getCount() : position.getCount()

    primStart[self] = triCursor
    primLen[self] = triCount

    const m0 = world[0]
    const m1 = world[1]
    const m2 = world[2]
    const m4 = world[4]
    const m5 = world[5]
    const m6 = world[6]
    const m8 = world[8]
    const m9 = world[9]
    const m10 = world[10]
    const m12 = world[12]
    const m13 = world[13]
    const m14 = world[14]

    for (let i = 0; i + 2 < count; i += 3) {
      const i0 = indices ? indices.getScalar(i) : i
      const i1 = indices ? indices.getScalar(i + 1) : i + 1
      const i2 = indices ? indices.getScalar(i + 2) : i + 2
      position.getElement(i0, A)
      position.getElement(i1, B)
      position.getElement(i2, C)

      const ax = m0 * A[0] + m4 * A[1] + m8 * A[2] + m12
      const ay = m1 * A[0] + m5 * A[1] + m9 * A[2] + m13
      const az = m2 * A[0] + m6 * A[1] + m10 * A[2] + m14
      const bx = m0 * B[0] + m4 * B[1] + m8 * B[2] + m12
      const by = m1 * B[0] + m5 * B[1] + m9 * B[2] + m13
      const bz = m2 * B[0] + m6 * B[1] + m10 * B[2] + m14
      const cx = m0 * C[0] + m4 * C[1] + m8 * C[2] + m12
      const cy = m1 * C[0] + m5 * C[1] + m9 * C[2] + m13
      const cz = m2 * C[0] + m6 * C[1] + m10 * C[2] + m14

      if (ax < bminX) bminX = ax
      if (ay < bminY) bminY = ay
      if (az < bminZ) bminZ = az
      if (ax > bmaxX) bmaxX = ax
      if (ay > bmaxY) bmaxY = ay
      if (az > bmaxZ) bmaxZ = az
      if (bx < bminX) bminX = bx
      if (by < bminY) bminY = by
      if (bz < bminZ) bminZ = bz
      if (bx > bmaxX) bmaxX = bx
      if (by > bmaxY) bmaxY = by
      if (bz > bmaxZ) bmaxZ = bz
      if (cx < bminX) bminX = cx
      if (cy < bminY) bminY = cy
      if (cz < bminZ) bminZ = cz
      if (cx > bmaxX) bmaxX = cx
      if (cy > bmaxY) bmaxY = cy
      if (cz > bmaxZ) bmaxZ = cz

      let nx: number
      let ny: number
      let nz: number
      if (normal) {
        // The SHADING normal, averaged over the face. CLO authors it correctly and it
        // is what lighting uses; triangle winding in these exports is not reliable.
        normal.getElement(i0, NA)
        normal.getElement(i1, NB)
        normal.getElement(i2, NC)
        const snx = NA[0] + NB[0] + NC[0]
        const sny = NA[1] + NB[1] + NC[1]
        const snz = NA[2] + NB[2] + NC[2]
        nx = m0 * snx + m4 * sny + m8 * snz
        ny = m1 * snx + m5 * sny + m9 * snz
        nz = m2 * snx + m6 * sny + m10 * snz
      } else {
        const ux = bx - ax
        const uy = by - ay
        const uz = bz - az
        const vx = cx - ax
        const vy = cy - ay
        const vz = cz - az
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
      }
      const len = Math.hypot(nx, ny, nz) || 1
      const o = triCursor * TRI_STRIDE
      triData[o] = ax
      triData[o + 1] = ay
      triData[o + 2] = az
      triData[o + 3] = bx
      triData[o + 4] = by
      triData[o + 5] = bz
      triData[o + 6] = cx
      triData[o + 7] = cy
      triData[o + 8] = cz
      triData[o + 9] = nx / len
      triData[o + 10] = ny / len
      triData[o + 11] = nz / len
      triPrim[triCursor] = self
      triCursor++
    }

    const material = prim.getMaterial()
    meta.push({
      meshIndex,
      primitiveIndex,
      materialName: material?.getName() ?? '',
      alphaMode: material?.getAlphaMode() ?? 'OPAQUE',
    })
  }

  // glTF is metres by convention; a garment authored in centimetres measures ~100 tall.
  const height = bmaxY - bminY
  const mm = height > 10 ? 0.1 : 0.001
  const maxGap = SEARCH_MM * mm
  // Cell size follows the MODEL, not the threshold. Sizing it from the 0.3 mm gap gave
  // 0.6 mm cells and blew past V8's Map entry limit on n001 (1.28 M triangles) before a
  // single ray was cast. A 256-cell grid across the longest axis is ~4 mm on a garment.
  const extent = Math.max(bmaxX - bminX, bmaxY - bminY, bmaxZ - bminZ)
  const cell = Math.max(maxGap * 2, extent / 256)

  // Every axis spans at most 258 cells (extent / cell <= 256), so packing relative cell
  // coordinates into `(rx * dimY + ry) * dimZ + rz` stays within a 31-bit V8 integer.
  const minCellX = Math.floor(bminX / cell)
  const minCellY = Math.floor(bminY / cell)
  const minCellZ = Math.floor(bminZ / cell)
  const maxCellX = Math.floor(bmaxX / cell)
  const maxCellY = Math.floor(bmaxY / cell)
  const maxCellZ = Math.floor(bmaxZ / cell)
  const dimY = maxCellY - minCellY + 1
  const dimZ = maxCellZ - minCellZ + 1

  const grid = new Map<number, number[]>()
  for (let i = 0; i < totalTris; i++) {
    const o = i * TRI_STRIDE
    const ax = triData[o]!
    const ay = triData[o + 1]!
    const az = triData[o + 2]!
    const bx = triData[o + 3]!
    const by = triData[o + 4]!
    const bz = triData[o + 5]!
    const cx = triData[o + 6]!
    const cy = triData[o + 7]!
    const cz = triData[o + 8]!
    const x0 = Math.floor((ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx) / cell)
    const x1 = Math.floor((ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx) / cell)
    const y0 = Math.floor((ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy) / cell)
    const y1 = Math.floor((ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy) / cell)
    const z0 = Math.floor((az < bz ? (az < cz ? az : cz) : bz < cz ? bz : cz) / cell)
    const z1 = Math.floor((az > bz ? (az > cz ? az : cz) : bz > cz ? bz : cz) / cell)
    for (let x = x0; x <= x1; x++) {
      const rxBase = (x - minCellX) * dimY
      for (let y = y0; y <= y1; y++) {
        const rxyBase = (rxBase + (y - minCellY)) * dimZ
        for (let z = z0; z <= z1; z++) {
          const key = rxyBase + (z - minCellZ)
          const bucket = grid.get(key)
          if (bucket) bucket.push(i)
          else grid.set(key, [i])
        }
      }
    }
  }

  const seen = new Uint32Array(totalTris)
  let rayId = 0
  let bestDist = Infinity

  /** Nearest aligned surface along a ray, within maxGap. Möller-Trumbore. */
  const cast = (
    px: number,
    py: number,
    pz: number,
    dx: number,
    dy: number,
    dz: number,
    self: number,
  ): number => {
    if (rayId === 0xffffffff) {
      seen.fill(0)
      rayId = 1
    } else {
      rayId++
    }
    let best = Infinity
    let bestIdx = -1
    const x0 = Math.max(minCellX, Math.floor((px - maxGap) / cell))
    const x1 = Math.min(maxCellX, Math.floor((px + maxGap) / cell))
    const y0 = Math.max(minCellY, Math.floor((py - maxGap) / cell))
    const y1 = Math.min(maxCellY, Math.floor((py + maxGap) / cell))
    const z0 = Math.max(minCellZ, Math.floor((pz - maxGap) / cell))
    const z1 = Math.min(maxCellZ, Math.floor((pz + maxGap) / cell))
    for (let x = x0; x <= x1; x++) {
      const rxBase = (x - minCellX) * dimY
      for (let y = y0; y <= y1; y++) {
        const rxyBase = (rxBase + (y - minCellY)) * dimZ
        for (let z = z0; z <= z1; z++) {
          const bucket = grid.get(rxyBase + (z - minCellZ))
          if (!bucket) continue
          for (let k = 0; k < bucket.length; k++) {
            const i = bucket[k]!
            if (triPrim[i] === self || seen[i] === rayId) continue
            seen[i] = rayId
            const o = i * TRI_STRIDE
            const ax = triData[o]!
            const ay = triData[o + 1]!
            const az = triData[o + 2]!
            const e1x = triData[o + 3]! - ax
            const e1y = triData[o + 4]! - ay
            const e1z = triData[o + 5]! - az
            const e2x = triData[o + 6]! - ax
            const e2y = triData[o + 7]! - ay
            const e2z = triData[o + 8]! - az
            const hx = dy * e2z - dz * e2y
            const hy = dz * e2x - dx * e2z
            const hz = dx * e2y - dy * e2x
            const det = e1x * hx + e1y * hy + e1z * hz
            if (Math.abs(det) < 1e-14) continue
            const inv = 1 / det
            const sx = px - ax
            const sy = py - ay
            const sz = pz - az
            const u = inv * (sx * hx + sy * hy + sz * hz)
            if (u < 0 || u > 1) continue
            const qx = sy * e1z - sz * e1y
            const qy = sz * e1x - sx * e1z
            const qz = sx * e1y - sy * e1x
            const v = inv * (dx * qx + dy * qy + dz * qz)
            if (v < 0 || u + v > 1) continue
            const hit = inv * (e2x * qx + e2y * qy + e2z * qz)
            if (hit > 1e-7 && hit < best && hit <= maxGap) {
              best = hit
              bestIdx = i
            }
          }
        }
      }
    }
    bestDist = best
    return bestIdx
  }

  const median = (values: number[]): number => {
    if (!values.length) return Number.NaN
    const sorted = values.slice().sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN
  }

  const readings: PrimitiveReading[] = []
  for (let primIndex = 0; primIndex < meta.length; primIndex++) {
    const len = primLen[primIndex]!
    if (len === 0) continue
    const start = primStart[primIndex]!
    const step = Math.max(1, Math.floor(len / SAMPLES_PER_PRIMITIVE))
    let samples = 0
    let back = 0
    let front = 0
    const gaps: number[] = []
    const alignments: number[] = []
    const supporters = new Map<number, number>()
    const ahead = new Map<number, number>()
    for (let i = 0; i < len; i += step) {
      const o = (start + i) * TRI_STRIDE
      samples++
      const px = (triData[o]! + triData[o + 3]! + triData[o + 6]!) / 3
      const py = (triData[o + 1]! + triData[o + 4]! + triData[o + 7]!) / 3
      const pz = (triData[o + 2]! + triData[o + 5]! + triData[o + 8]!) / 3
      const nx = triData[o + 9]!
      const ny = triData[o + 10]!
      const nz = triData[o + 11]!
      const behindIdx = cast(px, py, pz, -nx, -ny, -nz, primIndex)
      if (behindIdx >= 0) {
        const bo = behindIdx * TRI_STRIDE
        const dot = nx * triData[bo + 9]! + ny * triData[bo + 10]! + nz * triData[bo + 11]!
        if (dot >= PAIRING_ALIGNMENT) {
          back++
          gaps.push(bestDist / mm)
          alignments.push(dot)
          const sup = triPrim[behindIdx]!
          supporters.set(sup, (supporters.get(sup) ?? 0) + 1)
        }
      }
      const aheadIdx = cast(px, py, pz, nx, ny, nz, primIndex)
      if (aheadIdx >= 0) {
        const ao = aheadIdx * TRI_STRIDE
        const dot = nx * triData[ao + 9]! + ny * triData[ao + 10]! + nz * triData[ao + 11]!
        if (dot >= PAIRING_ALIGNMENT) {
          front++
          const cover = triPrim[aheadIdx]!
          ahead.set(cover, (ahead.get(cover) ?? 0) + 1)
        }
      }
    }
    const info = meta[primIndex]
    if (!info) continue
    const layeredFraction = samples ? (back + front) / samples : 0
    const frontness = back + front > 0 ? back / (back + front) : 0
    const metrics: OverlayMetrics = {
      layeredFraction,
      frontness,
      gapMm: median(gaps),
      alignment: median(alignments),
    }
    const top = [...supporters.entries()].sort((a, b) => b[1] - a[1])[0]
    readings.push({
      index: primIndex,
      ...info,
      ...metrics,
      supportPrimitive: top ? (meta[top[0]]?.materialName ?? null) : null,
      supportMeshIndex: top ? (meta[top[0]]?.meshIndex ?? null) : null,
      supportPrimitiveIndex: top ? (meta[top[0]]?.primitiveIndex ?? null) : null,
      supports: [...supporters.keys()],
      // With nothing behind it, whatever covers it may be its cloth, so all of it counts.
      supportAhead: samples ? (top ? (ahead.get(top[0]) ?? 0) : front) / samples : 0,
      verdict: classifyOverlay(metrics),
    })
  }
  return readings
}
