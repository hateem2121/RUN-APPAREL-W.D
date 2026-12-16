import { describe, expect, it, vi } from 'vitest'
import { CONSENT_OPEN_EVENT, CONSENT_STORAGE_KEY, type ConsentStorage } from './consent.ts'
import {
  type ConsentCardElement,
  type ConsentDocument,
  type ConsentFocusableElement,
  type ConsentWindow,
  startConsentController,
} from './consentController.ts'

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

interface MockEnvOptions {
  webdriver?: boolean
  gpc?: boolean
  stored?: string
  throwingStorage?: boolean
  headerRect?: { top: number; bottom: number } | null
  cardRect?: { top: number; bottom: number }
  innerHeight?: number
  landmarks?: readonly string[]
}

function createEnv(options: MockEnvOptions = {}) {
  const storage = memoryStorage()
  if (options.stored !== undefined) storage.setItem(CONSENT_STORAGE_KEY, options.stored)

  const winListeners = new Map<string, Set<(event: unknown) => void>>()
  const docListeners = new Map<string, Set<(event: unknown) => void>>()
  const scripts: { src: string; async: boolean; onload: (() => void) | null }[] = []
  const scrollBy = vi.fn()
  const reload = vi.fn()

  let cookies = ''
  const writtenCookies: string[] = []
  let activeElement: unknown = null
  let cardMounted = false

  const landmarks = new Map<string, ConsentFocusableElement & { focus: ReturnType<typeof vi.fn> }>()
  for (const id of options.landmarks ?? ['main-content', 'viewer-top']) {
    const el = {
      isConnected: true,
      focus: vi.fn(() => {
        activeElement = el
      }),
    }
    landmarks.set(id, el)
  }

  const cardChildren = new Set<unknown>()
  const cardFocus = vi.fn(() => {
    activeElement = card
  })
  const card: ConsentCardElement = {
    focus: cardFocus,
    contains: (node) => node === card || cardChildren.has(node),
    getBoundingClientRect: () => options.cardRect ?? { top: 720, bottom: 844 },
  }

  const headerRect = options.headerRect === undefined ? { top: 0, bottom: 60 } : options.headerRect

  const doc: ConsentDocument & {
    createElement(tag: 'script'): { src: string; async: boolean; onload: (() => void) | null }
    head: { appendChild(node: { src: string; async: boolean; onload: (() => void) | null }): void }
  } = {
    get activeElement() {
      return activeElement
    },
    get cookie() {
      return cookies
    },
    set cookie(value: string) {
      writtenCookies.push(value)
      cookies = value
    },
    getElementById: (id) => landmarks.get(id) ?? null,
    querySelector: (selector) =>
      selector === '.notch-shell' && headerRect
        ? { getBoundingClientRect: () => headerRect }
        : null,
    addEventListener: (type: string, listener: (event: never) => void) => {
      if (!docListeners.has(type)) docListeners.set(type, new Set())
      docListeners.get(type)?.add(listener as (event: unknown) => void)
    },
    removeEventListener: (type: string, listener: (event: never) => void) => {
      docListeners.get(type)?.delete(listener as (event: unknown) => void)
    },
    createElement: () => ({ src: '', async: false, onload: null }),
    head: {
      appendChild: (node) => {
        scripts.push(node)
      },
    },
  }

  const win: ConsentWindow & {
    document: typeof doc
    runTrackersStarted?: boolean
    runTrackersPending?: unknown[]
  } = {
    innerHeight: options.innerHeight ?? 844,
    scrollBy,
    navigator: {
      webdriver: options.webdriver ?? false,
      ...(options.gpc ? { globalPrivacyControl: true } : {}),
    },
    get localStorage(): ConsentStorage {
      if (options.throwingStorage) throw new Error('SecurityError')
      return storage
    },
    location: {
      hostname: 'wear-run.com',
      reload,
    },
    document: doc,
    addEventListener: (type: string, listener: (event: never) => void) => {
      if (!winListeners.has(type)) winListeners.set(type, new Set())
      winListeners.get(type)?.add(listener as (event: unknown) => void)
    },
    removeEventListener: (type: string, listener: (event: never) => void) => {
      winListeners.get(type)?.delete(listener as (event: unknown) => void)
    },
  }

  const fireWin = (type: string, event: unknown) => {
    for (const listener of [...(winListeners.get(type) ?? [])]) listener(event)
  }
  const fireDoc = (type: string, event: unknown) => {
    for (const listener of [...(docListeners.get(type) ?? [])]) listener(event)
  }
  const listenerCount = () =>
    [...winListeners.values(), ...docListeners.values()].reduce((sum, set) => sum + set.size, 0)

  return {
    win,
    doc,
    storage,
    scripts,
    scrollBy,
    reload,
    landmarks,
    card,
    cardFocus,
    cardChildren,
    writtenCookies,
    setCookies: (value: string) => {
      cookies = value
    },
    setActive: (el: unknown) => {
      activeElement = el
    },
    setCardMounted: (mounted: boolean) => {
      cardMounted = mounted
    },
    getCard: () => (cardMounted ? card : null),
    fireWin,
    fireDoc,
    listenerCount,
  }
}

describe('startConsentController', () => {
  it('attaches no listeners under navigator.webdriver while still forwarding onVisibilityChange', () => {
    const env = createEnv({ webdriver: true })
    const onOpenChange = vi.fn()
    const onVisibilityChange = vi.fn()

    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: env.getCard,
      fallbackIds: ['main'],
      onOpenChange,
      onVisibilityChange,
    })

    expect(env.listenerCount()).toBe(0)
    expect(onOpenChange).not.toHaveBeenCalled()

    const cleanup = ctrl.onOpenRendered(false)
    expect(onVisibilityChange).toHaveBeenCalledWith(false)
    cleanup()
    ctrl.accept()
    ctrl.decline()
    ctrl.stop()
    expect(env.storage.kept.size).toBe(0)
  })

  it('opens on boot when no choice is stored and starts focus clearance', () => {
    const env = createEnv()
    const states: boolean[] = []
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: () => {
        env.setCardMounted(true)
        return env.card
      },
      fallbackIds: ['main-content'],
      onOpenChange: (open) => states.push(open),
    })

    expect(states).toEqual([true])
    expect(env.win.runTrackersStarted).toBeUndefined()
    expect(env.listenerCount()).toBe(4) // consent-open, pageshow, storage, focusin

    ctrl.stop()
    expect(env.listenerCount()).toBe(0)
  })

  it('starts trackers on boot when accepted and keeps banner closed', () => {
    const env = createEnv({ stored: 'accepted' })
    const onOpenChange = vi.fn()
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: env.getCard,
      fallbackIds: ['main'],
      onOpenChange,
    })

    expect(onOpenChange).not.toHaveBeenCalled()
    expect(env.win.runTrackersStarted).toBe(true)
    ctrl.stop()
  })

  it('enforces Decline on boot (and under GPC) by expiring tracker cookies without opening', () => {
    const env = createEnv({ gpc: true })
    env.setCookies('_ga=GA1.1.12345')
    const onOpenChange = vi.fn()
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: env.getCard,
      fallbackIds: ['main'],
      onOpenChange,
    })

    expect(onOpenChange).not.toHaveBeenCalled()
    expect(env.writtenCookies.some((c) => c.startsWith('_ga=; Max-Age=0'))).toBe(true)
    expect(env.storage.kept.size).toBe(0)
    ctrl.stop()
  })

  it('survives throwing localStorage access via safeStorage', () => {
    const env = createEnv({ throwingStorage: true })
    const onOpenChange = vi.fn()
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: env.getCard,
      fallbackIds: ['main'],
      onOpenChange,
    })
    expect(onOpenChange).toHaveBeenCalledWith(true)
    ctrl.stop()
  })

  it('reopens on CONSENT_OPEN_EVENT, focuses card on render, and returns focus to connected trigger', () => {
    const env = createEnv({ stored: 'declined', landmarks: ['main'] })
    const trigger = { isConnected: true, focus: vi.fn() }
    env.setActive(trigger)

    let isOpen = false
    const onAnswered = vi.fn()
    const onVisibilityChange = vi.fn()
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: () => (isOpen ? env.card : null),
      fallbackIds: ['main'],
      onOpenChange: (open) => {
        isOpen = open
      },
      onAnswered,
      onVisibilityChange,
    })

    const preventDefault = vi.fn()
    env.fireDoc(CONSENT_OPEN_EVENT, { preventDefault })
    expect(preventDefault).toHaveBeenCalledTimes(1)
    expect(isOpen).toBe(true)

    const cleanup = ctrl.onOpenRendered(true)
    expect(env.cardFocus).toHaveBeenCalledTimes(1)
    expect(onVisibilityChange).toHaveBeenCalledWith(true)

    ctrl.accept()
    expect(isOpen).toBe(false)
    expect(trigger.focus).toHaveBeenCalledTimes(1)
    expect(onAnswered).toHaveBeenCalledTimes(1)
    expect(env.storage.getItem(CONSENT_STORAGE_KEY)).toBe('accepted')

    cleanup()
    expect(onVisibilityChange).toHaveBeenLastCalledWith(false)
    ctrl.stop()
  })

  it('does not reopen on CONSENT_OPEN_EVENT under GPC without stored accept', () => {
    const env = createEnv({ gpc: true })
    const onOpenChange = vi.fn()
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: env.getCard,
      fallbackIds: ['main'],
      onOpenChange,
    })

    const preventDefault = vi.fn()
    env.fireDoc(CONSENT_OPEN_EVENT, { preventDefault })
    expect(preventDefault).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalled()
    ctrl.stop()
  })

  it('falls back to landmark IDs in order with preventScroll when trigger is detached or absent', () => {
    const env = createEnv({ stored: 'declined', landmarks: ['viewer-top'] })
    const detachedTrigger = { isConnected: false, focus: vi.fn() }
    env.setActive(detachedTrigger)

    let isOpen = false
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: () => (isOpen ? env.card : null),
      fallbackIds: ['main-content', 'viewer-top'],
      onOpenChange: (open) => {
        isOpen = open
      },
    })

    env.fireDoc(CONSENT_OPEN_EVENT, { preventDefault: vi.fn() })
    const declineBtn = {}
    env.cardChildren.add(declineBtn)
    env.setActive(declineBtn)

    ctrl.decline()
    expect(detachedTrigger.focus).not.toHaveBeenCalled()
    expect(env.landmarks.get('viewer-top')?.focus).toHaveBeenCalledWith({ preventScroll: true })
    expect(env.reload).not.toHaveBeenCalled()
    ctrl.stop()
  })

  it('reloads on decline when trackers have already started', () => {
    const env = createEnv({ stored: 'accepted', landmarks: ['main'] })
    let isOpen = false
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: () => (isOpen ? env.card : null),
      fallbackIds: ['main'],
      onOpenChange: (open) => {
        isOpen = open
      },
    })

    expect(env.win.runTrackersStarted).toBe(true)
    env.fireDoc(CONSENT_OPEN_EVENT, { preventDefault: vi.fn() })
    ctrl.decline()
    expect(env.reload).toHaveBeenCalledTimes(1)
    ctrl.stop()
  })

  it('restores focus to fallback landmark on persisted pageshow close when focus is inside card', () => {
    const env = createEnv({ landmarks: ['main'] })
    let isOpen = false
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: () => (isOpen ? env.card : null),
      fallbackIds: ['main'],
      onOpenChange: (open) => {
        isOpen = open
      },
    })

    expect(isOpen).toBe(true)
    const btn = {}
    env.cardChildren.add(btn)
    env.setActive(btn)

    // Non-persisted pageshow is ignored
    env.storage.setItem(CONSENT_STORAGE_KEY, 'declined')
    env.fireWin('pageshow', { persisted: false })
    expect(isOpen).toBe(true)

    // Persisted pageshow closes and restores focus to #main
    env.fireWin('pageshow', { persisted: true })
    expect(isOpen).toBe(false)
    expect(env.landmarks.get('main')?.focus).toHaveBeenCalledWith({ preventScroll: true })
    ctrl.stop()
  })

  it('reloads on persisted pageshow when declined elsewhere after trackers started', () => {
    const env = createEnv({ stored: 'accepted' })
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: env.getCard,
      fallbackIds: ['main'],
      onOpenChange: vi.fn(),
    })

    env.storage.setItem(CONSENT_STORAGE_KEY, 'declined')
    env.fireWin('pageshow', { persisted: true })
    expect(env.reload).toHaveBeenCalledTimes(1)
    ctrl.stop()
  })

  it('syncs cross-tab storage close with focus restoration, ignoring other storageArea or keys', () => {
    const env = createEnv({ landmarks: ['main'] })
    let isOpen = false
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: () => (isOpen ? env.card : null),
      fallbackIds: ['main'],
      onOpenChange: (open) => {
        isOpen = open
      },
    })

    const btn = {}
    env.cardChildren.add(btn)
    env.setActive(btn)

    // Different storageArea ignored
    env.storage.setItem(CONSENT_STORAGE_KEY, 'accepted')
    env.fireWin('storage', { key: CONSENT_STORAGE_KEY, storageArea: memoryStorage() })
    expect(isOpen).toBe(true)

    // Unrelated key ignored
    env.fireWin('storage', { key: 'other-key', storageArea: env.storage })
    expect(isOpen).toBe(true)

    // Matching key closes unasked banner, starts trackers, and restores focus
    env.fireWin('storage', { key: CONSENT_STORAGE_KEY, storageArea: env.storage })
    expect(isOpen).toBe(false)
    expect(env.win.runTrackersStarted).toBe(true)
    expect(env.landmarks.get('main')?.focus).toHaveBeenCalledWith({ preventScroll: true })

    // Subsequent decline in another tab triggers reload
    env.storage.setItem(CONSENT_STORAGE_KEY, 'declined')
    env.fireWin('storage', { key: CONSENT_STORAGE_KEY, storageArea: null })
    expect(env.reload).toHaveBeenCalledTimes(1)
    ctrl.stop()
  })

  it('keeps reopened banner open when storage or pageshow fires', () => {
    const env = createEnv({ stored: 'declined', landmarks: ['main'] })
    const trigger = { isConnected: true, focus: vi.fn() }
    env.setActive(trigger)

    let isOpen = false
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: () => (isOpen ? env.card : null),
      fallbackIds: ['main'],
      onOpenChange: (open) => {
        isOpen = open
      },
    })

    env.fireDoc(CONSENT_OPEN_EVENT, { preventDefault: vi.fn() })
    expect(isOpen).toBe(true)

    env.storage.setItem(CONSENT_STORAGE_KEY, 'accepted')
    env.fireWin('storage', { key: CONSENT_STORAGE_KEY, storageArea: env.storage })
    env.fireWin('pageshow', { persisted: true })
    expect(isOpen).toBe(true)
    ctrl.stop()
  })

  it('uses .notch-shell topInset when lifting obscured focus while open and tears down on close', () => {
    const env = createEnv({
      headerRect: { top: 0, bottom: 60 },
      cardRect: { top: 448, bottom: 520 },
      innerHeight: 520,
    })

    let isOpen = false
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: () => (isOpen ? env.card : null),
      fallbackIds: ['main'],
      onOpenChange: (open) => {
        isOpen = open
      },
    })

    // Target height 384 <= availableAbove (448 - 60 = 388), overlaps card by 4px -> needed 20px,
    // capped by topInset 60 to target.top - 60 = 68 - 60 = 8px.
    const target = { getBoundingClientRect: () => ({ top: 68, bottom: 452 }) }
    env.fireDoc('focusin', { target })
    expect(env.scrollBy).toHaveBeenCalledWith({ top: 8, behavior: 'instant' })

    // Closing removes focusin listener
    ctrl.decline()
    env.scrollBy.mockClear()
    env.fireDoc('focusin', { target })
    expect(env.scrollBy).not.toHaveBeenCalled()
    ctrl.stop()
  })

  it('skips focus-clearance scrolling for controls matching ignoreFocusSelector', () => {
    const env = createEnv({
      cardRect: { top: 627, bottom: 771 },
      innerHeight: 844,
    })

    let isOpen = false
    const ctrl = startConsentController({
      win: env.win,
      doc: env.doc,
      getCard: () => (isOpen ? env.card : null),
      fallbackIds: ['main-content', 'viewer-top'],
      ignoreFocusSelector: '.action-bar',
      onOpenChange: (open) => {
        isOpen = open
      },
    })

    env.fireDoc('focusin', {
      target: {
        getBoundingClientRect: () => ({ top: 680, bottom: 724 }),
        closest: (selector: string) => (selector === '.action-bar' ? {} : null),
      },
    })
    expect(env.scrollBy).not.toHaveBeenCalled()

    env.fireDoc('focusin', {
      target: {
        getBoundingClientRect: () => ({ top: 680, bottom: 724 }),
        closest: () => null,
      },
    })
    expect(env.scrollBy).toHaveBeenCalledWith({ top: 113, behavior: 'instant' })
    ctrl.stop()
  })
})
