import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  REGISTRATION_FALLBACK_MS,
  registerServiceWorker,
  SERVICE_WORKER_URL,
} from './registerServiceWorker'

function harness(overrides: { register?: () => Promise<unknown> } = {}) {
  const register = overrides.register ?? vi.fn(() => Promise.resolve({}))
  const windowListeners: Record<string, (() => void)[]> = {}
  const documentListeners: Record<string, ((event: Event) => void)[]> = {}
  const windowLike = {
    addEventListener: (type: string, listener: () => void) => {
      const forType = windowListeners[type] ?? []
      forType.push(listener)
      windowListeners[type] = forType
    },
  } as unknown as Window
  const documentLike = {
    addEventListener: (type: string, listener: (event: Event) => void) => {
      const forType = documentListeners[type] ?? []
      forType.push(listener)
      documentListeners[type] = forType
    },
    removeEventListener: (type: string, listener: (event: Event) => void) => {
      const forType = documentListeners[type]
      if (!forType) return
      documentListeners[type] = forType.filter((fn) => fn !== listener)
    },
  } as unknown as Document
  const fireAnalytics = (eventName: string) => {
    const event = { detail: { event: eventName } } as unknown as Event
    for (const listener of [...(documentListeners['run:analytics'] ?? [])]) listener(event)
  }
  return {
    register,
    windowLike,
    documentLike,
    navigatorLike: { serviceWorker: { register } } as unknown as Navigator,
    fireLoad: () => {
      for (const listener of windowListeners.load ?? []) listener()
    },
    fireAnalytics,
    fireModelLoaded: () => fireAnalytics('model_loaded'),
    analyticsListenerCount: () => (documentListeners['run:analytics'] ?? []).length,
  }
}

describe('registerServiceWorker', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('defers /sw.js registration until both load and model_loaded have fired', () => {
    const h = harness()
    const attempted = registerServiceWorker({
      production: true,
      navigatorLike: h.navigatorLike,
      windowLike: h.windowLike,
      documentLike: h.documentLike,
    })
    expect(attempted).toBe(true)
    expect(h.analyticsListenerCount()).toBe(1)
    // NOT before load — registration competes for the connection the shell is on.
    expect(h.register).not.toHaveBeenCalled()
    h.fireLoad()
    // Still deferred while the 3D model is transferring.
    expect(h.register).not.toHaveBeenCalled()
    // Unrelated analytics events must not trigger registration.
    h.fireAnalytics('colour_switch')
    expect(h.register).not.toHaveBeenCalled()
    h.fireModelLoaded()
    expect(h.register).toHaveBeenCalledTimes(1)
    expect(h.register).toHaveBeenCalledWith(SERVICE_WORKER_URL, undefined)
    // Listener and fallback timer are cleaned up after the first registration.
    expect(h.analyticsListenerCount()).toBe(0)
    vi.advanceTimersByTime(REGISTRATION_FALLBACK_MS * 2)
    h.fireModelLoaded()
    expect(h.register).toHaveBeenCalledTimes(1)
  })

  it('registers immediately on load when model_loaded fired before load', () => {
    const h = harness()
    registerServiceWorker({
      production: true,
      navigatorLike: h.navigatorLike,
      windowLike: h.windowLike,
      documentLike: h.documentLike,
    })
    h.fireModelLoaded()
    // Still waits for window.load.
    expect(h.register).not.toHaveBeenCalled()
    h.fireLoad()
    // Runs immediately on load without waiting for the fallback timer.
    expect(h.register).toHaveBeenCalledTimes(1)
    expect(h.register).toHaveBeenCalledWith(SERVICE_WORKER_URL, undefined)
    expect(h.analyticsListenerCount()).toBe(0)
    vi.advanceTimersByTime(REGISTRATION_FALLBACK_MS * 2)
    expect(h.register).toHaveBeenCalledTimes(1)
  })

  it('registers once on the fallback timer when model_loaded never fires', () => {
    const h = harness()
    registerServiceWorker({
      production: true,
      navigatorLike: h.navigatorLike,
      windowLike: h.windowLike,
      documentLike: h.documentLike,
    })
    h.fireLoad()
    vi.advanceTimersByTime(REGISTRATION_FALLBACK_MS - 1)
    expect(h.register).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(h.register).toHaveBeenCalledTimes(1)
    expect(h.register).toHaveBeenCalledWith(SERVICE_WORKER_URL, undefined)
    expect(h.analyticsListenerCount()).toBe(0)
    // A late model_loaded after the fallback must not register a second time.
    h.fireModelLoaded()
    expect(h.register).toHaveBeenCalledTimes(1)
  })

  // On wear-run.com the viewer shares its host with the website (2026-09-28). Its
  // worker must look after the garment folder only: with the default scope it would
  // sit in front of every website page and answer them offline with a garment shell.
  it('limits itself to the /products folder on the website', () => {
    const h = harness()
    registerServiceWorker({
      production: true,
      navigatorLike: h.navigatorLike,
      windowLike: h.windowLike,
      documentLike: h.documentLike,
      pathname: '/products/n001/wine',
    })
    h.fireLoad()
    h.fireModelLoaded()
    expect(h.register).toHaveBeenCalledWith(SERVICE_WORKER_URL, { scope: '/products/' })
  })

  /**
   * ⚠️ The dev guard is not tidiness.
   *
   * The emitting plugin is `apply: 'build'`, so `dev` produces no `sw.js`. Vite's
   * SPA fallback would answer that request with `index.html`, and a browser refuses
   * to install a worker served as `text/html` — so every dev page load would carry a
   * registration error in the console. Permanent console noise is how a real error
   * stops being noticed.
   */
  it('does nothing in development, where no sw.js is emitted at all', () => {
    const h = harness()
    expect(
      registerServiceWorker({
        production: false,
        navigatorLike: h.navigatorLike,
        windowLike: h.windowLike,
        documentLike: h.documentLike,
      }),
    ).toBe(false)
    h.fireLoad()
    h.fireModelLoaded()
    vi.advanceTimersByTime(REGISTRATION_FALLBACK_MS)
    expect(h.register).not.toHaveBeenCalled()
    expect(h.analyticsListenerCount()).toBe(0)
  })

  it('does nothing where the API is absent — an old engine, or an insecure origin', () => {
    const h = harness()
    expect(
      registerServiceWorker({
        production: true,
        navigatorLike: {} as Navigator,
        windowLike: h.windowLike,
        documentLike: h.documentLike,
      }),
    ).toBe(false)
    expect(
      registerServiceWorker({
        production: true,
        navigatorLike: null,
        windowLike: h.windowLike,
        documentLike: h.documentLike,
      }),
    ).toBe(false)
  })

  it('does nothing with no window — the module must be safe to import anywhere', () => {
    const h = harness()
    expect(
      registerServiceWorker({
        production: true,
        navigatorLike: h.navigatorLike,
        windowLike: null,
        documentLike: h.documentLike,
      }),
    ).toBe(false)
  })

  /**
   * A rejected registration must not reach the ErrorBoundary.
   *
   * Offline caching is an enhancement. A visitor whose browser refuses the worker —
   * Firefox in a private window does exactly this — must still see the garment, not
   * the branded unavailable screen. An unhandled rejection here would be a total
   * page failure caused by an optional feature.
   */
  it('swallows a rejected registration', async () => {
    vi.useRealTimers()
    const h = harness({ register: vi.fn(() => Promise.reject(new Error('refused'))) })
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    registerServiceWorker({
      production: true,
      navigatorLike: h.navigatorLike,
      windowLike: h.windowLike,
      documentLike: h.documentLike,
    })
    expect(() => {
      h.fireLoad()
      h.fireModelLoaded()
    }).not.toThrow()
    await new Promise((resolve) => setTimeout(resolve, 0))
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })

  /**
   * `register` can hand back NOTHING (Sentry VIEWER-N, 20 Nov 2026).
   *
   * 10 events in 3 seconds on a live garment page: "Cannot read properties of undefined
   * (reading 'catch')", unhandled. The breadcrumb 9 ms earlier read "Service Worker registration
   * blocked by Playwright": an automated browser had swapped `register` for a stand-in that
   * returns no promise, so the `.catch` chained onto it threw. The fixtures above could not show
   * it, because every one of them returns a promise.
   */
  it('does not throw when register returns nothing', () => {
    const h = harness({ register: vi.fn(() => undefined) as unknown as () => Promise<unknown> })
    registerServiceWorker({
      production: true,
      navigatorLike: h.navigatorLike,
      windowLike: h.windowLike,
      documentLike: h.documentLike,
    })
    expect(() => {
      h.fireLoad()
      h.fireModelLoaded()
    }).not.toThrow()
    // The control that the planted stand-in was really used.
    expect(h.register).toHaveBeenCalledTimes(1)
  })

  it('does not throw when register throws at once', () => {
    const h = harness({
      register: vi.fn(() => {
        throw new Error('blocked')
      }),
    })
    registerServiceWorker({
      production: true,
      navigatorLike: h.navigatorLike,
      windowLike: h.windowLike,
      documentLike: h.documentLike,
    })
    expect(() => {
      h.fireLoad()
      h.fireModelLoaded()
    }).not.toThrow()
    expect(h.register).toHaveBeenCalledTimes(1)
  })
})
