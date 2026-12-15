import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  IGNORED_ERRORS,
  isHttpError,
  isNetworkError,
  isPageUnloading,
  scrub,
  watchPageUnloading,
} from './sentry'
import { initTelemetry } from './telemetry'

/**
 * These assert a PRIVACY guarantee, not a formatting preference.
 *
 * The viewer has no login, no cookie and no form — the enquiry path is a
 * `mailto:` link built client-side — so today there is very little for Sentry to
 * leak. That is a fact about the current code, and `scrub` is what keeps the
 * guarantee true if it changes: the day someone adds a `?ref=` parameter or a
 * filter to the URL, this is the only thing standing between it and a third
 * party. A test that only reflected today's app would not be worth writing.
 */
describe('scrub', () => {
  it('drops the user object entirely', () => {
    const event = scrub({ user: { id: 'u1', email: 'buyer@example.com', ip_address: '1.2.3.4' } })
    expect(event.user).toBeUndefined()
  })

  it('drops cookies, headers and request bodies', () => {
    const event = scrub({
      request: {
        cookies: { session: 'abc' },
        headers: { 'user-agent': 'x', authorization: 'Bearer secret' },
        data: { message: 'typed by a visitor' },
        url: 'https://viewer.wear-run.help/n001/wine',
      },
    })
    const request = event.request as Record<string, unknown>
    expect(request.cookies).toBeUndefined()
    expect(request.headers).toBeUndefined()
    expect(request.data).toBeUndefined()
  })

  it('reduces the URL to origin + pathname, dropping query and fragment', () => {
    const event = scrub({
      request: { url: 'https://viewer.wear-run.help/n001/wine?email=buyer@example.com#token=abc' },
    })
    const request = event.request as Record<string, unknown>
    expect(request.url).toBe('https://viewer.wear-run.help/n001/wine')
    expect(String(request.url)).not.toContain('buyer@example.com')
    expect(String(request.url)).not.toContain('token')
  })

  it('keeps the product and colourway path, which are public QR-tag identifiers', () => {
    const event = scrub({ request: { url: 'https://viewer.wear-run.help/n001/wine' } })
    expect((event.request as Record<string, unknown>).url).toBe(
      'https://viewer.wear-run.help/n001/wine',
    )
  })

  it('drops a URL it cannot parse rather than passing it through unexamined', () => {
    const event = scrub({ request: { url: 'not a url' } })
    expect((event.request as Record<string, unknown>).url).toBeUndefined()
  })

  it('is a no-op on an event with nothing sensitive', () => {
    const event = scrub({ message: 'boom', tags: { product: 'n001' } })
    expect(event.message).toBe('boom')
    expect(event.tags).toEqual({ product: 'n001' })
  })
})

/**
 * These assert a QUOTA guarantee, and they use the REAL strings measured in
 * production on 2026-08-25 rather than invented ones. A synthetic
 * "crawler error" fixture would pass while the actual CefSharp message — which
 * carries a varying id digit — walked straight through, which is the failure
 * mode this repo keeps rediscovering: a test whose fixture cannot exhibit the
 * bug is not a test.
 */
describe('IGNORED_ERRORS', () => {
  const matches = (message: string): boolean =>
    IGNORED_ERRORS.some((p) => (typeof p === 'string' ? message.includes(p) : p.test(message)))

  it('drops the Outlook SafeLinks crawler error, whatever id it carries', () => {
    // Both of these were observed in the same issue, four hours apart.
    expect(matches('Object Not Found Matching Id:3, MethodName:update, ParamCount:4')).toBe(true)
    expect(
      matches(
        'Non-Error promise rejection captured with value: Object Not Found Matching Id:2, MethodName:update, ParamCount:4',
      ),
    ).toBe(true)
  })

  it('drops errors injected by browser extensions', () => {
    expect(matches('chrome-extension://abcdef/content.js failed')).toBe(true)
    expect(matches('ResizeObserver loop completed with undelivered notifications.')).toBe(true)
  })

  it('drops both spellings of the harmless ResizeObserver notice (2026-10-22)', () => {
    expect(matches('ResizeObserver loop limit exceeded')).toBe(true)
    expect(matches('Uncaught ResizeObserver loop limit exceeded')).toBe(true)
    // Negative control: a message that merely mentions it later is not the notice.
    expect(matches('TypeError: x. See also ResizeObserver loop')).toBe(false)
  })

  it('does NOT drop a real application error (negative control)', () => {
    // If this ever goes true the filter has started eating the signal it exists
    // to protect.
    expect(matches('TypeError: Cannot read properties of null (reading modelViewer)')).toBe(false)
    expect(matches('TypeError: Failed to fetch')).toBe(false)
  })
})

describe('isNetworkError', () => {
  it('recognises a fetch failure from the exception value', () => {
    expect(
      isNetworkError({ exception: { values: [{ value: 'TypeError: Failed to fetch' }] } }),
    ).toBe(true)
  })

  it("recognises the Safari and Firefox spellings, not just Chrome's", () => {
    // Same fault, three engines, three strings — the reason this is a regex.
    expect(isNetworkError({ message: 'Load failed' })).toBe(true)
    expect(isNetworkError({ message: 'NetworkError when attempting to fetch resource.' })).toBe(
      true,
    )
  })

  it('does NOT classify a code fault as a network error (negative control)', () => {
    // The other half must keep reporting, but NOT for the reason this comment gave
    // until 2026-08-26: it claimed a cached 404 on media.wear-run.help "surfaces as a
    // fetch failure". It does not. three.js throws HttpError for any non-200 (see
    // isHttpError below), so a 404 never reaches this predicate at all.
    expect(isNetworkError({ exception: { values: [{ value: 'ReferenceError: x' }] } })).toBe(false)
    expect(isNetworkError({})).toBe(false)
  })
})

describe('isHttpError', () => {
  // The exact template three.js formats, read from
  // node_modules/.pnpm/three@0.183.2/.../three.core.js:44022 rather than imagined:
  //   `fetch for "${response.url}" responded with ${response.status}: ${response.statusText}`
  const loaderError = (status: number, text: string) => ({
    exception: {
      values: [
        {
          type: 'HttpError',
          value: `fetch for "https://media.wear-run.help/rxps/wine.glb" responded with ${status}: ${text}`,
        },
      ],
    },
  })

  it('recognises the error a cached 404 actually produces', () => {
    expect(isHttpError(loaderError(404, 'Not Found'))).toBe(true)
  })

  it('recognises a 403 and a 5xx, which is the rest of an unreachable asset', () => {
    expect(isHttpError(loaderError(403, 'Forbidden'))).toBe(true)
    expect(isHttpError(loaderError(503, 'Service Unavailable'))).toBe(true)
  })

  it('does NOT match a transport failure (negative control)', () => {
    // The whole point of the split: this one never got an HTTP response at all, so
    // there is no status code to reason about and nothing an operator can action.
    expect(isHttpError({ exception: { values: [{ value: 'TypeError: Failed to fetch' }] } })).toBe(
      false,
    )
    expect(isHttpError({})).toBe(false)
  })

  it('is disjoint from isNetworkError on the strings both engines really emit', () => {
    // If these ever overlap, the beforeSend budget would start rate-limiting the
    // actionable half — the exact failure this split exists to prevent.
    const httpish = loaderError(404, 'Not Found')
    const transportish = { exception: { values: [{ value: 'Failed to fetch' }] } }

    expect([isHttpError(httpish), isNetworkError(httpish)]).toEqual([true, false])
    expect([isHttpError(transportish), isNetworkError(transportish)]).toEqual([false, true])
  })
})

/**
 * Safari parks a page in the back/forward cache on `pagehide` and a Back tap restores the SAME
 * document. The flag that drops "Failed to fetch" after a pagehide was never cleared, so after a
 * restore every genuine transport failure was silently dropped (found 2026-10-22).
 */
describe('watchPageUnloading', () => {
  let stop = () => {}
  afterEach(() => stop())

  const show = (persisted: boolean) =>
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted }))

  it('arms on pagehide', () => {
    stop = watchPageUnloading()
    expect(isPageUnloading()).toBe(false)
    window.dispatchEvent(new Event('pagehide'))
    expect(isPageUnloading()).toBe(true)
  })

  it('is cleared when the page comes back from the back/forward cache', () => {
    stop = watchPageUnloading()
    window.dispatchEvent(new Event('pagehide'))
    show(true)
    expect(isPageUnloading()).toBe(false)
  })

  it('stays armed for an ordinary pageshow (negative control: only a restore clears it)', () => {
    stop = watchPageUnloading()
    window.dispatchEvent(new Event('pagehide'))
    show(false)
    expect(isPageUnloading()).toBe(true)
  })

  it('can arm again after a restore', () => {
    stop = watchPageUnloading()
    window.dispatchEvent(new Event('pagehide'))
    show(true)
    window.dispatchEvent(new Event('pagehide'))
    expect(isPageUnloading()).toBe(true)
  })
})

describe('initErrorTracking — dynamic @sentry/browser import rejection', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.doUnmock('@sentry/browser')
    vi.resetModules()
    vi.restoreAllMocks()
  })

  it('catches a rejected @sentry/browser chunk load with no unhandledrejection or client_error beacon', async () => {
    const beacon = vi.fn().mockReturnValue(true)
    Object.defineProperty(navigator, 'sendBeacon', {
      value: beacon,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(navigator, 'webdriver', {
      value: false,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(navigator, 'doNotTrack', {
      value: null,
      configurable: true,
      writable: true,
    })
    const stopTelemetry = initTelemetry()

    const unhandledWindow: Event[] = []
    const onWindowUnhandled = (event: Event) => {
      unhandledWindow.push(event)
    }
    window.addEventListener('unhandledrejection', onWindowUnhandled)

    const unhandledProcess: unknown[] = []
    const onProcessUnhandled = (reason: unknown) => {
      unhandledProcess.push(reason)
    }
    process.on('unhandledRejection', onProcessUnhandled)

    try {
      vi.resetModules()
      vi.stubEnv('VITE_SENTRY_DSN', 'https://public@sentry.example.com/1')
      vi.doMock('@sentry/browser', () => {
        throw new Error('Failed to fetch dynamically imported module: /assets/sentry.js')
      })

      const { initErrorTracking } = await import('./sentry')
      initErrorTracking()

      // Allow the rejected dynamic import promise chain to settle.
      await new Promise((resolve) => setTimeout(resolve, 25))
      window.dispatchEvent(new Event('pagehide'))

      expect(unhandledProcess).toEqual([])
      expect(unhandledWindow).toEqual([])
      expect(beacon).not.toHaveBeenCalled()
    } finally {
      process.off('unhandledRejection', onProcessUnhandled)
      window.removeEventListener('unhandledrejection', onWindowUnhandled)
      stopTelemetry()
    }
  })
})
