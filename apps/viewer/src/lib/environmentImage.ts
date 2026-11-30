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
 * Every Radiance HDR starts with `#?` (`#?RADIANCE` or `#?RGBE`): three.js's HDRLoader rejects
 * a file without it with "no header found", which is the live VIEWER-R error.
 */
const HDR_MAGIC = [0x23, 0x3f] // '#', '?'

export type EnvironmentChoice =
  | { src: string; failure: null }
  /** `failure` says why, for the diagnostic: `http-404`, `not-hdr`, `timeout` or `network`. */
  | { src: typeof NEUTRAL_ENVIRONMENT; failure: string }

/**
 * The model waits for this answer, so a lighting file that stops sending must not hold the garment
 * back for ever: past this the model opens in neutral light. The file is 100,649 bytes; at the
 * slow-3G profile the suite throttles to (50,000 B/s, e2e/firstPaint.spec.ts) that is about 2 s.
 */
export const ENVIRONMENT_TIMEOUT_MS = 20_000

/** An address for bytes already in memory; `URL.createObjectURL` in the browser. */
type ToAddress = (bytes: ArrayBuffer) => string
const blobAddress: ToAddress = (bytes) => URL.createObjectURL(new Blob([bytes]))

export async function chooseEnvironment(
  url: string,
  fetchFn: typeof fetch = fetch,
  timeoutMs = ENVIRONMENT_TIMEOUT_MS,
  toAddress: ToAddress = blobAddress,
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
    if (!HDR_MAGIC.every((byte, i) => head[i] === byte)) {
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
