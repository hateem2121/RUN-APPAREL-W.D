import { createHash } from 'node:crypto'
import sharp, { type Metadata, type Stats } from 'sharp'
import { SOLID_MAX_RANGE, withinRange } from './solid-texture-split'
import { type AlphaProfile, NO_ALPHA_PROFILE, profileAlpha, profileAlphaFromRgba } from './textures'

export type TextureMetadata = Pick<Metadata, 'width' | 'height' | 'hasAlpha'> & Partial<Metadata>

export interface ChannelStats {
  mean: number
  min: number
  max: number
  stdev: number
}

/**
 * Derived statistics from the 256 px resized RGBA decode, shared by
 * `foldConstantTextures` (`channels`) and `measureInkContrast` (`opaqueMeanLinear`).
 * Raw decoded pixel buffers are never retained in the cache.
 */
export interface ResizedRgba256Summary {
  channels: [ChannelStats, ChannelStats, ChannelStats, ChannelStats]
  opaqueMeanLinear: [number, number, number] | null
}

const srgbByteToLinear = (v: number): number => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

/**
 * Per-job content-keyed cache for sharp texture probes (metadata, alpha profile,
 * histogram stats, single-colour check, and 256 px resized RGBA statistics).
 *
 * Entries are keyed by each `Uint8Array` buffer's SHA-256 hex digest so probes
 * survive GLB reload/re-parse boundaries across `optimizeGlb`, `scanInk`, and
 * `inspectGlb` while still separating raw inputs from encoded WebP outputs. A
 * `WeakMap<Uint8Array, string>` fast path ensures each buffer instance is hashed
 * at most once.
 *
 * Storing in-flight `Promise` entries gives single-flight deduplication when
 * `runWithTexturePool` runs concurrent workers over materials sharing a texture.
 * Only lightweight derived statistics are retained — raw decoded pixel buffers
 * are discarded immediately so memory stays bounded inside the 12 GiB container.
 */
export class TextureProbeCache {
  private readonly digestByBuffer = new WeakMap<Uint8Array, string>()
  private readonly metadataCache = new Map<string, Promise<TextureMetadata>>()
  private readonly alphaCache = new Map<string, Promise<AlphaProfile>>()
  private readonly statsCache = new Map<string, Promise<Stats>>()
  private readonly solidCache = new Map<string, Promise<boolean>>()
  private readonly resizedRgba256Cache = new Map<string, Promise<ResizedRgba256Summary | null>>()

  /** SHA-256 hex digest of `image`, memoized per `Uint8Array` instance. */
  digest(image: Uint8Array): string {
    let key = this.digestByBuffer.get(image)
    if (key === undefined) {
      key = createHash('sha256').update(image).digest('hex')
      this.digestByBuffer.set(image, key)
    }
    return key
  }

  /** Seed metadata from a just-encoded Sharp OutputInfo so downstream passes skip header reads. */
  seedMetadata(image: Uint8Array, metadata: TextureMetadata): void {
    const key = this.digest(image)
    if (!this.metadataCache.has(key)) {
      this.metadataCache.set(key, Promise.resolve(metadata))
    }
  }

  metadata(image: Uint8Array): Promise<TextureMetadata> {
    const key = this.digest(image)
    let pending = this.metadataCache.get(key)
    if (!pending) {
      pending = sharp(image).metadata()
      this.metadataCache.set(key, pending)
    }
    return pending
  }

  alpha(image: Uint8Array): Promise<AlphaProfile> {
    const key = this.digest(image)
    let pending = this.alphaCache.get(key)
    if (!pending) {
      pending = profileAlpha(image)
      this.alphaCache.set(key, pending)
    }
    return pending
  }

  stats(image: Uint8Array): Promise<Stats> {
    const key = this.digest(image)
    let pending = this.statsCache.get(key)
    if (!pending) {
      pending = sharp(image).stats()
      this.statsCache.set(key, pending)
    }
    return pending
  }

  /**
   * Single-colour test matching gltf-transform's `prune()` (`SOLID_MAX_RANGE`).
   * Derives and caches `AlphaProfile` directly from the decoded full-resolution
   * RGBA buffer so `solidifyMaterials` and `isArtworkTexture` never decode the
   * same texture a second time.
   */
  solid(image: Uint8Array): Promise<boolean> {
    const key = this.digest(image)
    let pending = this.solidCache.get(key)
    if (!pending) {
      pending = (async () => {
        try {
          const [metadata, full] = await Promise.all([
            this.metadata(image),
            sharp(image).ensureAlpha().raw().toBuffer(),
          ])
          const isSolid = withinRange(full, SOLID_MAX_RANGE)
          if (!this.alphaCache.has(key)) {
            const profile = metadata.hasAlpha ? profileAlphaFromRgba(full) : NO_ALPHA_PROFILE
            this.alphaCache.set(key, Promise.resolve(profile))
          }
          return isSolid
        } catch {
          return false
        }
      })()
      this.solidCache.set(key, pending)
    }
    return pending
  }

  /**
   * 256 px resized RGBA summary shared by `foldConstantTextures` (`channels`)
   * and `measureInkContrast` (`opaqueMeanLinear`). The raw decoded buffer is
   * released immediately after computing these statistics.
   */
  resizedRgba256(image: Uint8Array): Promise<ResizedRgba256Summary | null> {
    const key = this.digest(image)
    let pending = this.resizedRgba256Cache.get(key)
    if (!pending) {
      pending = (async () => {
        try {
          const { data, info } = await sharp(image)
            .resize({ width: 256, height: 256, fit: 'inside' })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true })
          const n = info.width * info.height
          const channels: ChannelStats[] = []
          for (let c = 0; c < 4; c++) {
            let sum = 0
            let min = 255
            let max = 0
            for (let i = c; i < data.length; i += 4) {
              const v = data[i] ?? 0
              sum += v
              if (v < min) min = v
              if (v > max) max = v
            }
            const mean = sum / n
            let sq = 0
            for (let i = c; i < data.length; i += 4) sq += ((data[i] ?? 0) - mean) ** 2
            channels.push({ mean, min, max, stdev: Math.sqrt(sq / n) })
          }

          let opaqueCount = 0
          let rSum = 0
          let gSum = 0
          let bSum = 0
          for (let i = 0; i < data.length; i += 4) {
            if ((data[i + 3] ?? 0) < 200) continue
            rSum += srgbByteToLinear(data[i] ?? 0)
            gSum += srgbByteToLinear(data[i + 1] ?? 0)
            bSum += srgbByteToLinear(data[i + 2] ?? 0)
            opaqueCount++
          }
          const opaqueMeanLinear: [number, number, number] | null = opaqueCount
            ? [rSum / opaqueCount, gSum / opaqueCount, bSum / opaqueCount]
            : null

          return {
            channels: channels as [ChannelStats, ChannelStats, ChannelStats, ChannelStats],
            opaqueMeanLinear,
          }
        } catch {
          return null
        }
      })()
      this.resizedRgba256Cache.set(key, pending)
    }
    return pending
  }
}
