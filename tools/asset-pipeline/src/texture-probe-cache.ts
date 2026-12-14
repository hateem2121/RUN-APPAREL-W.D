import sharp, { type Metadata } from 'sharp'
import { type AlphaProfile, profileAlpha } from './textures'

/**
 * Per-phase WeakMap cache for sharp header metadata and full-resolution alpha
 * profiles, keyed by `Uint8Array` buffer identity.
 *
 * Storing in-flight `Promise` entries gives single-flight deduplication when
 * `runWithTexturePool` runs concurrent workers over materials sharing a texture.
 * Keying by `Uint8Array` (never by `Texture`) automatically separates raw input
 * buffers from encoded WebP buffers after `texture.setImage(encoded)` and lets GC
 * reclaim raw entries once the pass finishes.
 */
export class TextureProbeCache {
  private readonly metadataCache = new WeakMap<Uint8Array, Promise<Metadata>>()
  private readonly alphaCache = new WeakMap<Uint8Array, Promise<AlphaProfile>>()

  metadata(image: Uint8Array): Promise<Metadata> {
    let pending = this.metadataCache.get(image)
    if (!pending) {
      pending = sharp(image).metadata()
      this.metadataCache.set(image, pending)
    }
    return pending
  }

  alpha(image: Uint8Array): Promise<AlphaProfile> {
    let pending = this.alphaCache.get(image)
    if (!pending) {
      pending = profileAlpha(image)
      this.alphaCache.set(image, pending)
    }
    return pending
  }
}
