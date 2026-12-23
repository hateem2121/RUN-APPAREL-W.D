import { CONSENT_STORAGE_KEY, TRACKERS_STEP_FALLBACK_MS } from '@run-apparel/shared'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'
import { UnavailableState } from './States'

// React's act() requires this global; without it every act call warns and the
// assertions below still pass, which would make the suite quieter than it is honest.
;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Boom(): never {
  throw new Error('kaboom in render')
}

function ChromeBoom(): never {
  throw new Error('header exploded')
}

function Fine() {
  return <p>rendered fine</p>
}

let host: HTMLDivElement
let root: Root
let diagnostics: CustomEvent[]
// Held so afterEach can remove it. Registering in beforeEach without removing
// leaks a listener per test, and because the handler closes over the `diagnostics`
// VARIABLE rather than its value, every stale listener keeps pushing into the
// current array — the third test then saw 3 events for 1 dispatch. Same teardown
// discipline as lib/telemetry.test.ts's `stop()`.
let onDiagnostic: (event: Event) => void
let webdriverDescriptor: PropertyDescriptor | undefined
let gpcDescriptor: PropertyDescriptor | undefined

function setWebdriver(value: boolean) {
  Object.defineProperty(Navigator.prototype, 'webdriver', {
    get: () => value,
    configurable: true,
  })
}

function setGpc(value: boolean) {
  Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', {
    get: () => value,
    configurable: true,
  })
}

function contactEvents() {
  const dataLayer = (window as unknown as { dataLayer?: ArrayLike<unknown>[] }).dataLayer ?? []
  return dataLayer
    .map((entry) => Array.from(entry))
    .filter((args) => args[0] === 'event' && args[1] === 'contact_click')
    .map((args) => args[2])
}

beforeEach(() => {
  localStorage.clear()
  webdriverDescriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'webdriver')
  gpcDescriptor = Object.getOwnPropertyDescriptor(Navigator.prototype, 'globalPrivacyControl')
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  diagnostics = []
  onDiagnostic = (e) => diagnostics.push(e as CustomEvent)
  document.addEventListener('run:diagnostic', onDiagnostic)
  // React logs every caught error to console.error, and componentDidCatch mirrors
  // to console.warn via diagnostic(). Both are intended; silence them so a passing
  // run is not full of red.
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  act(() => root.unmount())
  document.removeEventListener('run:diagnostic', onDiagnostic)
  host.remove()
  for (const meta of document.head.querySelectorAll('meta[name="robots"]')) meta.remove()
  for (const script of [...document.head.querySelectorAll('script')]) script.remove()
  const win = window as unknown as Record<string, unknown>
  delete win.dataLayer
  delete win.gtag
  delete win.posthog
  delete win.fbq
  delete win._fbq
  delete win.trackingFunctions
  delete win.runTrackersStarted
  delete win.runTrackersPending
  delete win.runPostHogQueue
  delete win.runPostHogFlushBound
  localStorage.clear()
  if (webdriverDescriptor) {
    Object.defineProperty(Navigator.prototype, 'webdriver', webdriverDescriptor)
  } else {
    delete (Navigator.prototype as unknown as { webdriver?: boolean }).webdriver
  }
  if (gpcDescriptor) {
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', gpcDescriptor)
  } else {
    delete (Navigator.prototype as unknown as { globalPrivacyControl?: boolean })
      .globalPrivacyControl
  }
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('ErrorBoundary', () => {
  it('renders children untouched when nothing throws', () => {
    act(() => {
      root.render(
        <ErrorBoundary>
          <Fine />
        </ErrorBoundary>,
      )
    })
    expect(host.textContent).toContain('rendered fine')
    expect(diagnostics).toHaveLength(0)
  })

  it('shows the branded fallback instead of a blank page when a child throws', () => {
    act(() => {
      root.render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      )
    })
    // The failure this replaces is an empty <div id="root">.
    expect(host.textContent).not.toBe('')
    expect(host.textContent).toContain('[ PAGE ERROR ]')
  })

  /**
   * THE 8 OCT 2026 SENTENCE. A translated page crashed on HD IMAGE and this boundary drew
   * the 404 screen, so a buyer holding the garment read "This reference is no longer live".
   * A crash says nothing about whether a garment is published. Each half below fails on the
   * code before 2026-10-14, which drew `UnavailableState` here.
   */
  it('tells a buyer the page crashed, never that the garment is gone', () => {
    act(() => {
      root.render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      )
    })

    const heading = host.querySelector('h1')?.textContent ?? ''
    expect(heading).toMatch(/this page ran into a/i)
    expect(host.textContent).toContain('Nothing has been discontinued')
    // The negative half is the point: grammatical, branded, calm and false.
    expect(host.textContent).not.toMatch(/not on our site|has no page here/i)
    expect(host.textContent).not.toContain('REFERENCE UNAVAILABLE')

    // The way out a crash needs, the two contact routes, and the catalog recovery link.
    expect(host.querySelector('button.btn--primary')?.textContent).toBe('Reload Page')
    const links = [...host.querySelectorAll('main a')].map((a) => a.textContent)
    expect(links).toEqual(['Email Us', 'WhatsApp Us', 'See products in 3D'])
    // Not indexed, like the other two failure screens.
    expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex',
    )
    // …and the report still goes out, from the same render as the new screen.
    expect(diagnostics).toHaveLength(1)
    expect((diagnostics[0]!.detail as Record<string, string>).kind).toBe('react-render-error')
  })

  it('leaves the real 404 screen saying the garment is not on our site', () => {
    // The 404 is drawn by App.tsx from the API's answer, not by this boundary, so nothing
    // throws here. The boundary must pass it through untouched; the browser half of this,
    // through App.tsx and a real 404, is e2e/viewer.spec.ts ("unknown product …").
    act(() => {
      root.render(
        <ErrorBoundary>
          <UnavailableState />
        </ErrorBoundary>,
      )
    })

    expect(host.querySelector('h1')?.textContent).toMatch(/this garment is not on our site/i)
    expect(host.textContent).toContain('[ REFERENCE UNAVAILABLE ]')
    expect(host.textContent).not.toContain('[ PAGE ERROR ]')
    expect(diagnostics).toHaveLength(0)
  })

  /**
   * THE LOAD-BEARING ASSERTION.
   *
   * React re-throws an UNCAUGHT render error to `window.onerror`, which
   * lib/telemetry.ts already listens for. A boundary stops that happening, so if
   * this boundary did not report, adding it would REDUCE visibility — trading a
   * white screen for a white screen nobody hears about. This test is what keeps
   * that from regressing silently.
   */
  it('reports through the diagnostic seam, so telemetry still sees the failure', () => {
    act(() => {
      root.render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      )
    })

    expect(diagnostics).toHaveLength(1)
    const detail = diagnostics[0]!.detail as Record<string, string>
    expect(detail.kind).toBe('react-render-error')
    // `reason` specifically: lib/telemetry.ts maps that field onto the Events row's
    // `message`. Renaming it would leave the event firing and the message empty.
    expect(detail.reason).toBe('kaboom in render')
    expect(detail.componentStack).toContain('Boom')
  })

  it('mounts the skip link, shared header, and ContactClicks listener above CrashedState', () => {
    const win = window as unknown as {
      dataLayer?: ArrayLike<unknown>[]
      runTrackersStarted?: boolean
    }
    const previousDataLayer = win.dataLayer
    const previousStarted = win.runTrackersStarted
    win.dataLayer = []
    win.runTrackersStarted = true
    try {
      act(() => {
        root.render(
          <ErrorBoundary>
            <Boom />
          </ErrorBoundary>,
        )
      })

      const skipLink = host.querySelector<HTMLAnchorElement>('a.skip-link')
      expect(skipLink?.getAttribute('href')).toBe('#main-content')
      expect(host.querySelector('main#main-content[tabindex="-1"]')).not.toBeNull()

      const header = host.querySelector('header.notch-shell')
      expect(header).not.toBeNull()
      expect(header?.querySelector('.notch__wordmark')?.textContent?.trim()).toBe('RUN APPAREL')
      expect(header?.querySelector('a[href="https://wear-run.com/products"]')).not.toBeNull()
      expect(header?.querySelector('a[href="https://wear-run.com/contact#inquiry"]')).not.toBeNull()

      // ContactClicks registers a capture-phase click listener on window for `garment-error` taps.
      const mailto = host.querySelector<HTMLAnchorElement>('main a[href^="mailto:"]')
      expect(mailto).not.toBeNull()
      act(() => {
        mailto?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      })
      const contactEvents = (win.dataLayer ?? [])
        .map((entry) => Array.from(entry))
        .filter((args) => args[0] === 'event' && args[1] === 'contact_click')
        .map((args) => args[2])
      expect(contactEvents).toEqual([{ method: 'email', place: 'garment-error' }])
    } finally {
      win.dataLayer = previousDataLayer
      win.runTrackersStarted = previousStarted
    }
  })

  it('keeps CrashedState intact when a fallback chrome child throws', () => {
    act(() => {
      root.render(
        <ErrorBoundary fallbackChrome={<ChromeBoom />}>
          <Boom />
        </ErrorBoundary>,
      )
    })

    // Chrome fell back to null, while CrashedState stayed intact with its recovery actions.
    expect(host.querySelector('header.notch-shell')).toBeNull()
    expect(host.querySelector('h1')?.textContent).toMatch(/this page ran into a/i)
    expect(host.querySelector('button.btn--primary')?.textContent).toBe('Reload Page')
    expect([...host.querySelectorAll('main a')].map((a) => a.textContent)).toEqual([
      'Email Us',
      'WhatsApp Us',
      'See products in 3D',
    ])
    const kinds = diagnostics.map((d) => (d.detail as Record<string, string>).kind)
    expect(kinds).toContain('react-render-error')
    expect(kinds).toContain('fallback-chrome-failed')
  })

  it('boots trackers on contact click and records garment-error when consent was accepted', () => {
    vi.useFakeTimers()
    setWebdriver(false)
    localStorage.setItem(CONSENT_STORAGE_KEY, 'accepted')

    act(() => {
      root.render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      )
    })

    // No "nothing started on mount" check here: since #829 the crash screen carries the
    // ConsentBanner, which starts trackers on load for a visitor who already accepted, as on
    // every other page. What #838 adds is that contact taps here are counted as garment-error.

    const emailLink = host.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')
    const whatsappLink = host.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]')
    expect(emailLink).not.toBeNull()
    expect(whatsappLink).not.toBeNull()

    const preventNav = (e: Event) => e.preventDefault()
    host.addEventListener('click', preventNav)
    emailLink?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    whatsappLink?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    host.removeEventListener('click', preventNav)
    vi.advanceTimersByTime(TRACKERS_STEP_FALLBACK_MS)

    expect(contactEvents()).toEqual([
      { method: 'email', place: 'garment-error' },
      { method: 'whatsapp', place: 'garment-error' },
    ])
  })

  it.each([
    ['unanswered', null, false],
    ['declined', 'declined', false],
    ['GPC without stored acceptance', null, true],
  ] as const)('stays silent on contact click when %s', (_label, storedChoice, gpc) => {
    vi.useFakeTimers()
    setWebdriver(false)
    if (storedChoice) localStorage.setItem(CONSENT_STORAGE_KEY, storedChoice)
    if (gpc) setGpc(true)

    act(() => {
      root.render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      )
    })

    const emailLink = host.querySelector<HTMLAnchorElement>('a[href^="mailto:"]')
    const whatsappLink = host.querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]')
    const preventNav = (e: Event) => e.preventDefault()
    host.addEventListener('click', preventNav)
    emailLink?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    whatsappLink?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    host.removeEventListener('click', preventNav)
    vi.advanceTimersByTime(5_000)

    const win = window as unknown as {
      runTrackersStarted?: boolean
      runTrackersPending?: unknown
    }
    expect(win.runTrackersStarted).toBeUndefined()
    expect(win.runTrackersPending).toBeUndefined()
    expect(contactEvents()).toEqual([])
  })

  it('keeps CrashedState rendered and usable if ContactClicks throws', () => {
    const realAdd = document.addEventListener.bind(document)
    vi.spyOn(document, 'addEventListener').mockImplementation((type, listener, options) => {
      if (type === 'click' && options === true) {
        throw new Error('click listener boom')
      }
      return realAdd(type, listener, options)
    })

    act(() => {
      root.render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      )
    })

    expect(host.querySelector('h1')?.textContent).toMatch(/this page ran into a/i)
    expect(host.querySelector('button.btn--primary')?.textContent).toBe('Reload Page')
    expect([...host.querySelectorAll('a')].map((a) => a.textContent)).toEqual([
      'Email Us',
      'WhatsApp Us',
      'See products in 3D',
    ])
    const kinds = diagnostics.map((d) => (d.detail as Record<string, string>).kind)
    expect(kinds).toContain('react-render-error')
    // Since #829 the whole error chrome sits in FallbackChromeBoundary, which reports this kind.
    expect(kinds).toContain('fallback-chrome-failed')
  })
})
