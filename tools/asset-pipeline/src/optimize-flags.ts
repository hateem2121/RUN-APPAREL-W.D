import type { OptimizeOptions } from './optimize'

/**
 * Shared CLI flag parser for `optimize` and `merge`.
 *
 * Both commands pass their parsed `OptimizeOptions` straight to `optimizeDocument`
 * (`mergeVariants` calls `optimizeDocument` directly), so they share one compression
 * policy. Keeping the flag loop, default values, and canonical flag lists in one
 * module structurally prevents the drift recorded on 2026-08-29 (six flags missing
 * from `merge`) and again when `--cutout-max-texture`, `--normal-scale`,
 * `--decimate-artwork`, and `--no-uv-remap` were added to `optimize` only.
 */

export const DEFAULT_MAX_TEXTURE = 2048
export const DEFAULT_TEXTURE_QUALITY = 82
/**
 * Artwork defaults. Textures are ~2 MB of a ~19 MB garment and geometry is the
 * rest, so buying fidelity here is close to free — the trade this pipeline used
 * to make (everything at 82, capped at 2048) saved almost nothing and cost the
 * one thing on the model a customer is looking at.
 */
export const DEFAULT_ARTWORK_TEXTURE_QUALITY = 95
export const DEFAULT_ARTWORK_MAX_TEXTURE = 4096

/**
 * Canonical list of shared optimization flags that consume the following token.
 * Used both by `VALUE_TAKING_FLAGS` in `assertFlagsOnly` and by parity tests so
 * adding a flag here keeps `optimize`, `merge`, the container safety filter, and
 * CI parity checks synchronized.
 */
export const OPTIMIZE_VALUE_FLAGS = [
  '--out',
  '--max-texture',
  '--quality',
  '--artwork-quality',
  '--artwork-max-texture',
  '--simplify',
  '--simplify-error',
  '--uv-weight',
  '--normal-weight',
  '--stitch',
  '--stitch-error',
  '--data-max-texture',
  '--cutout-max-texture',
  '--normal-scale',
] as const

/**
 * Canonical list of shared zero-argument (boolean / codec toggle) optimization flags.
 */
export const OPTIMIZE_BOOLEAN_FLAGS = [
  '--no-webp',
  '--no-textures',
  '--webp',
  '--ktx2',
  '--draco',
  '--meshopt',
  '--opaque',
  '--no-opaque',
  '--keep-transparency',
  '--no-pbr-normalize',
  '--decimate-artwork',
  '--no-uv-remap',
] as const

/**
 * Read a numeric flag value, or fail naming the flag.
 *
 * L8, 2026-08-18. Eight numeric flags were read as `Number(rest[++i])`. Four had
 * no fallback at all; the other four had a `??` fallback that could never help,
 * because `??` tests for null and undefined and NOT for NaN — `NaN ?? 0.0001`
 * evaluates to NaN, verified in node. There were no isNaN or Number.isFinite
 * guards anywhere in this package and no test for a malformed numeric argument.
 *
 * `--simplify-error` is the documented aggression control and `--uv-weight 0` is
 * the NEGATIVE CONTROL the artwork eval uses to represent destroyed artwork. A NaN
 * there is an undefined value on the axis that decides whether printed letters
 * survive decimation — and the three blocking gates test alphaMode, which
 * decimation does not change, so nothing downstream would have objected.
 *
 * Zero is valid and must pass; `eval:artwork` runs `--uv-weight 0` and would fail
 * loudly if this rejected it.
 */
export function finiteNumber(raw: string | undefined, flagName: string): number {
  const value = Number(raw)
  if (raw === undefined || raw === '' || !Number.isFinite(value)) {
    throw new Error(
      `${flagName} needs a number, received ${raw === undefined ? '(nothing)' : `"${raw}"`}. ` +
        'A NaN here would be accepted silently and used as if it were a real value.',
    )
  }
  return value
}

/**
 * Consume all shared optimization flags and `--out` from `rest`, returning the
 * assembled `OptimizeOptions`, the `--out` path (or null), and every unconsumed
 * token in its original order for the caller (`optimize` or `merge`) to interpret.
 */
export function parseOptimizeFlags(rest: readonly string[]): {
  options: OptimizeOptions
  out: string | null
  unconsumed: string[]
} {
  let out: string | null = null
  const unconsumed: string[] = []
  let texture: NonNullable<OptimizeOptions['texture']> = 'webp'
  let geometry: NonNullable<OptimizeOptions['geometry']> = 'none'
  let maxTextureSize = DEFAULT_MAX_TEXTURE
  let textureQuality = DEFAULT_TEXTURE_QUALITY
  let artworkTextureQuality = DEFAULT_ARTWORK_TEXTURE_QUALITY
  let artworkMaxTextureSize = DEFAULT_ARTWORK_MAX_TEXTURE
  // Solid fabric is the safe default for apparel; sheer garments opt out.
  let opaque = true
  // `boolean | undefined`, not `boolean`: exactOptionalPropertyTypes is on and this
  // object is built from parsed args then passed through unconditionally — the same
  // shape that made the four simplify* fields need it.
  let normalizePbrOption: boolean | undefined
  let simplify: number | undefined
  let simplifyError: number | undefined
  let simplifyUvWeight: number | undefined
  let decimateArtwork = false
  let uvRemap = true
  let simplifyNormalWeight: number | undefined
  let stitch: number | undefined
  let stitchError: number | undefined
  let dataMaxTextureSize: number | undefined
  let cutoutMaxTextureSize: number | undefined
  let normalScale: number | undefined

  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!
    if (arg === '--out') out = rest[++i] ?? null
    else if (arg === '--no-webp' || arg === '--no-textures') texture = 'none'
    else if (arg === '--webp') texture = 'webp'
    else if (arg === '--ktx2') texture = 'ktx2'
    else if (arg === '--draco') geometry = 'draco'
    else if (arg === '--meshopt') geometry = 'meshopt'
    else if (arg === '--max-texture') maxTextureSize = finiteNumber(rest[++i], '--max-texture')
    else if (arg === '--quality') textureQuality = finiteNumber(rest[++i], '--quality')
    else if (arg === '--artwork-quality')
      artworkTextureQuality = finiteNumber(rest[++i], '--artwork-quality')
    else if (arg === '--artwork-max-texture')
      artworkMaxTextureSize = finiteNumber(rest[++i], '--artwork-max-texture')
    else if (arg === '--simplify') simplify = finiteNumber(rest[++i], '--simplify')
    else if (arg === '--simplify-error') simplifyError = finiteNumber(rest[++i], '--simplify-error')
    else if (arg === '--uv-weight') simplifyUvWeight = finiteNumber(rest[++i], '--uv-weight')
    else if (arg === '--normal-weight')
      simplifyNormalWeight = finiteNumber(rest[++i], '--normal-weight')
    else if (arg === '--stitch') stitch = finiteNumber(rest[++i], '--stitch')
    else if (arg === '--stitch-error') stitchError = finiteNumber(rest[++i], '--stitch-error')
    else if (arg === '--data-max-texture')
      dataMaxTextureSize = finiteNumber(rest[++i], '--data-max-texture')
    else if (arg === '--cutout-max-texture')
      cutoutMaxTextureSize = finiteNumber(rest[++i], '--cutout-max-texture')
    else if (arg === '--normal-scale') {
      normalScale = finiteNumber(rest[++i], '--normal-scale')
      // Only ever weaker: nothing above 1 was measured, and a stronger bump flickers more.
      if (!(normalScale > 0 && normalScale <= 1))
        throw new Error(`--normal-scale must be above 0 and at most 1 (got ${normalScale}).`)
    } else if (arg === '--opaque') opaque = true
    else if (arg === '--no-opaque' || arg === '--keep-transparency') opaque = false
    else if (arg === '--no-pbr-normalize') normalizePbrOption = false
    else if (arg === '--decimate-artwork') decimateArtwork = true
    else if (arg === '--no-uv-remap') uvRemap = false
    else unconsumed.push(arg)
  }

  return {
    out,
    unconsumed,
    options: {
      texture,
      geometry,
      maxTextureSize,
      textureQuality,
      artworkTextureQuality,
      artworkMaxTextureSize,
      opaque,
      normalizePbr: normalizePbrOption,
      simplify,
      simplifyError,
      simplifyUvWeight,
      ...(decimateArtwork ? { decimateArtwork: true } : {}),
      ...(uvRemap ? {} : { uvRemap: false }),
      simplifyNormalWeight,
      stitch,
      stitchError,
      dataMaxTextureSize,
      cutoutMaxTextureSize,
      normalScale,
    },
  }
}
