import { describe, expect, it, vi } from 'vitest'
import {
  ATTRIBUTION_STORAGE_KEY,
  CONSENT_OPEN_EVENT,
  CONSENT_STORAGE_KEY,
  type ConsentStorage,
  POSTHOG_PROJECT_TOKEN,
  type TrackerWindow,
} from './consent.ts'
import {
  type ConsentBannerCard,
  type ConsentBannerDocument,
  type ConsentBannerEvent,
  type ConsentBannerNavigator,
  type ConsentBannerRect,
  type ConsentBannerWindow,
  createConsentBannerController,
  type FocusableElement,
} from './consentBannerController.ts'

function memoryStorage(): ConsentStorage & { readonly kept: Map<string, string> } {
  const kept = new Map<string, string>()
  return {
    kept,
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
    key: (index) => [...kept.keys()][index] ?? null,
    get length() {
      return kept.size
    },
  }
}

function makeRect(top: number, bottom: number): ConsentBannerRect {
  return { top, bottom, height: bottom - top }
}

function createMockEnv(
  opts: {
    webdriver?: boolean
    gpc?: boolean
    storageThrows?: boolean
    innerHeight?: number
    headerRect?: ConsentBannerRect | null
    initialCookies?: string
  } = {},
) {
  const store = memoryStorage()
  const winListeners = new Map<string, Set<(event: ConsentBannerEvent) => void>>()
  const docListeners = new Map<string, Set<(event: ConsentBannerEvent) => void>>()
  const landmarks = new Map<string, FocusableElement>()
  const writtenCookies: string[] = []
  const appendedScripts: { src: string }[] = []
  const scrollBy = vi.fn()
  const reload = vi.fn()

  let cookies = opts.initialCookies ?? ''
  let activeElement: unknown = null

  const doc: ConsentBannerDocument & {
    createElement(tag: 'script'): { src: string; async: boolean; onload: (() => void) | null }
    head: { appendChild(node: { src: string }): void }
    fire(type: string, event?: ConsentBannerEvent): void
    setActiveElement(el: unknown): void
    setLandmark(id: string, el: FocusableElement): void
    listenerCount(type: string): number
  } = {
    get cookie() {
      return cookies
    },
    set cookie(value: string) {
      writtenCookies.push(value)
      cookies = value
    },
    get activeElement() {
      return activeElement
    },
    getElementById: (id) => landmarks.get(id) ?? null,
    querySelector: (selector) =>
      selector === '.notch-shell' && opts.headerRect
        ? { getBoundingClientRect: () => opts.headerRect! }
        : null,
    addEventListener: (type, listener) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set())
      docListeners.get(type)!.add(listener)
    },
    removeEventListener: (type, listener) => {
      docListeners.get(type)?.delete(listener)
    },
    createElement: () => ({ src: '', async: false, onload: null }),
    head: {
      appendChild: (node) => {
        appendedScripts.push(node)
      },
    },
    fire: (type, event = {}) => {
      for (const listener of [...(docListeners.get(type) ?? [])]) listener(event)
    },
    setActiveElement: (el) => {
      activeElement = el
    },
    setLandmark: (id, el) => {
      landmarks.set(id, el)
    },
    listenerCount: (type) => docListeners.get(type)?.size ?? 0,
  }

  const nav: ConsentBannerNavigator = {
    ...(opts.webdriver !== undefined ? { webdriver: opts.webdriver } : {}),
    ...(opts.gpc !== undefined ? { globalPrivacyControl: opts.gpc } : {}),
  }

  const win: ConsentBannerWindow &
    Partial<TrackerWindow> & {
      fire(type: string, event?: ConsentBannerEvent): void
      listenerCount(type: string): number
    } = {
    get localStorage() {
      if (opts.storageThrows) throw new Error('storage blocked')
      return store
    },
    innerHeight: opts.innerHeight ?? 844,
    location: { hostname: 'example.com', reload },
    document: doc,
    navigator: nav,
    scrollBy,
    addEventListener: (type, listener) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set())
      winListeners.get(type)!.add(listener)
    },
    removeEventListener: (type, listener) => {
      winListeners.get(type)?.delete(listener)
    },
    fire: (type, event = {}) => {
      for (const listener of [...(winListeners.get(type) ?? [])]) listener(event)
    },
    listenerCount: (type) => winListeners.get(type)?.size ?? 0,
  }

  const cardFocus = vi.fn()
  const insideNodes = new Set<unknown>()
  let cardRect = makeRect(627, 771)
  const card: ConsentBannerCard = {
    isConnected: true,
    focus: cardFocus,
    contains: (node) => node === card || insideNodes.has(node),
    getBoundingClientRect: () => cardRect,
  }

  return {
    win,
    doc,
    nav,
    store,
    card,
    cardFocus,
    insideNodes,
    setCardRect: (next: ConsentBannerRect) => {
      cardRect = next
    },
    writtenCookies,
    appendedScripts,
    scrollBy,
    reload,
  }
}

describe('createConsentBannerController', () => {
  it('suppresses everything under navigator.webdriver', () => {
    const env = createMockEnv({ webdriver: true })
    const onOpenChange = vi.fn()
    const controller = createConsentBannerController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      fallbackFocusIds: ['main'],
      onOpenChange,
    })

    const stop = controller.start()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(env.doc.listenerCount(CONSENT_OPEN_EVENT)).toBe(0)
    expect(env.win.listenerCount('pageshow')).toBe(0)
    expect(env.win.listenerCount('storage')).toBe(0)
    expect(env.appendedScripts).toHaveLength(0)
    stop()
  })

  it('opens on first visit with no choice and cleans up listeners on stop', () => {
    const env = createMockEnv()
    const onOpenChange = vi.fn()
    const controller = createConsentBannerController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      fallbackFocusIds: ['main'],
      onOpenChange,
    })

    const stop = controller.start()
    expect(onOpenChange).toHaveBeenCalledWith(true)
    expect(env.doc.listenerCount('focusin')).toBe(1)

    stop()
    expect(env.doc.listenerCount('focusin')).toBe(0)
    expect(env.doc.listenerCount(CONSENT_OPEN_EVENT)).toBe(0)
    expect(env.win.listenerCount('pageshow')).toBe(0)
    expect(env.win.listenerCount('storage')).toBe(0)
  })

  it('starts trackers on load when previously accepted and forgets cookies when declined or GPC', () => {
    const acceptedEnv = createMockEnv()
    acceptedEnv.store.setItem(CONSENT_STORAGE_KEY, 'accepted')
    const onOpenAccepted = vi.fn()
    const acceptedStop = createConsentBannerController({
      win: acceptedEnv.win,
      doc: acceptedEnv.doc,
      nav: acceptedEnv.nav,
      getCard: () => acceptedEnv.card,
      fallbackFocusIds: ['main'],
      onOpenChange: onOpenAccepted,
    }).start()
    expect(onOpenAccepted).not.toHaveBeenCalled()
    expect(acceptedEnv.win.runTrackersStarted).toBe(true)
    acceptedStop()

    const declinedEnv = createMockEnv({ initialCookies: '_ga=GA1.2.123', gpc: true })
    // A source left in sessionStorage by an earlier Accept in this tab (#971 review, 19 Dec 2026).
    // PostHog's per-visit store (register_for_session) sits in sessionStorage too.
    const leftOver = new Map([
      [ATTRIBUTION_STORAGE_KEY, '{"landingPage":"/products/rxps/wine","utm_source":"google"}'],
      ['run:attribution', '{"utmSource":"google"}'],
      [`ph_${POSTHOG_PROJECT_TOKEN}_posthog`, '{"utm_source":"google"}'],
      ['theme-note', 'kept'],
    ])
    ;(declinedEnv.win as { sessionStorage?: unknown }).sessionStorage = {
      get length() {
        return leftOver.size
      },
      key: (index: number) => [...leftOver.keys()][index] ?? null,
      getItem: (key: string) => leftOver.get(key) ?? null,
      setItem: (key: string, value: string) => leftOver.set(key, value),
      removeItem: (key: string) => leftOver.delete(key),
    }
    const onOpenDeclined = vi.fn()
    const declinedStop = createConsentBannerController({
      win: declinedEnv.win,
      doc: declinedEnv.doc,
      nav: declinedEnv.nav,
      getCard: () => declinedEnv.card,
      fallbackFocusIds: ['main'],
      onOpenChange: onOpenDeclined,
    }).start()
    expect(onOpenDeclined).not.toHaveBeenCalled()
    expect(declinedEnv.writtenCookies.some((c) => c.startsWith('_ga=; Max-Age=0'))).toBe(true)
    expect([...leftOver.keys()]).toEqual(['theme-note'])
    declinedStop()
  })

  it('accepts and declines, restoring focus to fallback landmarks in order and reloading if trackers ran', () => {
    const env = createMockEnv()
    const viewerTopFocus = vi.fn()
    env.doc.setLandmark('viewer-top', { isConnected: true, focus: viewerTopFocus })
    const btn = { isConnected: true, focus: vi.fn() }
    env.insideNodes.add(btn)
    env.doc.setActiveElement(btn)

    const onOpenChange = vi.fn()
    const onAnswered = vi.fn()
    const controller = createConsentBannerController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      fallbackFocusIds: ['main-content', 'viewer-top'],
      onOpenChange,
      onAnswered,
    })
    const stop = controller.start()

    controller.accept()
    expect(env.store.getItem(CONSENT_STORAGE_KEY)).toBe('accepted')
    expect(env.win.runTrackersStarted).toBe(true)
    expect(viewerTopFocus).toHaveBeenCalledWith({ preventScroll: true })
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
    expect(onAnswered).toHaveBeenCalledTimes(1)

    // Reopen and decline after trackers already started -> must reload
    const triggerFocus = vi.fn()
    const trigger = { isConnected: true, focus: triggerFocus }
    env.doc.setActiveElement(trigger)
    const preventDefault = vi.fn()
    env.doc.fire(CONSENT_OPEN_EVENT, { preventDefault })
    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenLastCalledWith(true)

    controller.focusCardIfReopened()
    expect(env.cardFocus).toHaveBeenCalledTimes(1)

    controller.decline()
    expect(env.store.getItem(CONSENT_STORAGE_KEY)).toBe('declined')
    expect(triggerFocus).toHaveBeenCalledTimes(1)
    expect(env.reload).toHaveBeenCalledTimes(1)
    expect(onAnswered).toHaveBeenCalledTimes(2)
    stop()
  })

  it('ignores CONSENT_OPEN_EVENT under GPC without stored Accept and falls back if trigger detached', () => {
    const gpcEnv = createMockEnv({ gpc: true })
    const onOpenGpc = vi.fn()
    const stopGpc = createConsentBannerController({
      win: gpcEnv.win,
      doc: gpcEnv.doc,
      nav: gpcEnv.nav,
      getCard: () => gpcEnv.card,
      fallbackFocusIds: ['main'],
      onOpenChange: onOpenGpc,
    }).start()
    const preventDefault = vi.fn()
    gpcEnv.doc.fire(CONSENT_OPEN_EVENT, { preventDefault })
    expect(preventDefault).not.toHaveBeenCalled()
    expect(onOpenGpc).not.toHaveBeenCalled()
    stopGpc()

    const env = createMockEnv()
    env.store.setItem(CONSENT_STORAGE_KEY, 'declined')
    const mainFocus = vi.fn()
    env.doc.setLandmark('main', { isConnected: true, focus: mainFocus })
    const trigger = { isConnected: true, focus: vi.fn() }
    env.doc.setActiveElement(trigger)

    const controller = createConsentBannerController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      fallbackFocusIds: ['main'],
      onOpenChange: vi.fn(),
    })
    const stop = controller.start()
    env.doc.fire(CONSENT_OPEN_EVENT, { preventDefault: vi.fn() })
    // Trigger disconnects before dismissal; focus is now inside the card
    trigger.isConnected = false
    env.doc.setActiveElement(env.card)

    controller.decline()
    expect(trigger.focus).not.toHaveBeenCalled()
    expect(mainFocus).toHaveBeenCalledWith({ preventScroll: true })
    expect(env.reload).not.toHaveBeenCalled()
    stop()
  })

  it('syncs pageshow bfcache restore and storage cross-tab events, preserving reopened banner', () => {
    const env = createMockEnv()
    const mainFocus = vi.fn()
    env.doc.setLandmark('main', { isConnected: true, focus: mainFocus })
    env.doc.setActiveElement(env.card)
    const onOpenChange = vi.fn()
    const controller = createConsentBannerController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      fallbackFocusIds: ['main'],
      onOpenChange,
    })
    const stop = controller.start()

    // Non-persisted pageshow is ignored
    env.store.setItem(CONSENT_STORAGE_KEY, 'declined')
    env.win.fire('pageshow', { persisted: false })
    expect(onOpenChange).toHaveBeenCalledTimes(1)

    // Persisted pageshow closes unasked banner and restores focus
    env.win.fire('pageshow', { persisted: true })
    expect(onOpenChange).toHaveBeenLastCalledWith(false)
    expect(mainFocus).toHaveBeenCalledWith({ preventScroll: true })

    // Reopen manually, then another tab writes accepted: manually opened banner stays open
    const trigger = { isConnected: true, focus: vi.fn() }
    env.doc.setActiveElement(trigger)
    env.doc.fire(CONSENT_OPEN_EVENT, { preventDefault: vi.fn() })
    env.store.setItem(CONSENT_STORAGE_KEY, 'accepted')
    env.win.fire('storage', { key: CONSENT_STORAGE_KEY, storageArea: env.store })
    expect(onOpenChange).toHaveBeenLastCalledWith(true)
    expect(env.win.runTrackersStarted).toBe(true)

    // Storage event from another storageArea (e.g. sessionStorage) is ignored
    env.store.setItem(CONSENT_STORAGE_KEY, 'declined')
    env.win.fire('storage', { key: CONSENT_STORAGE_KEY, storageArea: {} })
    expect(env.reload).not.toHaveBeenCalled()

    // Storage event from localStorage with declined while trackers started triggers reload
    env.win.fire('storage', { key: CONSENT_STORAGE_KEY, storageArea: env.store })
    expect(env.reload).toHaveBeenCalledTimes(1)
    stop()
  })

  it('lifts focused elements clear using liftClearOfBottomOverlay with topInset and ignoredFocusSelector', () => {
    const env = createMockEnv({
      innerHeight: 844,
      headerRect: makeRect(0, 60),
    })
    env.setCardRect(makeRect(627, 771))

    const controller = createConsentBannerController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      fallbackFocusIds: ['main-content'],
      ignoredFocusSelector: '.action-bar',
      onOpenChange: vi.fn(),
    })
    const stop = controller.start()

    // Element inside card is ignored
    const cardChild = { getBoundingClientRect: () => makeRect(680, 724) }
    env.insideNodes.add(cardChild)
    env.doc.fire('focusin', { target: cardChild })
    expect(env.scrollBy).not.toHaveBeenCalled()

    // Element inside .action-bar is ignored
    const actionBarChild = {
      getBoundingClientRect: () => makeRect(680, 724),
      closest: (selector: string) => (selector === '.action-bar' ? {} : null),
    }
    env.doc.fire('focusin', { target: actionBarChild })
    expect(env.scrollBy).not.toHaveBeenCalled()

    // Obscured in-flow element is scrolled clear
    const obscured = {
      getBoundingClientRect: () => makeRect(680, 724),
      closest: () => null,
    }
    env.doc.fire('focusin', { target: obscured })
    expect(env.scrollBy).toHaveBeenCalledWith({ top: 113, behavior: 'instant' })

    // Lift is capped by .notch-shell topInset (60px): element at top 80, bottom 640 -> needed 29, maxLift 20
    env.scrollBy.mockClear()
    const nearHeader = {
      getBoundingClientRect: () => makeRect(80, 640),
      closest: () => null,
    }
    env.doc.fire('focusin', { target: nearHeader })
    expect(env.scrollBy).toHaveBeenCalledWith({ top: 20, behavior: 'instant' })

    stop()
  })

  it('asked for while already open, the card takes the focus, and answering gives it back', () => {
    const env = createMockEnv()
    const onOpenChange = vi.fn()
    const controller = createConsentBannerController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      fallbackFocusIds: ['main'],
      onOpenChange,
    })
    const stop = controller.start()
    expect(onOpenChange).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenLastCalledWith(true)

    const triggerFocus = vi.fn()
    const trigger = { isConnected: true, focus: triggerFocus }
    env.doc.setActiveElement(trigger)
    const preventDefault = vi.fn()
    env.doc.fire(CONSENT_OPEN_EVENT, { preventDefault })

    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledTimes(1)
    // Until 23 Dec 2026 nothing happened at all: the link neither navigated nor moved the focus.
    expect(env.cardFocus).toHaveBeenCalledTimes(1)

    // Dismissing still returns focus to the recorded trigger.
    controller.decline()
    expect(triggerFocus).toHaveBeenCalledTimes(1)
    stop()
  })
})
