import { liftClearOfBottomOverlay } from './bottomOverlayClearance.ts'
import {
  acceptTrackers,
  CONSENT_OPEN_EVENT,
  type ConsentStorage,
  type CookieJar,
  declineTrackers,
  effectiveConsent,
  followOtherTab,
  forgetTrackers,
  questionAvailable,
  restoreTrackers,
  safeStorage,
  startTrackers,
  type TrackerWindow,
} from './consent.ts'

/** Minimal focusable DOM element interface (DOM-free so Workers and Node can import this module). */
export interface FocusableElement {
  readonly isConnected?: boolean
  focus(options?: { preventScroll?: boolean }): void
}

/** Minimal event target contract shared by DOM-free controllers in `@run-apparel/shared`. */
export interface DomEventTarget<E> {
  addEventListener(type: string, listener: (event: E) => void, options?: object): void
  removeEventListener(type: string, listener: (event: E) => void, options?: object): void
}

/** Minimal vertical rect interface matching `DOMRect`. */
export interface ConsentBannerRect {
  readonly top: number
  readonly bottom: number
  readonly height: number
}

/** Minimal DOM element interface used for header inset and focusin clearance checks. */
export interface ConsentBannerElement {
  getBoundingClientRect(): ConsentBannerRect
  closest?(selector: string): unknown
}

/** Minimal card container interface for focus containment, focusing, and bounding rect reads. */
export interface ConsentBannerCard extends FocusableElement {
  contains(node: unknown): boolean
  getBoundingClientRect(): ConsentBannerRect
}

/** Minimal structural event covering CustomEvent, PageTransitionEvent, StorageEvent, and FocusEvent. */
export interface ConsentBannerEvent {
  readonly target?: unknown
  readonly persisted?: boolean
  readonly key?: string | null
  readonly storageArea?: unknown
  preventDefault?(): void
}

/** Minimal browser `document` contract for the consent banner controller. */
export interface ConsentBannerDocument extends DomEventTarget<ConsentBannerEvent> {
  cookie: string
  readonly activeElement: unknown
  getElementById(id: string): FocusableElement | null
  querySelector(selector: string): ConsentBannerElement | null
}

/** Minimal browser `navigator` contract for the consent banner controller. */
export interface ConsentBannerNavigator {
  readonly webdriver?: boolean
  readonly globalPrivacyControl?: unknown
}

/** Minimal browser `window` contract for the consent banner controller. */
export interface ConsentBannerWindow extends DomEventTarget<ConsentBannerEvent> {
  readonly localStorage: ConsentStorage
  readonly innerHeight: number
  readonly document?: ConsentBannerDocument
  readonly navigator?: ConsentBannerNavigator
  readonly location: {
    readonly hostname: string
    reload(): void
  }
  scrollBy(options: { top: number; behavior: 'instant' }): void
}

export interface ConsentBannerControllerOptions {
  readonly win: ConsentBannerWindow
  readonly doc?: ConsentBannerDocument
  readonly nav?: ConsentBannerNavigator
  readonly getCard: () => ConsentBannerCard | null
  /** Ordered landmark IDs to receive focus on dismissal when no reopen trigger is available. */
  readonly fallbackFocusIds: readonly string[]
  /** Fixed top header selector whose bottom edge caps upward clearance. Default: `.notch-shell`. */
  readonly headerSelector?: string
  /** Optional selector for focused elements exempt from consent overlay clearance (e.g. `.action-bar`). */
  readonly ignoredFocusSelector?: string
  /** Called whenever the banner's open state changes. */
  readonly onOpenChange: (open: boolean) => void
  /** Optional hook for publishing visibility changes (e.g. `CONSENT_VISIBILITY_EVENT` in CMS). */
  readonly onVisibilityChange?: (open: boolean) => void
  /** Optional hook called after Accept or Decline closes the banner (e.g. `CONSENT_ANSWERED_EVENT`). */
  readonly onAnswered?: () => void
}

export interface ConsentBannerController {
  /** Start lifecycle listeners and initial consent evaluation. Returns a cleanup function. */
  start(): () => void
  /** Focus the card after it mounts when the banner was reopened via `CONSENT_OPEN_EVENT`. */
  focusCardIfReopened(): void
  /** Record Accept, start trackers, restore focus, and close the banner. */
  accept(): void
  /** Record Decline, clear tracker state, restore focus, close, and reload if trackers ran. */
  decline(): void
}

function isFocusableElement(value: unknown): value is FocusableElement {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { focus?: unknown }).focus === 'function'
  )
}

/** Structural guard for elements that expose `getBoundingClientRect()` without DOM globals. */
export function hasBoundingRect<T extends { getBoundingClientRect(): unknown }>(
  value: unknown,
): value is T {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { getBoundingClientRect?: unknown }).getBoundingClientRect === 'function'
  )
}

/** Focus the first existing landmark ID without scrolling (WCAG 2.2 SC 2.4.3). */
export function focusFallbackLandmark(
  doc: { getElementById(id: string): FocusableElement | null },
  ids: readonly string[],
): void {
  for (const id of ids) {
    const destination = doc.getElementById(id)
    if (destination) {
      destination.focus({ preventScroll: true })
      return
    }
  }
}

/** Idempotent binder for a document `focusin` clearance listener while an overlay is shown. */
export function createFocusinBinder<E>(
  doc: DomEventTarget<E>,
  listener: (event: E) => void,
): (active: boolean) => void {
  let bound = false
  return (active) => {
    if (active && !bound) {
      doc.addEventListener('focusin', listener)
      bound = true
    } else if (!active && bound) {
      doc.removeEventListener('focusin', listener)
      bound = false
    }
  }
}

/**
 * Framework-agnostic DOM controller for the cookie consent banner shared by the website
 * (`apps/cms`) and 3D viewer (`apps/viewer`).
 *
 * Encapsulates storage/cookie adapters, `navigator.webdriver` suppression, initial
 * `effectiveConsent` evaluation, `CONSENT_OPEN_EVENT` reopen handling, `pageshow` bfcache
 * restore sync, `storage` cross-tab sync, WCAG 2.2 SC 2.4.3 focus restoration, and
 * WCAG 2.2 SC 2.4.11 `focusin` overlay clearance via `liftClearOfBottomOverlay`.
 */
export function createConsentBannerController(
  options: ConsentBannerControllerOptions,
): ConsentBannerController {
  const {
    win,
    getCard,
    fallbackFocusIds,
    headerSelector = '.notch-shell',
    ignoredFocusSelector,
    onOpenChange,
    onVisibilityChange,
    onAnswered,
  } = options
  const doc = options.doc ?? win.document!
  const nav = options.nav ?? win.navigator ?? {}

  const storage = () => safeStorage(() => win.localStorage)
  const trackerWin = () => win as unknown as TrackerWindow
  const cookieJar = (): CookieJar => ({
    hostname: win.location.hostname,
    readCookies: () => doc.cookie,
    writeCookie: (value) => {
      doc.cookie = value
    },
  })

  let open = false
  let returnTo: FocusableElement | null = null

  const keepClear = (event: ConsentBannerEvent) => {
    const card = getCard()
    const box = card?.getBoundingClientRect()
    const targetEl = hasBoundingRect<ConsentBannerElement>(event.target) ? event.target : null
    if (!card || !box || !targetEl || card.contains(targetEl)) return
    if (ignoredFocusSelector && targetEl.closest?.(ignoredFocusSelector)) return
    const target = targetEl.getBoundingClientRect()
    const headerRect = headerSelector
      ? doc.querySelector(headerSelector)?.getBoundingClientRect()
      : null
    const topInset =
      headerRect && headerRect.height > 0 && headerRect.bottom > 0 ? headerRect.bottom : 0
    const lift = liftClearOfBottomOverlay(box, target, win.innerHeight, { topInset })
    if (lift > 0) {
      win.scrollBy({ top: lift, behavior: 'instant' })
    }
  }

  const syncFocusin = createFocusinBinder(doc, keepClear)

  const setOpen = (nextOpen: boolean) => {
    const changed = open !== nextOpen
    open = nextOpen
    syncFocusin(nextOpen)
    if (changed) {
      onOpenChange(nextOpen)
      onVisibilityChange?.(nextOpen)
    }
  }

  // Focus goes back BEFORE the card unmounts; removing a focused element drops focus to <body>.
  // When the visitor asked for the question, return to their trigger if it is still connected;
  // on a first visit (or if the trigger unmounted), hand keyboard users to the fallback landmark
  // without scrolling so sequential navigation continues at page content (WCAG 2.2 SC 2.4.3).
  const restoreFocus = () => {
    const target = returnTo
    returnTo = null
    if (target?.isConnected) {
      target.focus()
      return
    }
    if (getCard()?.contains(doc.activeElement)) {
      focusFallbackLandmark(doc, fallbackFocusIds)
    }
  }

  const close = () => {
    restoreFocus()
    setOpen(false)
    onAnswered?.()
  }

  const start = (): (() => void) => {
    if (nav.webdriver) {
      onVisibilityChange?.(false)
      return () => {}
    }

    const choice = effectiveConsent(storage(), nav)
    if (choice === 'accepted') startTrackers(trackerWin())
    if (choice === null) setOpen(true)
    else onVisibilityChange?.(false)
    if (choice === 'declined') forgetTrackers(storage(), cookieJar())

    const reopen = (event: ConsentBannerEvent) => {
      if (!questionAvailable(storage(), nav)) return
      event.preventDefault?.()
      returnTo = isFocusableElement(doc.activeElement) ? doc.activeElement : null
      if (open) {
        getCard()?.focus()
      } else {
        setOpen(true)
      }
    }
    doc.addEventListener(CONSENT_OPEN_EVENT, reopen)

    const restored = (event: ConsentBannerEvent) => {
      if (!event.persisted) return
      const { answered, reload } = restoreTrackers(trackerWin(), storage(), cookieJar())
      if (reload) win.location.reload()
      else if (answered && returnTo === null) {
        restoreFocus()
        setOpen(false)
      }
    }
    win.addEventListener('pageshow', restored)

    const answeredElsewhere = (event: ConsentBannerEvent) => {
      let local: unknown
      try {
        local = win.localStorage
      } catch {
        local = undefined
      }
      if (event.storageArea != null && event.storageArea !== local) return
      if (event.key === undefined) return
      const followed = followOtherTab({ key: event.key }, trackerWin(), storage(), cookieJar())
      if (!followed) return
      if (followed.reload) win.location.reload()
      else if (followed.answered && returnTo === null) {
        restoreFocus()
        setOpen(false)
      }
    }
    win.addEventListener('storage', answeredElsewhere)

    return () => {
      doc.removeEventListener(CONSENT_OPEN_EVENT, reopen)
      win.removeEventListener('pageshow', restored)
      win.removeEventListener('storage', answeredElsewhere)
      syncFocusin(false)
      if (open) {
        open = false
        onVisibilityChange?.(false)
      }
    }
  }

  return {
    start,
    focusCardIfReopened() {
      if (open && returnTo !== null) {
        getCard()?.focus()
      }
    },
    accept() {
      acceptTrackers(trackerWin(), storage())
      close()
    },
    decline() {
      const mustReload = declineTrackers(trackerWin(), storage(), cookieJar())
      close()
      if (mustReload) win.location.reload()
    },
  }
}
