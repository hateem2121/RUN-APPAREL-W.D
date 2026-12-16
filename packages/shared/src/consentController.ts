import {
  type BottomOverlayElement,
  type BottomOverlayFocusDocument,
  type BottomOverlayFocusWindow,
  watchBottomOverlayFocus,
} from './bottomOverlayClearance.ts'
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

/**
 * DOM-free consent banner lifecycle controller shared by the website (`apps/cms`) and garment
 * pages (`apps/viewer`). Keeps storage/cookie adapters, `navigator.webdriver` gating, boot
 * enforcement, reopen/pageshow/storage sync, keyboard focus restoration, and `.notch-shell`
 * bottom-overlay focus clearance in one place so the two apps cannot drift apart.
 */

export interface ConsentFocusableElement {
  readonly isConnected?: boolean
  focus(options?: { preventScroll?: boolean }): void
}

export interface ConsentCardElement extends BottomOverlayElement {
  focus(options?: { preventScroll?: boolean }): void
}

interface ConsentOpenEvent {
  preventDefault(): void
}

interface ConsentPageShowEvent {
  readonly persisted?: boolean
}

interface ConsentStorageEvent {
  readonly key: string | null
  readonly storageArea?: unknown
}

export interface ConsentWindow extends BottomOverlayFocusWindow {
  readonly navigator: {
    readonly webdriver?: boolean
    readonly globalPrivacyControl?: unknown
  }
  readonly localStorage: ConsentStorage
  readonly location: {
    readonly hostname: string
    readonly href?: string
    readonly pathname?: string
    reload(): void
  }
  addEventListener(type: 'pageshow', listener: (event: ConsentPageShowEvent) => void): void
  addEventListener(type: 'storage', listener: (event: ConsentStorageEvent) => void): void
  removeEventListener(type: 'pageshow', listener: (event: ConsentPageShowEvent) => void): void
  removeEventListener(type: 'storage', listener: (event: ConsentStorageEvent) => void): void
}

export interface ConsentDocument extends BottomOverlayFocusDocument {
  readonly activeElement: unknown
  cookie: string
  getElementById(id: string): ConsentFocusableElement | null
  addEventListener(type: 'focusin', listener: (event: { readonly target: unknown }) => void): void
  addEventListener(
    type: typeof CONSENT_OPEN_EVENT,
    listener: (event: ConsentOpenEvent) => void,
  ): void
  removeEventListener(
    type: 'focusin',
    listener: (event: { readonly target: unknown }) => void,
  ): void
  removeEventListener(
    type: typeof CONSENT_OPEN_EVENT,
    listener: (event: ConsentOpenEvent) => void,
  ): void
}

export interface ConsentControllerOptions {
  readonly win: ConsentWindow
  readonly doc: ConsentDocument
  /** Current consent card element (null while closed or unmounted). */
  readonly getCard: () => ConsentCardElement | null
  /** Landmark IDs tried in order when returning focus after first-visit or detached-trigger close. */
  readonly fallbackIds: readonly string[]
  /** Called whenever the banner's open state changes. */
  readonly onOpenChange: (open: boolean) => void
  /** Optional hook called after Accept or Decline closes the banner (CMS dispatches CONSENT_ANSWERED_EVENT). */
  readonly onAnswered?: () => void
  /** Optional hook called from `onOpenRendered` whenever rendered visibility changes (CMS dispatches CONSENT_VISIBILITY_EVENT). */
  readonly onVisibilityChange?: (open: boolean) => void
  /**
   * Optional selector for fixed sibling controls (such as the viewer's `.action-bar`) that
   * should never trigger bottom-overlay focus-clearance scrolling when focused.
   */
  readonly ignoreFocusSelector?: string
}

export interface ConsentController {
  accept(): void
  decline(): void
  /**
   * Call from the component's post-render effect (`useEffect([open])`): focuses the card when
   * reopened by the visitor, and forwards visibility changes to `onVisibilityChange`.
   */
  onOpenRendered(open: boolean): () => void
  stop(): void
}

function asFocusable(value: unknown): ConsentFocusableElement | null {
  return value !== null &&
    typeof value === 'object' &&
    typeof (value as ConsentFocusableElement).focus === 'function'
    ? (value as ConsentFocusableElement)
    : null
}

/**
 * Start the shared consent banner controller and return its action and cleanup handles.
 */
export function startConsentController(options: ConsentControllerOptions): ConsentController {
  const {
    win,
    doc,
    getCard,
    fallbackIds,
    onOpenChange,
    onAnswered,
    onVisibilityChange,
    ignoreFocusSelector,
  } = options

  const storage = () => safeStorage(() => win.localStorage)
  const trackerWindow = () => win as unknown as TrackerWindow
  const cookieJar = (): CookieJar => ({
    hostname: win.location.hostname,
    readCookies: () => doc.cookie,
    writeCookie: (value) => {
      doc.cookie = value
    },
  })

  if (win.navigator.webdriver) {
    return {
      accept: () => {},
      decline: () => {},
      onOpenRendered: (open) => {
        onVisibilityChange?.(open)
        return () => {
          if (open) onVisibilityChange?.(false)
        }
      },
      stop: () => {},
    }
  }

  let returnTo: ConsentFocusableElement | null = null
  let stopFocusClear: (() => void) | null = null

  const setOpen = (next: boolean) => {
    if (next) {
      if (!stopFocusClear) {
        stopFocusClear = watchBottomOverlayFocus({
          doc,
          win,
          getOverlay: getCard,
          ...(ignoreFocusSelector !== undefined ? { ignoreSelector: ignoreFocusSelector } : {}),
        })
      }
    } else {
      stopFocusClear?.()
      stopFocusClear = null
    }
    onOpenChange(next)
  }

  // Focus goes back BEFORE the card unmounts; removing a focused element drops focus to <body>.
  // When the visitor asked for the question, return to their trigger if it is still connected;
  // on a first visit (or if the trigger unmounted), hand keyboard users to the app's main landmark
  // without scrolling so sequential navigation continues on the page (WCAG 2.2 SC 2.4.3).
  const restoreFocus = () => {
    const target = returnTo
    returnTo = null
    if (target?.isConnected) {
      target.focus()
      return
    }
    const card = getCard()
    if (card?.contains(doc.activeElement)) {
      for (const id of fallbackIds) {
        const destination = doc.getElementById(id)
        if (destination) {
          destination.focus({ preventScroll: true })
          return
        }
      }
    }
  }

  // Global Privacy Control with no stored answer reads as Decline, and the question never shows
  // (owner, 9 Dec 2026); a stored Accept still wins (`effectiveConsent`, consent.ts).
  const choice = effectiveConsent(storage(), win.navigator)
  if (choice === 'accepted') startTrackers(trackerWindow())
  if (choice === null) setOpen(true)
  // ⚠️ Decline is enforced on every load, not only at the click: Google's script was measured
  // writing its cookie again after Decline expired it (live site, 2026-10-01).
  if (choice === 'declined') forgetTrackers(storage(), cookieJar())

  // Cancelled so the footer's link knows a question opened and does not navigate away. Under GPC
  // without an Accept there is nothing to answer: left uncancelled, the link goes to
  // /privacy#cookies, which says why.
  const reopen = (event: ConsentOpenEvent) => {
    if (!questionAvailable(storage(), win.navigator)) return
    event.preventDefault()
    returnTo = asFocusable(doc.activeElement)
    setOpen(true)
  }
  doc.addEventListener(CONSENT_OPEN_EVENT, reopen)

  // Back or Forward can bring this page back exactly as it was left (polish audit X13):
  // catch up with a choice made on another page since. `consent.ts` has the four cases.
  const restored = (event: ConsentPageShowEvent) => {
    if (!event.persisted) return
    const { answered, reload } = restoreTrackers(trackerWindow(), storage(), cookieJar())
    if (reload) win.location.reload()
    // Only the question put up unasked closes; one the visitor asked for stays open.
    else if (answered && returnTo === null) {
      restoreFocus()
      setOpen(false)
    }
  }
  win.addEventListener('pageshow', restored)

  // Another open tab answered the question (site check-up, 2026-10-22). `storage` fires only in the
  // tabs that did not write: close the question put up unasked, start trackers for an Accept, and
  // forget them for a Decline (reloading if they already run).
  const answeredElsewhere = (event: ConsentStorageEvent) => {
    const store = storage()
    if (event.storageArea != null && event.storageArea !== store) return
    const followed = followOtherTab(event, trackerWindow(), store, cookieJar())
    if (!followed) return
    if (followed.reload) win.location.reload()
    else if (followed.answered && returnTo === null) {
      restoreFocus()
      setOpen(false)
    }
  }
  win.addEventListener('storage', answeredElsewhere)

  const close = () => {
    restoreFocus()
    setOpen(false)
    onAnswered?.()
  }

  return {
    accept: () => {
      acceptTrackers(trackerWindow(), storage())
      close()
    },
    decline: () => {
      const mustReload = declineTrackers(trackerWindow(), storage(), cookieJar())
      close()
      if (mustReload) win.location.reload()
    },
    onOpenRendered: (open) => {
      if (open && returnTo) getCard()?.focus()
      onVisibilityChange?.(open)
      return () => {
        if (open) onVisibilityChange?.(false)
      }
    },
    stop: () => {
      stopFocusClear?.()
      stopFocusClear = null
      doc.removeEventListener(CONSENT_OPEN_EVENT, reopen)
      win.removeEventListener('pageshow', restored)
      win.removeEventListener('storage', answeredElsewhere)
    },
  }
}
