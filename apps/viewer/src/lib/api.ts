import { type ViewerApiResponse, viewerApiPath } from '@run-apparel/shared'

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'https://cms.wear-run.help').replace(
  /\/$/,
  '',
)

/**
 * How long to wait for the payload before giving up on one attempt.
 *
 * ⚠️ THERE WAS NO TIMEOUT AT ALL UNTIL 2026-09-04, AND THE FAILURE MODE WAS SILENT.
 * `App.tsx` holds `{ kind: 'loading' }` until this resolves, and while it does the
 * whole document sits under `aria-hidden="true"` behind the preloader. So a CMS
 * that was *slow* rather than *down* — a stalled mobile connection, a dropped
 * TCP handshake — left the visitor on a loading screen forever, and left a screen
 * reader on a page reporting itself as empty. There was no upper bound of any kind.
 *
 * 8000ms is not a guess, and it is not arbitrary:
 *   - the slowest CMS response ever recorded in this repo is 2.27s
 *     (`worker/index.ts`, measured 2026-08-08; re-measured 0.56-0.72s across all
 *     11 products on 2026-09-04), so this is ~3.5x the worst observed and will not
 *     fire on a merely-slow-but-working request;
 *   - it is the SAME number as `CMS_TIMEOUT_MS` in `apps/viewer/worker/index.ts`,
 *     deliberately, so the crawler path and the visitor path cannot drift apart.
 *     The constant is duplicated rather than imported because `src/` and `worker/`
 *     are separate bundles with a lint-enforced boundary; this comment is the link.
 */
const REQUEST_TIMEOUT_MS = 8000

/**
 * Transport failures (timeout, offline, DNS, CORS) get exactly one retry: the common mobile
 * case is a single dropped connection, and every extra attempt is another `REQUEST_TIMEOUT_MS`
 * the visitor spends watching the preloader. A server that never answers still ends at 16 s
 * (RO-04, api.test.ts).
 *
 * A 404 is still never retried: it is a legitimate, meaningful answer here (unknown
 * product), and retrying it would delay the "reference unavailable" screen for no
 * reason. Nor is any other 4xx: the request itself is wrong, and asking again cannot fix it.
 */
const TRANSPORT_RETRY_ATTEMPTS = 1

/**
 * Stepped delays for HTTP 5xx retries: 3 retries across 13.0–14.5 s (2 s, 4 s, 7 s plus up to
 * 0.5 s jitter each).
 *
 * ⚠️ SPLIT FROM TRANSPORT RETRIES (2026-12-15, Sentry CMS-E). D1 database exports lock reads
 * for ~11 s (`docs/BACKUP-RESTORE.md`), returning fast HTTP 500s. One 2 s retry landed inside
 * the same export lock, so cold-isolate QR scans hit the error screen. Three stepped retries
 * span the 11 s window without extending the 16 s hung-connection ceiling above.
 */
export const SERVER_RETRY_DELAYS_MS = [2000, 4000, 7000] as const
export const SERVER_RETRY_JITTER_MS = 500

function abortReason(signal: AbortSignal, fallback?: unknown): unknown {
  if (signal.reason !== undefined) return signal.reason
  if (fallback !== undefined) return fallback
  return new DOMException('The operation was aborted.', 'AbortError')
}

function combineSignals(
  timeoutSignal: AbortSignal | undefined,
  callerSignal: AbortSignal | undefined,
): { signal: AbortSignal | undefined; cleanup: () => void } {
  if (!callerSignal) return { signal: timeoutSignal, cleanup: () => {} }
  if (!timeoutSignal) return { signal: callerSignal, cleanup: () => {} }
  if (typeof AbortSignal.any === 'function') {
    return { signal: AbortSignal.any([timeoutSignal, callerSignal]), cleanup: () => {} }
  }
  const controller = new AbortController()
  const forward = (source: AbortSignal) => () => {
    if (!controller.signal.aborted) controller.abort(abortReason(source))
  }
  const onTimeout = forward(timeoutSignal)
  const onCaller = forward(callerSignal)
  if (timeoutSignal.aborted) {
    onTimeout()
  } else if (callerSignal.aborted) {
    onCaller()
  } else {
    timeoutSignal.addEventListener('abort', onTimeout, { once: true })
    callerSignal.addEventListener('abort', onCaller, { once: true })
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      timeoutSignal.removeEventListener('abort', onTimeout)
      callerSignal.removeEventListener('abort', onCaller)
    },
  }
}

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortReason(signal))
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(abortReason(signal!))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })

/**
 * Why the payload could not be fetched — and it matters because the viewer used to
 * answer all three with the same sentence.
 *
 * Audit FA-P-05/FA-P-06, measured on the live site: with the API forced to 500,
 * and again with the device offline, a buyer holding the garment was told
 * "THIS REFERENCE IS NO LONGER LIVE — the QR code you scanned points to a garment
 * we no longer show here". That is the correct copy for exactly one case, a 404,
 * and it is a lie in the other two: nothing has been retired, and there was no way
 * to try again.
 *
 *   offline  the device says it has no network (`navigator.onLine === false`)
 *   network  the request never got an answer — DNS, TLS, CORS, our own 8s timeout
 *   server   an answer arrived and it was not one we can use (5xx)
 *
 * `offline` is split from `network` because it is the only one whose cause the
 * VISITOR can see and act on, and because the service worker makes it reachable:
 * the shell is precached, so the page loads perfectly and only the payload is
 * missing. A factory floor with no signal is a real place this product is opened.
 */
export type ViewerFetchFailure = 'offline' | 'network' | 'server'

export class ViewerFetchError extends Error {
  readonly kind: ViewerFetchFailure

  constructor(kind: ViewerFetchFailure, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ViewerFetchError'
    this.kind = kind
  }
}

/**
 * ⚠️ READ AT THE MOMENT OF FAILURE, never cached. `navigator.onLine` is false only
 * when the OS is certain there is no network; it is true on a captive portal and on
 * a connection that drops mid-request, which is why a `true` here means "we do not
 * know" and falls through to `network` rather than to a confident claim.
 * `typeof navigator` is guarded for the unit run, where the module is imported
 * outside a document.
 */
function transportKind(): ViewerFetchFailure {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'network'
}

/**
 * Fetch the published viewer payload.
 *
 * `colourSlug: null` is "/n001" — no colour named. The segment is dropped rather
 * than sent empty or stringified: `/n001/null` and `/n001/` are both read by the
 * API as a mangled colour and 404, which is the bug this path exists to fix.
 *
 * ⚠️ THE FIRST CALL IS USUALLY ANSWERED BY A PRELOAD (2026-09-27). The Worker sends
 * `Link: <this url>; rel=preload; as=fetch; crossorigin` with the page, so the request is
 * already under way before this code runs (`worker/apiPreload.ts`). The browser reuses it
 * only if this `fetch` matches it: same URL (hence the shared `viewerApiPath`), CORS mode
 * and default credentials. Do not add `credentials`, `mode` or `cache` options here without
 * re-running `e2e/apiPreload.spec.ts`, which counts the requests on every engine.
 */
export async function fetchViewerData(
  productSlug: string,
  colourSlug: string | null,
  signal?: AbortSignal,
): Promise<ViewerApiResponse> {
  if (signal?.aborted) throw abortReason(signal)
  const url = `${API_BASE}${viewerApiPath(productSlug, colourSlug)}`

  let lastError: unknown
  let transportRetries = 0
  let serverRetries = 0
  while (true) {
    if (signal?.aborted) throw abortReason(signal)
    // AbortSignal.timeout is supported by every browser that can run WebGL 2
    // here; guarded anyway because jsdom in the unit suite has shipped without
    // it, and an undefined `signal` is simply "no timeout" rather than a throw.
    const { signal: requestSignal, cleanup } = combineSignals(
      AbortSignal.timeout?.(REQUEST_TIMEOUT_MS),
      signal,
    )
    let res: Response
    try {
      res = await fetch(url, {
        headers: { accept: 'application/json' },
        signal: requestSignal,
      })
    } catch (error) {
      if (signal?.aborted) throw abortReason(signal, error)
      // Timeout, offline, DNS, CORS preflight failure — no response exists.
      lastError = error
      if (transportRetries < TRANSPORT_RETRY_ATTEMPTS) {
        transportRetries += 1
        continue
      }
      break
    } finally {
      cleanup()
    }
    if (signal?.aborted) {
      void res.body?.cancel().catch(() => {})
      throw abortReason(signal)
    }
    if (res.status >= 500 && serverRetries < SERVER_RETRY_DELAYS_MS.length) {
      // The failed answer's body is never read; release it rather than hold the connection.
      void res.body?.cancel().catch(() => {})
      const delay = SERVER_RETRY_DELAYS_MS[serverRetries]!
      serverRetries += 1
      await pause(delay + Math.random() * SERVER_RETRY_JITTER_MS, signal)
      continue
    }
    if (!res.ok && res.status !== 404) {
      throw new ViewerFetchError('server', `Viewer API responded ${res.status}`)
    }
    const payload = (await res.json()) as ViewerApiResponse
    if (signal?.aborted) throw abortReason(signal)
    return payload
  }
  // The message keeps the underlying error's text — it is what reaches the
  // diagnostic beacon, and "TimeoutError: signal timed out" and "Failed to fetch"
  // are different enough to be worth telling apart in Sentry. The KIND is what the
  // visitor sees, and it deliberately carries less detail than this.
  throw new ViewerFetchError(
    transportKind(),
    lastError instanceof Error ? lastError.message : `Viewer API unreachable: ${String(lastError)}`,
    { cause: lastError },
  )
}
