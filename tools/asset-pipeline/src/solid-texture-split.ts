/**
 * Give every material its own copy of a single-colour picture it shares with other materials,
 * right before `prune()` folds such pictures into material factors (2026-12-10).
 *
 * THE BUG THIS WORKS AROUND. gltf-transform 4.5.1's `prune()` turns a single-colour picture into
 * factors on the materials that use it, and its `applyMaterialFactor` writes
 * `mul(factor, factor, material.getBaseColorFactor())` — the product back INTO the `factor` it
 * then hands to the next material. With one parent that is harmless; with several, material N is
 * multiplied by the colours of materials 1..N-1. Upward Momentum Jersey: one near-white fabric
 * picture behind 40 body materials, five colourways, came out as one chain from pink #F07E8C to
 * #000000, and the five colourways rendered red, maroon, maroon, black and black. Still unfixed
 * on the library's main branch the same day.
 *
 * WHY SPLIT, NOT `keepSolidTextures: true`. Keeping solid pictures out of prune moves the fold to
 * `foldConstantTextures`, which runs AFTER `normalizePbr` and `solidifyMaterials`, both of which
 * read the material — a solid metal/roughness picture would then reach `normalizePbr` still
 * attached and be skipped by it (spec review, 2026-12-10). Splitting leaves prune doing exactly
 * what it always did, in the same place, for every picture; only the shared factor is gone,
 * because each copy has one parent. Copies share the image bytes, and prune disposes each copy
 * it folds.
 *
 * A COPY PRUNE DECLINES MUST BE MERGED BACK: `rejoinSolidTextureCopies()`, right after each
 * prune. Prune folds an occlusion picture only within 3/255 of white and never a tilted normal
 * map, so those copies stay bound — and the GLB writer gives every Texture its own image, which
 * the phone decodes and uploads N times (second spec review, 2026-12-10; a test pins it).
 *
 * "Single-colour" is prune's own test (`getTextureFactor`): over every pixel, the length of the
 * per-channel (max − min) vector, in 0..255 units, is at most 3. A copy is made only for a picture
 * that passes it and is bound to more than one material slot, so a garment without that shape
 * is left byte-for-byte as it was.
 */
import type { Document, Material, Texture } from '@gltf-transform/core'
import { PropertyType } from '@gltf-transform/core'
import { createTransform, dedup } from '@gltf-transform/functions'
import sharp from 'sharp'
import { runWithTexturePool } from './concurrency-pool'
import { TextureProbeCache } from './texture-probe-cache'

/** gltf-transform's `EPS` in `getTextureFactor`, in 0..255 units: `3 / 255` of the full range. */
export const SOLID_MAX_RANGE = 3

type Slot =
  | 'baseColorTexture'
  | 'emissiveTexture'
  | 'metallicRoughnessTexture'
  | 'normalTexture'
  | 'occlusionTexture'

const SLOTS: ReadonlyArray<{
  slot: Slot
  get: (m: Material) => Texture | null
  set: (m: Material, t: Texture) => void
}> = [
  {
    slot: 'baseColorTexture',
    get: (m) => m.getBaseColorTexture(),
    set: (m, t) => m.setBaseColorTexture(t),
  },
  {
    slot: 'emissiveTexture',
    get: (m) => m.getEmissiveTexture(),
    set: (m, t) => m.setEmissiveTexture(t),
  },
  {
    slot: 'metallicRoughnessTexture',
    get: (m) => m.getMetallicRoughnessTexture(),
    set: (m, t) => m.setMetallicRoughnessTexture(t),
  },
  { slot: 'normalTexture', get: (m) => m.getNormalTexture(), set: (m, t) => m.setNormalTexture(t) },
  {
    slot: 'occlusionTexture',
    get: (m) => m.getOcclusionTexture(),
    set: (m, t) => m.setOcclusionTexture(t),
  },
]

/** Whether a picture passes prune's single-colour test. A picture sharp cannot read is not. */
export async function isSolidPicture(image: Uint8Array): Promise<boolean> {
  try {
    // Exactly the decode prune's `getTextureFactor` uses (ndarray-pixels: `sharp(buffer)
    // .ensureAlpha().raw()`), at full size with sharp's default pixel limit, so the two always
    // agree. A 64 px pre-check was tried and removed (third spec review, 2026-12-10): sharp
    // premultiplies alpha around a resize and casts it back to 8 bits (sharp 0.35.6
    // pipeline.cc), and still shrinks a JPEG on load, so a sample is a different picture. Grey
    // 128 with alpha 1 on one half and 2 on the other has range 1, yet the pre-check called it
    // not single-colour and skipped the split — 24 of 30 such probe pictures (128-2048 px,
    // PNG and WebP), measured 2026-12-10. Only pictures bound to two or more slots are decoded.
    const full = await sharp(image).ensureAlpha().raw().toBuffer()
    return withinRange(full, SOLID_MAX_RANGE)
  } catch {
    return false
  }
}

/**
 * Whether the per-channel (max − min) vector of an RGBA buffer has length at most `limit`,
 * exactly as prune measures it. The range is kept over the WHOLE buffer and checked after each
 * block of 4,096 pixels; it only grows as more pixels are read, so stopping at the first block
 * past the limit never changes the answer. Scanning every pixel of every busy shared picture
 * pushed two existing tests past CI's 5 s limit on PR #648 (CI run 48592220393).
 */
export function withinRange(rgba: Uint8Array, limit: number): boolean {
  let r0 = 255
  let g0 = 255
  let b0 = 255
  let a0 = 255
  let r1 = 0
  let g1 = 0
  let b1 = 0
  let a1 = 0
  const ROW = 4096 * 4 // check the running range every 4,096 pixels
  const limitSquared = limit * limit
  for (let start = 0; start < rgba.length; start += ROW) {
    const end = Math.min(start + ROW, rgba.length)
    for (let i = start; i < end; i += 4) {
      const r = rgba[i] as number
      const g = rgba[i + 1] as number
      const b = rgba[i + 2] as number
      const a = rgba[i + 3] as number
      if (r < r0) r0 = r
      if (r > r1) r1 = r
      if (g < g0) g0 = g
      if (g > g1) g1 = g
      if (b < b0) b0 = b
      if (b > b1) b1 = b
      if (a < a0) a0 = a
      if (a > a1) a1 = a
    }
    const dr = r1 - r0
    const dg = g1 - g0
    const db = b1 - b0
    const da = a1 - a0
    if (dr * dr + dg * dg + db * db + da * da > limitSquared) return false
  }
  return true
}

export interface SolidSplitResult {
  /** Shared single-colour pictures found, and the copies made for them. */
  split: { name: string; bindings: number }[]
}

export function splitSharedSolidTextures(
  options: {
    concurrency?: number | undefined
    probeCache?: TextureProbeCache | undefined
    onResult?: (result: SolidSplitResult) => void
  } = {},
) {
  return createTransform('splitSharedSolidTextures', async (document: Document): Promise<void> => {
    const probeCache = options.probeCache ?? new TextureProbeCache()
    const result: SolidSplitResult = { split: [] }
    const materials = document.getRoot().listMaterials()
    const candidates: {
      index: number
      texture: Texture
      image: Uint8Array
      bindings: { material: Material; set: (m: Material, t: Texture) => void }[]
    }[] = []
    for (const [index, texture] of document.getRoot().listTextures().entries()) {
      const bindings: { material: Material; set: (m: Material, t: Texture) => void }[] = []
      for (const material of materials)
        for (const { get, set } of SLOTS)
          if (get(material) === texture) bindings.push({ material, set })
      if (bindings.length < 2) continue
      const image = texture.getImage()
      if (!image) continue
      candidates.push({ index, texture, image, bindings })
    }
    const solidFlags = await runWithTexturePool(candidates, options.concurrency, (candidate) =>
      probeCache.solid(candidate.image),
    )
    for (let i = 0; i < candidates.length; i++) {
      if (!solidFlags[i]) continue
      const { index, texture, image, bindings } = candidates[i]!
      // The first binding keeps the original; every other one gets its own copy.
      for (const { material, set } of bindings.slice(1)) {
        const copy = document
          .createTexture(texture.getName())
          .setImage(image)
          .setMimeType(texture.getMimeType())
          .setURI(texture.getURI())
        set(material, copy)
      }
      result.split.push({ name: texture.getName() || `#${index}`, bindings: bindings.length })
    }
    options.onResult?.(result)
  })
}

/**
 * Merge back the copies prune did not fold. Only pictures with byte-identical images are merged,
 * and the `dedup()` just before the split already merged every such pair, so the only ones left
 * to merge here are the split's own copies (see the header).
 */
export function rejoinSolidTextureCopies() {
  return dedup({ propertyTypes: [PropertyType.TEXTURE] })
}
