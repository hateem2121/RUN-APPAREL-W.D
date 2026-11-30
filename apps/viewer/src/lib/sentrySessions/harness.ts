import * as Sentry from '@sentry/browser'

/**
 * Runs the REAL Sentry SDK with a transport that records each envelope's item types instead of
 * sending them (audit WEB-13, 29 Nov 2026). `initErrorTracking.test.ts` mocks the SDK and can read
 * the options back, but cannot see what the SDK then SENDS — and the per-visit `session` came from
 * a default integration that no option named.
 *
 * ⚠️ ONE `Sentry.init` PER TEST FILE. The SDK sets each integration up once per process
 * (`setupOnce`), so a second init in the same file never starts a session, whatever its options —
 * measured 30 Nov: with the fix removed, a second-in-file "clean visit" still read clean. Vitest
 * runs each file in its own module graph, so each file gets a first init.
 */

export const DSN = 'https://public@o0.ingest.us.sentry.io/0'

/**
 * Production always has one (CI sets VITE_SENTRY_RELEASE to the deploy commit), and the SDK
 * tracks no session without a release: measured 30 Nov, the control received no session with
 * `release` unset, so a harness without one proves nothing.
 */
export const RELEASE = 'test-release'

/** Records each envelope's item types in `sent`, and each whole envelope in `bodies` if given. */
export function recordingTransport(sent: string[], bodies: string[] = []) {
  return (options: Parameters<typeof Sentry.makeFetchTransport>[0]) =>
    Sentry.createTransport(options, async (request) => {
      const body =
        typeof request.body === 'string' ? request.body : new TextDecoder().decode(request.body)
      bodies.push(body)
      // An envelope is newline-separated JSON: a header, then a header and a payload per item.
      for (const line of body.split('\n')) {
        try {
          const parsed = JSON.parse(line) as { type?: unknown }
          if (typeof parsed.type === 'string') sent.push(parsed.type)
        } catch {
          // A payload that is not JSON; only item headers matter here.
        }
      }
      return { statusCode: 200 }
    })
}

/** What makes the SDK send a page-view session: the page being hidden (or going idle). */
export async function letTheVisitEnd(): Promise<void> {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('pagehide'))
  await new Promise((resolve) => setTimeout(resolve, 200))
  await Sentry.flush(2000)
}
