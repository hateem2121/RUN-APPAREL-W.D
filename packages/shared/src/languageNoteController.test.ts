import { describe, expect, it, vi } from 'vitest'
import {
  CONSENT_ANSWERED_EVENT,
  CONSENT_STORAGE_KEY,
  type ConsentStorage,
  type TrackerWindow,
} from './consent.ts'
import type { FocusableElement } from './consentBannerController.ts'
import {
  hasLanguageChoice,
  LANGUAGE_LINK_SELECTOR,
  LANGUAGE_NOTE_EVENTS,
  LANGUAGE_NOTE_STORAGE_KEY,
  rememberLanguageChoice,
} from './languageNote.ts'
import {
  createLanguageNoteController,
  type LanguageNoteBox,
  type LanguageNoteCard,
  type LanguageNoteDocument,
  type LanguageNoteEvent,
  type LanguageNoteNavigator,
  type LanguageNoteWindow,
} from './languageNoteController.ts'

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

function createMockEnv(
  opts: {
    webdriver?: boolean
    languages?: readonly string[]
    consent?: 'accepted' | 'declined' | null
    curtainPresent?: boolean
    innerHeight?: number
    scrollY?: number
  } = {},
) {
  const store = memoryStorage()
  if (opts.consent) store.setItem(CONSENT_STORAGE_KEY, opts.consent)
  const winListeners = new Map<string, Set<(event: LanguageNoteEvent) => void>>()
  const docListeners = new Map<string, Set<(event: LanguageNoteEvent) => void>>()
  const landmarks = new Map<string, FocusableElement>()
  const scrollBy = vi.fn()
  const dataLayer: unknown[] = []

  let curtainPresent = opts.curtainPresent ?? false
  let activeElement: unknown = null
  let observerCallback: (() => void) | null = null
  let observerDisconnected = false

  class FakeMutationObserver {
    constructor(callback: () => void) {
      observerCallback = callback
    }
    observe() {}
    disconnect() {
      observerDisconnected = true
    }
  }

  const doc: LanguageNoteDocument & {
    fire(type: string, event?: Partial<LanguageNoteEvent>): void
    setActiveElement(el: unknown): void
    setLandmark(id: string, el: FocusableElement): void
    listenerCount(type: string): number
  } = {
    get activeElement() {
      return activeElement
    },
    documentElement: {
      hasAttribute: (name) => name === 'data-preload' && curtainPresent,
    },
    getElementById: (id) => landmarks.get(id) ?? null,
    addEventListener: (type, listener) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set())
      docListeners.get(type)!.add(listener)
    },
    removeEventListener: (type, listener) => {
      docListeners.get(type)?.delete(listener)
    },
    fire: (type, event = {}) => {
      const full: LanguageNoteEvent = { isTrusted: true, ...event }
      for (const listener of [...(docListeners.get(type) ?? [])]) listener(full)
    },
    setActiveElement: (el) => {
      activeElement = el
    },
    setLandmark: (id, el) => {
      landmarks.set(id, el)
    },
    listenerCount: (type) => docListeners.get(type)?.size ?? 0,
  }

  const nav: LanguageNoteNavigator = {
    ...(opts.webdriver !== undefined ? { webdriver: opts.webdriver } : {}),
    languages: opts.languages ?? ['ru-RU', 'en-US'],
  }

  const win: LanguageNoteWindow &
    Partial<TrackerWindow> & {
      fire(type: string, event?: Partial<LanguageNoteEvent>): void
      listenerCount(type: string): number
      scrollY: number
    } = {
    get localStorage() {
      return store
    },
    innerHeight: opts.innerHeight ?? 800,
    scrollY: opts.scrollY ?? 0,
    MutationObserver: FakeMutationObserver,
    runTrackersStarted: opts.consent === 'accepted',
    dataLayer,
    scrollBy,
    addEventListener: (type, listener) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set())
      winListeners.get(type)!.add(listener)
    },
    removeEventListener: (type, listener) => {
      winListeners.get(type)?.delete(listener)
    },
    fire: (type, event = {}) => {
      const full: LanguageNoteEvent = { isTrusted: true, ...event }
      for (const listener of [...(winListeners.get(type) ?? [])]) listener(full)
    },
    listenerCount: (type) => winListeners.get(type)?.size ?? 0,
  }

  const insideNodes = new Set<unknown>()
  let noteBox: LanguageNoteBox = { top: 68, bottom: 182, left: 8, right: 367 }
  const style = { transitionProperty: '', marginBlockStart: '' }
  const card: LanguageNoteCard = {
    contains: (node) => node === card || insideNodes.has(node),
    getBoundingClientRect: () => noteBox,
    style,
  }

  return {
    win,
    doc,
    nav,
    store,
    card,
    style,
    insideNodes,
    dataLayer,
    scrollBy,
    setNoteBox: (next: LanguageNoteBox) => {
      noteBox = next
    },
    liftCurtain: () => {
      curtainPresent = false
      observerCallback?.()
    },
    isObserverDisconnected: () => observerDisconnected,
  }
}

describe('createLanguageNoteController', () => {
  it('suppresses note under navigator.webdriver', () => {
    const env = createMockEnv({ webdriver: true, consent: 'declined' })
    const onOfferChange = vi.fn()
    const stop = createLanguageNoteController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      initialContext: { page: 'en' },
      fallbackFocusIds: ['main'],
      onOfferChange,
    }).start()

    env.win.fire('pointerdown', { isTrusted: true })
    expect(onOfferChange).not.toHaveBeenCalled()
    stop()
  })

  it('waits for trusted interaction, consent answer, and data-preload curtain before showing once', () => {
    const env = createMockEnv({ consent: null, curtainPresent: true })
    const onOfferChange = vi.fn()
    const onEvent = vi.fn()
    const controller = createLanguageNoteController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      initialContext: { page: 'en', hasTwin: true },
      fallbackFocusIds: ['main'],
      curtainAttribute: 'data-preload',
      allowStepBelow: true,
      onOfferChange,
      onEvent,
    })

    const stop = controller.start()
    env.win.fire('pointerdown', { isTrusted: true })
    expect(onOfferChange).not.toHaveBeenCalled()

    // Consent answered, but curtain still up
    env.store.setItem(CONSENT_STORAGE_KEY, 'accepted')
    env.win.runTrackersStarted = true
    env.doc.fire(CONSENT_ANSWERED_EVENT)
    expect(onOfferChange).not.toHaveBeenCalled()

    // Curtain lifts -> note shows and emits note_shown once
    env.liftCurtain()
    expect(env.isObserverDisconnected()).toBe(true)
    expect(onOfferChange).toHaveBeenCalledWith('ru')
    expect(onEvent).toHaveBeenCalledWith(LANGUAGE_NOTE_EVENTS.shown, {
      page_language: 'en',
      offered: 'ru',
    })
    expect(env.dataLayer.length).toBe(1)

    // Navigating to a page without a twin hides it; navigating back does not double-count shown
    controller.sync({ page: 'en', hasTwin: false })
    expect(onOfferChange).toHaveBeenLastCalledWith(null)
    controller.sync({ page: 'en', hasTwin: true })
    expect(onOfferChange).toHaveBeenLastCalledWith('ru')
    expect(onEvent).toHaveBeenCalledTimes(1)

    stop()
    expect(env.doc.listenerCount('focusin')).toBe(0)
  })

  it('syncs cross-tab storage, pageshow bfcache restore, and site language link clicks', () => {
    const env1 = createMockEnv({ consent: 'declined' })
    const onOffer1 = vi.fn()
    const stop1 = createLanguageNoteController({
      win: env1.win,
      doc: env1.doc,
      nav: env1.nav,
      getCard: () => env1.card,
      initialContext: { page: 'en' },
      fallbackFocusIds: ['main'],
      onOfferChange: onOffer1,
    }).start()
    env1.win.fire('pointerdown')
    expect(onOffer1).toHaveBeenLastCalledWith('ru')

    rememberLanguageChoice(env1.store)
    env1.win.fire('storage', { key: LANGUAGE_NOTE_STORAGE_KEY })
    expect(onOffer1).toHaveBeenLastCalledWith(null)
    stop1()

    const env2 = createMockEnv({ consent: 'declined' })
    const onOffer2 = vi.fn()
    const stop2 = createLanguageNoteController({
      win: env2.win,
      doc: env2.doc,
      nav: env2.nav,
      getCard: () => env2.card,
      initialContext: { page: 'en' },
      fallbackFocusIds: ['main'],
      onOfferChange: onOffer2,
    }).start()
    env2.win.fire('pointerdown')
    expect(onOffer2).toHaveBeenLastCalledWith('ru')

    rememberLanguageChoice(env2.store)
    env2.win.fire('pageshow', { persisted: true })
    expect(onOffer2).toHaveBeenLastCalledWith(null)
    stop2()

    const env3 = createMockEnv({ consent: 'declined' })
    const onOffer3 = vi.fn()
    const stop3 = createLanguageNoteController({
      win: env3.win,
      doc: env3.doc,
      nav: env3.nav,
      getCard: () => env3.card,
      initialContext: { page: 'en' },
      fallbackFocusIds: ['main'],
      onOfferChange: onOffer3,
    }).start()
    env3.win.fire('pointerdown')
    expect(onOffer3).toHaveBeenLastCalledWith('ru')
    env3.doc.fire('click', {
      target: { closest: (selector: string) => (selector === LANGUAGE_LINK_SELECTOR ? {} : null) },
    })
    expect(hasLanguageChoice(env3.store)).toBe(true)
    expect(onOffer3).toHaveBeenLastCalledWith(null)
    stop3()
  })

  it('handles dismiss with fallback focus restoration and followLink telemetry', () => {
    const env = createMockEnv({ consent: 'accepted' })
    const mainFocus = vi.fn()
    env.doc.setLandmark('main-content', { isConnected: true, focus: mainFocus })
    const closeBtn = {}
    env.insideNodes.add(closeBtn)
    env.doc.setActiveElement(closeBtn)

    const onOfferChange = vi.fn()
    const onEvent = vi.fn()
    const controller = createLanguageNoteController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      initialContext: { page: 'en', ready: false },
      fallbackFocusIds: ['main-content'],
      onOfferChange,
      onEvent,
    })
    const stop = controller.start()
    env.win.fire('keydown')
    expect(onOfferChange).not.toHaveBeenCalled()

    controller.sync({ page: 'en', ready: true })
    expect(onOfferChange).toHaveBeenCalledWith('ru')

    controller.followLink()
    expect(hasLanguageChoice(env.store)).toBe(true)
    expect(onEvent).toHaveBeenCalledWith(LANGUAGE_NOTE_EVENTS.used, {
      page_language: 'en',
      offered: 'ru',
    })

    controller.dismiss()
    expect(onEvent).toHaveBeenCalledWith(LANGUAGE_NOTE_EVENTS.closed, {
      page_language: 'en',
      offered: 'ru',
    })
    expect(mainFocus).toHaveBeenCalledWith({ preventScroll: true })
    expect(onOfferChange).toHaveBeenLastCalledWith(null)
    stop()
  })

  it('clears focused elements via stepNoteBelow when enabled and liftClearOfNote otherwise', () => {
    const env = createMockEnv({ consent: 'declined', scrollY: 0, innerHeight: 700 })
    const controller = createLanguageNoteController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      initialContext: { page: 'en' },
      fallbackFocusIds: ['main'],
      allowStepBelow: true,
      onOfferChange: vi.fn(),
    })
    const stop = controller.start()
    env.win.fire('pointerdown')

    // Focus inside .notch-shell is ignored
    env.doc.fire('focusin', {
      target: {
        getBoundingClientRect: () => ({ top: 74, bottom: 119, left: 28, right: 136 }),
        closest: (selector: string) => (selector === '.notch-shell' ? {} : null),
      },
    })
    expect(env.style.marginBlockStart).toBe('')
    expect(env.scrollBy).not.toHaveBeenCalled()

    // At top of page (scrollY = 0), CMS note steps down below target
    env.doc.fire('focusin', {
      target: {
        getBoundingClientRect: () => ({ top: 74, bottom: 119, left: 28, right: 136 }),
        closest: () => null,
      },
    })
    expect(env.style.transitionProperty).toBe('none')
    expect(env.style.marginBlockStart).toBe('59px')
    expect(env.scrollBy).not.toHaveBeenCalled()

    // When page is scrolled enough to lift clear, margin resets and window scrolls up
    env.win.scrollY = 300
    env.doc.fire('focusin', {
      target: {
        getBoundingClientRect: () => ({ top: 74, bottom: 119, left: 28, right: 136 }),
        closest: () => null,
      },
    })
    expect(env.style.marginBlockStart).toBe('')
    expect(env.scrollBy).toHaveBeenCalledWith({ top: -116, behavior: 'instant' })
    stop()
  })

  it('uses liftClearOfNote without mutating style when allowStepBelow is false (viewer)', () => {
    const env = createMockEnv({ consent: 'declined', scrollY: 0, innerHeight: 800 })
    env.setNoteBox({ top: 68, bottom: 128, left: 360, right: 920 })
    const stop = createLanguageNoteController({
      win: env.win,
      doc: env.doc,
      nav: env.nav,
      getCard: () => env.card,
      initialContext: { page: 'en' },
      fallbackFocusIds: ['main-content'],
      onOfferChange: vi.fn(),
    }).start()
    env.win.fire('pointerdown')

    env.doc.fire('focusin', {
      target: {
        getBoundingClientRect: () => ({ top: 80, bottom: 120, left: 400, right: 520 }),
        closest: () => null,
      },
    })
    expect(env.style.marginBlockStart).toBe('')
    expect(env.scrollBy).toHaveBeenCalledWith({ top: -56, behavior: 'instant' })
    stop()
  })
})
