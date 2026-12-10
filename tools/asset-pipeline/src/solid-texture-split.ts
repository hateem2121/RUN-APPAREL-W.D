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
 * it folds, so nothing extra reaches the encoder.
 *
 * "Single-colour" is prune's own test (`getTextureFactor`): over every pixel, the length of the
 * per-channel (max − min) vector, in 0..255 units, is at most 3. A copy is made only for a picture
 * that passes it and is bound to more than one material slot, so a garment without that shape
 * is left byte-for-byte as it was.
 */
import type { Document, Material, Texture } from '@gltf-transform/core'
import { createTransform } from '@gltf-transform/functions'
import sharp from 'sharp'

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
    // A shrunk copy can only NARROW the range (resampling averages), so a picture that already
    // fails at 64 px fails at full size: a cheap way to skip the common case without decoding it.
    const small = await sharp(image)
      .resize(64, 64, { fit: 'inside' })
      .ensureAlpha()
      .raw()
      .toBuffer()
    if (rangeLength(small) > SOLID_MAX_RANGE) return false
    const full = await sharp(image, { limitInputPixels: false }).ensureAlpha().raw().toBuffer()
    return rangeLength(full) <= SOLID_MAX_RANGE
  } catch {
    return false
  }
}

function rangeLength(rgba: Uint8Array): number {
  const min = [255, 255, 255, 255]
  const max = [0, 0, 0, 0]
  for (let i = 0; i < rgba.length; i += 4) {
    for (let c = 0; c < 4; c++) {
      const v = rgba[i + c] ?? 0
      if (v < (min[c] ?? 255)) min[c] = v
      if (v > (max[c] ?? 0)) max[c] = v
    }
  }
  return Math.hypot(...max.map((v, c) => v - (min[c] ?? 0)))
}

export interface SolidSplitResult {
  /** Shared single-colour pictures found, and the copies made for them. */
  split: { name: string; bindings: number }[]
}

export function splitSharedSolidTextures(
  options: { onResult?: (result: SolidSplitResult) => void } = {},
) {
  return createTransform('splitSharedSolidTextures', async (document: Document): Promise<void> => {
    const result: SolidSplitResult = { split: [] }
    const materials = document.getRoot().listMaterials()
    for (const [index, texture] of document.getRoot().listTextures().entries()) {
      const bindings: { material: Material; set: (m: Material, t: Texture) => void }[] = []
      for (const material of materials)
        for (const { get, set } of SLOTS)
          if (get(material) === texture) bindings.push({ material, set })
      if (bindings.length < 2) continue
      const image = texture.getImage()
      if (!image || !(await isSolidPicture(image))) continue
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
