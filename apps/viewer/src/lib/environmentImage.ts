/**
 * Which lighting to give `<model-viewer>`: our studio file, or its built-in neutral light.
 *
 * ⚠️ WHY (audit VWR-01, 29 Nov 2026; owner's decision 30 Nov 2026). When the lighting file
 * `/env/studio-soft.hdr` came back as anything but an HDR — a hotel Wi-Fi sign-in page, a
 * content blocker, a dropped connection — model-viewer failed the WHOLE model with
 * `error {type: 'loadfailure'}`, and the buyer lost the turnable garment for want of ambient
 * light. Live once on 29 Nov (Sentry VIEWER-R "THREE.HDRLoader: Read Error: no header found",
 * with VIEWER-Q in the same trace, `/products/kaizen/blue-grey`), and reproduced here by
 * answering the file with an HTML page: `[viewer:model-load-error] {reason: loadfailure}`.
 * The owner chose: keep the model, with neutral lighting.
 *
 * So the file is checked BEFORE model-viewer is given it, and a bad one is never handed over:
 * model-viewer's own `'neutral'` environment (`TextureUtils.js`, generated in the browser, no
 * download) lights the garment instead. Checking first, rather than catching the failure, is
 * what keeps the error out of Sentry as an unhandled rejection: model-viewer calls its
 * environment update without a `catch` (`features/environment.js`), so nothing on the page
 * can handle it once it has started.
 *
 * The request is the one `lib/preload3d.ts` already started (same URL, `crossorigin=anonymous`,
 * a CORS fetch), so the check costs no extra download — and model-viewer is handed THESE bytes, as
 * a `blob:` address, never the file's own address again.
 *
 * ⚠️ WHY A BLOB (measured 30 Nov 2026). The first version gave model-viewer the plain URL once the
 * check passed. The check had consumed the preload, so model-viewer opened a SECOND request for the
 * file, after the model had downloaded: `placeholder-webgl.spec.ts` (LIVE-10, "fetched alongside the
 * model, not after it") failed both attempts, the lighting request starting 7 ms after the model
 * finished. On the live site `/env/` is `max-age=0, must-revalidate` (scripts/csp.mjs), so that is a
 * round trip on the way to the first frame.
 *
 * ⚠️ AND WHY THE `#….hdr` ENDING. model-viewer picks the HDR loader only when the address ends in
 * `.hdr` (`HDR_FILE_RE` in `three-components/TextureUtils.js`); a bare `blob:` address would be read
 * as a JPEG/PNG. A fragment changes nothing about what a fetch returns: measured 30 Nov in Chromium,
 * WebKit and Firefox, `fetch(blobUrl + '#studio-soft.hdr')` answered 200 with the blob's bytes. The
 * address is never revoked: model-viewer reads it again when a lost GPU context is restored
 * (`Renderer.js`, `onWebGLContextRestored`), and it holds 100,649 bytes for the page's life.
 */

/** model-viewer's built-in lighting, generated in the browser (`environment-image="neutral"`). */
export const NEUTRAL_ENVIRONMENT = 'neutral'

/**
 * Every Radiance HDR starts with `#?` (`#?RADIANCE` or `#?RGBE`), carries a `FORMAT=` line
 * (`32-bit_rle_rgbe` or `32-bit_rle_xyze`), ends its header with a blank line, states its
 * dimensions (`-Y <height> +X <width>`), and follows with scanline bytes. Checking only `#?`
 * let truncated responses reach `THREE.HDRLoader` and fail the whole model with an uncaught error.
 */
const HDR_MAGIC = [0x23, 0x3f] // '#', '?'
const HDR_HEADER_SCAN_LIMIT = 4096
const HDR_FORMATS = new Set(['FORMAT=32-bit_rle_rgbe', 'FORMAT=32-bit_rle_xyze'])
const HDR_RESOLUTION_RE = /^-Y\s+[1-9]\d*\s+\+X\s+[1-9]\d*$/

function readAsciiLine(
  bytes: Uint8Array,
  start: number,
  limit: number,
): { line: string; nextOffset: number } | null {
  const end = Math.min(bytes.byteLength, limit)
  for (let i = start; i < end; i++) {
    if (bytes[i] === 0x0a) {
      const lineEnd = i > start && bytes[i - 1] === 0x0d ? i - 1 : i
      let line = ''
      for (let j = start; j < lineEnd; j++) {
        line += String.fromCharCode(bytes[j]!)
      }
      return { line, nextOffset: i + 1 }
    }
  }
  return null
}

function isValidRadianceHdr(bytes: Uint8Array): boolean {
  if (!HDR_MAGIC.every((byte, i) => bytes[i] === byte)) return false
  const magicLine = readAsciiLine(bytes, 0, HDR_HEADER_SCAN_LIMIT)
  if (!magicLine) return false

  let offset = magicLine.nextOffset
  let hasFormat = false
  let foundBlankLine = false
  while (offset < Math.min(bytes.byteLength, HDR_HEADER_SCAN_LIMIT)) {
    const next = readAsciiLine(bytes, offset, HDR_HEADER_SCAN_LIMIT)
    if (!next) return false
    offset = next.nextOffset
    if (next.line === '') {
      foundBlankLine = true
      break
    }
    if (HDR_FORMATS.has(next.line)) hasFormat = true
  }
  if (!foundBlankLine || !hasFormat) return false

  const resolution = readAsciiLine(bytes, offset, HDR_HEADER_SCAN_LIMIT)
  if (!resolution || !HDR_RESOLUTION_RE.test(resolution.line)) return false

  // Require at least one scanline byte after the resolution line.
  return resolution.nextOffset < bytes.byteLength
}

export type EnvironmentChoice =
  | { src: string; failure: null }
  /** `failure` says why, for the diagnostic: `http-404`, `not-hdr`, `timeout` or `network`. */
  | { src: typeof NEUTRAL_ENVIRONMENT; failure: string }

/**
 * How long a lighting file may take before we stop asking and report it. Nothing waits for it: since
 * 15 Dec 2026 the garment opens in neutral light and changes when the file lands (Stage.tsx), so a
 * long limit delays nothing, while a short one leaves the garment too light for the whole visit.
 *
 * ⚠️ 4 s until 24 Dec 2026, reasoned from the file's size alone (100,649 bytes, 2 s at 50,000 B/s).
 * It shares the line with the page's scripts and the model: measured on the live r-sps/sage that day,
 * it took 13.6 s at 50,000 B/s and 400 ms, so slow 3G always lost it. Holding only this file for 6 s
 * left that garment 27% brighter (mean 162.9 against 127-129). 60 s is about 4x the slow-3G time.
 */
export const ENVIRONMENT_TIMEOUT_MS = 60_000

/** An address for bytes already in memory; `URL.createObjectURL` in the browser. */
type ToAddress = (bytes: ArrayBuffer) => string
const blobAddress: ToAddress = (bytes) => URL.createObjectURL(new Blob([bytes]))

/**
 * Module-scoped cache of in-flight and resolved HDR environment choices keyed by URL.
 * Deduplicates concurrent requests and keeps the single validated `blob:` URL alive for
 * the page session (never revoked, because model-viewer re-reads it on `onWebGLContextRestored`).
 * Failed results (`failure !== null`) are evicted so transient network/HTTP errors can recover.
 */
const environmentCache = new Map<string, Promise<EnvironmentChoice>>()

/** Test-only helper to clear the module-level HDR cache between Vitest cases. */
export function resetEnvironmentCacheForTests(): void {
  environmentCache.clear()
}

async function loadEnvironment(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  toAddress: ToAddress,
): Promise<EnvironmentChoice> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    // `same-origin` credentials and CORS mode are what a `crossorigin=anonymous` preload
    // matches; anything else opens a second request (lib/preload3d.ts).
    const response = await fetchFn(url, {
      mode: 'cors',
      credentials: 'same-origin',
      signal: controller.signal,
    })
    if (!response.ok) return { src: NEUTRAL_ENVIRONMENT, failure: `http-${response.status}` }
    const bytes = await response.arrayBuffer()
    const head = new Uint8Array(bytes)
    if (!isValidRadianceHdr(head)) {
      return { src: NEUTRAL_ENVIRONMENT, failure: 'not-hdr' }
    }
    const name = url.split('/').pop() || 'environment.hdr'
    return { src: `${toAddress(bytes)}#${name}`, failure: null }
  } catch {
    return {
      src: NEUTRAL_ENVIRONMENT,
      failure: controller.signal.aborted ? 'timeout' : 'network',
    }
  } finally {
    clearTimeout(timer)
  }
}

export function chooseEnvironment(
  url: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = ENVIRONMENT_TIMEOUT_MS,
  toAddress: ToAddress = blobAddress,
): Promise<EnvironmentChoice> {
  const useCache = fetchFn === fetch && toAddress === blobAddress
  if (useCache) {
    const cached = environmentCache.get(url)
    if (cached) return cached
  }

  const pending = loadEnvironment(url, fetchFn, timeoutMs, toAddress).then((choice) => {
    if (useCache && choice.failure !== null && environmentCache.get(url) === pending) {
      environmentCache.delete(url)
    }
    return choice
  })
  if (useCache) {
    environmentCache.set(url, pending)
  }
  return pending
}
