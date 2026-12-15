/**
 * First-party telemetry client. Consumes the viewer's `run:analytics` /
 * `run:diagnostic` DOM-event seam plus window errors, batches them, and ships
 * them to the CMS `POST /api/public/events` endpoint with `navigator.sendBeacon`
 * (a `text/plain` body keeps it a CORS simple request — no preflight).
 *
 * Privacy & safety:
 * - No IP or personal data is ever sent; only the named event + product/variant,
 *   and, on a `web_vitals` report only, its page-speed numbers (audit PF-05b; INP joined on
 *   2026-10-02, visual audit VA-14).
 * - Analytics events respect Do-Not-Track; operational diagnostics/errors do not.
 * - Never runs under automation (Playwright) so e2e stays clean and offline.
 * - Client errors are capped and de-duplicated per session.
 */
import { RESIZE_OBSERVER_NOTICE } from './harmlessErrors'

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'https://cms.wear-run.help').replace(
  /\/$/,
  '',
)
const ENDPOINT = `${API_BASE}/api/public/events`

const MAX_ERRORS = 5
const FLUSH_AT = 10
const FLUSH_MS = 10_000
/** Matches LIMITS.message in apps/cms/src/endpoints/events.ts. */
const MAX_DIAGNOSTIC_MESSAGE = 500
const DIAGNOSTIC_LEAD_KEYS = ['reason', 'module', 'available'] as const
const DIAGNOSTIC_OMITTED_KEYS = new Set(['kind', 'product', 'variant'])

interface QueuedEvent {
  type: 'analytics' | 'diagnostic' | 'error'
  event: string
  product?: string
  variant?: string
  placement?: string
  message?: string
  /** Page-speed numbers, on a `web_vitals` report only (audit PF-05b; `inpMs` since VA-14). */
  lcpMs?: number
  cls?: number
  inpMs?: number
  /** 3D model load timing and size, on a `model_loaded` event only. */
  durationMs?: number
  bytes?: number
}

let queue: QueuedEvent[] = []
let flushTimer: ReturnType<typeof setTimeout> | null = null
let errorCount = 0
const seenErrors = new Set<string>()
let started = false

function doNotTrack(): boolean {
  const dnt = navigator.doNotTrack ?? (window as Window & { doNotTrack?: string }).doNotTrack
  return dnt === '1' || dnt === 'yes'
}

/**
 * A page-speed number the way the CMS stores it (audit PF-05b, 2026-09-17).
 *
 * webVitals.ts hands its two metrics over as STRINGS (every `run:analytics` detail is a
 * `Record<string, string>`), and until 2026-09-17 `onAnalytics` forwarded neither, so
 * both were dropped on every visit. The CMS keeps only JSON numbers
 * (apps/cms/src/endpoints/events.ts), so convert here and send nothing for a value that
 * is not one. The blank check matters: `Number('')` is 0, a perfect score nobody earned.
 */
function metric(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === '') return undefined
  const number = Number(value)
  return Number.isFinite(number) ? number : undefined
}

function vitalsOf(detail: Record<string, string>): Pick<QueuedEvent, 'lcpMs' | 'cls' | 'inpMs'> {
  // `inpMs` is absent from a report whose browser does not list the `event` entry type, or whose
  // visit had no tap; `metric()` leaves it undefined and JSON.stringify then omits it, so the row
  // stores nothing for it, never a 0 that reads as a perfect score (VA-14).
  return { lcpMs: metric(detail.lcpMs), cls: metric(detail.cls), inpMs: metric(detail.inpMs) }
}

function modelTimingOf(detail: Record<string, string>): Pick<QueuedEvent, 'durationMs' | 'bytes'> {
  // `bytes` is omitted when the response had no content-length header; `metric()` leaves missing,
  // blank, or non-finite strings undefined so JSON.stringify omits them rather than sending 0.
  return { durationMs: metric(detail.durationMs), bytes: metric(detail.bytes) }
}

/**
 * Serialize a `run:diagnostic` detail into a single CMS `message` string within 500 characters.
 * Keeps `reason ?? module ?? available` as the lead text when non-empty and appends every other
 * non-empty key beyond `kind`, `product`, and `variant` in deterministic sorted `key=value` order.
 */
function formatDiagnosticMessage(detail: Record<string, string>): string | undefined {
  let leadKey: string | null = null
  let leadValue: string | undefined
  for (const key of DIAGNOSTIC_LEAD_KEYS) {
    const value = detail[key]
    if (value !== undefined && value.trim() !== '') {
      leadKey = key
      leadValue = value
      break
    }
  }
  const extras: string[] = []
  for (const key of Object.keys(detail).sort()) {
    if (DIAGNOSTIC_OMITTED_KEYS.has(key) || key === leadKey) continue
    const value = detail[key]
    if (value === undefined || value.trim() === '') continue
    extras.push(`${key}=${value}`)
  }
  if (leadValue === undefined && extras.length === 0) return undefined
  const combined = leadValue !== undefined ? [leadValue, ...extras].join('; ') : extras.join('; ')
  return combined.slice(0, MAX_DIAGNOSTIC_MESSAGE)
}

function flush(): void {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (queue.length === 0) return
  const batch = queue
  queue = []
  const body = JSON.stringify(batch)
  try {
    const blob = new Blob([body], { type: 'text/plain' })
    if (navigator.sendBeacon?.(ENDPOINT, blob)) return
  } catch {
    // fall through to fetch
  }
  // Fallback for browsers without a working sendBeacon; keepalive lets it
  // complete even as the page unloads.
  void fetch(ENDPOINT, {
    method: 'POST',
    body,
    keepalive: true,
    headers: { 'content-type': 'text/plain' },
  }).catch(() => {})
}

function enqueue(item: QueuedEvent): void {
  queue.push(item)
  /**
   * I2 (2026-09-23): a page-speed report is only ever emitted once, at the end of
   * the visit (webVitals.ts's `visibilitychange`/`pagehide` reporter) — there is no
   * second chance to send it. `initTelemetry()`'s OWN `visibilitychange` flush
   * (below) runs on the same event, but it flushes whatever is ALREADY queued, and
   * this item was not queued yet when that ran — it only exists because the report
   * just fired. Left to the ordinary FLUSH_AT/FLUSH_MS path, it would ride the
   * 10-second timer, and a hidden page's timers may be throttled or never run
   * again at all: an iPhone suspends Safari the moment the screen locks or another
   * app comes forward, which is the commonest way a QR visit ends. So flush THIS
   * enqueue immediately whenever the item is the report itself, or whenever the
   * page is already hidden by the time anything is queued — never wait on a timer
   * that a hidden page may not get to run.
   *
   * Do NOT "fix" this by reordering initTelemetry()/initWebVitals() in main.tsx
   * instead: that only works as long as nobody reorders them again, and does not
   * even close the pagehide-only gap (a `pagehide` with no preceding
   * `visibilitychange` never touches telemetry's own hide-flush at all).
   */
  if (item.event === 'web_vitals' || document.visibilityState === 'hidden') {
    flush()
    return
  }
  if (queue.length >= FLUSH_AT) {
    flush()
    return
  }
  if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS)
}

const recordError = (message: string) => {
  // Before the cap, so it never spends one of the five (harmlessErrors.ts).
  if (RESIZE_OBSERVER_NOTICE.test(message)) return
  if (errorCount >= MAX_ERRORS) return
  const key = message.slice(0, 100)
  if (seenErrors.has(key)) return
  seenErrors.add(key)
  errorCount += 1
  enqueue({ type: 'error', event: 'client_error', message })
}

/**
 * Wire the analytics/diagnostic/error seams to the batching queue. Idempotent.
 * Returns a teardown function that removes every listener and resets state
 * (used by tests; the app calls this once and never tears it down).
 */
export function initTelemetry(): () => void {
  const noop = () => {}
  if (started || typeof window === 'undefined' || typeof document === 'undefined') return noop
  // Never send under automation (Playwright/headless) — keeps e2e offline.
  if (navigator.webdriver) return noop
  // No endpoint configured → nothing to send.
  if (!API_BASE) return noop
  started = true

  const onAnalytics = (event: Event) => {
    if (doNotTrack()) return // analytics honours Do-Not-Track
    const detail = (event as CustomEvent<Record<string, string>>).detail ?? {}
    const { event: name, product, variant, placement } = detail
    if (!name) return
    enqueue({
      type: 'analytics',
      event: name,
      product,
      variant,
      placement,
      // Only page-speed reports and 3D model loads carry numbers; every other event is sent as before.
      ...(name === 'web_vitals' ? vitalsOf(detail) : {}),
      ...(name === 'model_loaded' ? modelTimingOf(detail) : {}),
    })
  }
  const onDiagnostic = (event: Event) => {
    const detail = (event as CustomEvent<Record<string, string>>).detail ?? {}
    const { kind, product, variant } = detail
    // Operational, not tracking — sent regardless of Do-Not-Track.
    enqueue({
      type: 'diagnostic',
      event: kind ?? 'diagnostic',
      product,
      variant,
      message: formatDiagnosticMessage(detail),
    })
  }
  const onError = (event: ErrorEvent) =>
    recordError(event.message || String(event.error ?? 'error'))
  const onRejection = (event: PromiseRejectionEvent) =>
    recordError(String(event.reason ?? 'unhandledrejection'))
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') flush()
  }

  document.addEventListener('run:analytics', onAnalytics)
  document.addEventListener('run:diagnostic', onDiagnostic)
  window.addEventListener('error', onError)
  window.addEventListener('unhandledrejection', onRejection)
  document.addEventListener('visibilitychange', onVisibility)
  window.addEventListener('pagehide', flush)

  return () => {
    document.removeEventListener('run:analytics', onAnalytics)
    document.removeEventListener('run:diagnostic', onDiagnostic)
    window.removeEventListener('error', onError)
    window.removeEventListener('unhandledrejection', onRejection)
    document.removeEventListener('visibilitychange', onVisibility)
    window.removeEventListener('pagehide', flush)
    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = null
    }
    queue = []
    errorCount = 0
    seenErrors.clear()
    started = false
  }
}
