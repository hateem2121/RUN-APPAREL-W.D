import { type ConsentStorage, safeStorage, type TrackerWindow, trackerEvent } from './consent.ts'
import {
  createFocusinBinder,
  type DomEventTarget,
  type FocusableElement,
  focusFallbackLandmark,
  hasBoundingRect,
} from './consentBannerController.ts'
import {
  hasLanguageChoice,
  LANGUAGE_NOTE_EVENTS,
  LANGUAGE_NOTE_STORAGE_KEY,
  liftClearOfNote,
  offeredLanguage,
  rememberLanguageChoice,
  startLanguageNote,
  stepNoteBelow,
} from './languageNote.ts'
import type { Locale } from './siteChrome.ts'

/** Minimal 2D bounding rect matching `DOMRect` for `liftClearOfNote` / `stepNoteBelow`. */
export interface LanguageNoteBox {
  readonly top: number
  readonly bottom: number
  readonly left: number
  readonly right: number
}

/** Minimal DOM element interface used for `focusin` clearance checks. */
export interface LanguageNoteElement {
  getBoundingClientRect(): LanguageNoteBox
  closest?(selector: string): unknown
}

/** Minimal card container interface for focus containment, geometry, and optional step-below styling. */
export interface LanguageNoteCard {
  contains(node: unknown): boolean
  getBoundingClientRect(): LanguageNoteBox
  readonly style?: {
    transitionProperty: string
    marginBlockStart: string
  }
}

/** Minimal structural event covering interaction, storage, pageshow, and focusin events. */
export interface LanguageNoteEvent {
  readonly isTrusted: boolean
  readonly target?: unknown
  readonly key?: string | null
  readonly persisted?: boolean
}

interface AttributeObserver {
  observe(target: unknown, options: { attributes: boolean; attributeFilter: string[] }): void
  disconnect(): void
}

/** Minimal browser `document` contract for the language note controller. */
export interface LanguageNoteDocument extends DomEventTarget<LanguageNoteEvent> {
  readonly activeElement: unknown
  readonly documentElement: {
    hasAttribute(name: string): boolean
  }
  getElementById(id: string): FocusableElement | null
}

/** Minimal browser `navigator` contract for the language note controller. */
export interface LanguageNoteNavigator {
  readonly webdriver?: boolean
  readonly languages?: readonly unknown[]
  readonly language?: unknown
  readonly globalPrivacyControl?: unknown
}

/** Minimal browser `window` contract for the language note controller. */
export interface LanguageNoteWindow extends DomEventTarget<LanguageNoteEvent> {
  readonly localStorage: ConsentStorage
  readonly innerHeight: number
  readonly scrollY: number
  readonly document?: LanguageNoteDocument
  readonly navigator?: LanguageNoteNavigator
  readonly MutationObserver?: new (callback: () => void) => AttributeObserver
  scrollBy(options: { top: number; behavior: 'instant' }): void
}

export interface LanguageNoteContext {
  readonly page: Locale
  /** Whether the current page has a twin in the other language. Default: `true`. */
  readonly hasTwin?: boolean
  /** Whether the page/opening screen is ready to show the note. Default: `true`. */
  readonly ready?: boolean
}

export type LanguageNoteEventName = (typeof LANGUAGE_NOTE_EVENTS)[keyof typeof LANGUAGE_NOTE_EVENTS]

export interface LanguageNoteTelemetryParams {
  readonly page_language: Locale
  readonly offered: Locale
}

export interface LanguageNoteControllerOptions {
  readonly win: LanguageNoteWindow
  readonly doc?: LanguageNoteDocument
  readonly nav?: LanguageNoteNavigator
  readonly getCard: () => LanguageNoteCard | null
  /** Initial page/twin/readiness state; updated later via `sync()`. */
  readonly initialContext: LanguageNoteContext
  /** Ordered landmark IDs to receive focus when the note is dismissed from the keyboard. */
  readonly fallbackFocusIds: readonly string[]
  /** Optional `<html>` attribute that hides the note while present (e.g. `data-preload` in CMS). */
  readonly curtainAttribute?: string
  /** Whether `focusin` clearance may step the note downward at the top of the page (CMS). */
  readonly allowStepBelow?: boolean
  /** Selector for focused elements exempt from language note clearance. Default: `.notch-shell`. */
  readonly ignoredFocusSelector?: string
  /** Called whenever the currently displayed offered language changes (`null` when hidden). */
  readonly onOfferChange: (offer: Locale | null) => void
  /** Optional extra telemetry callback (e.g. viewer's own `track` alongside `trackerEvent`). */
  readonly onEvent?: (event: LanguageNoteEventName, params: LanguageNoteTelemetryParams) => void
}

export interface LanguageNoteController {
  /** Start interaction, curtain, and cross-tab sync listeners. Returns a cleanup function. */
  start(): () => void
  /** Update page locale, twin availability, or readiness and recompute visibility. */
  sync(context: LanguageNoteContext): void
  /** Dismiss the note via its close button: remember choice, emit telemetry, restore focus. */
  dismiss(): void
  /** Record that the visitor followed the note's language link. */
  followLink(): void
}

/**
 * Framework-agnostic DOM controller for the language note shared by the website (`apps/cms`)
 * and 3D viewer (`apps/viewer`).
 *
 * Encapsulates `startLanguageNote` wiring, optional `data-preload` curtain observation,
 * `storage` and `pageshow` cross-tab dismissal sync, one-time `note_shown` tracking,
 * WCAG 2.2 SC 2.4.11 `focusin` clearance (`liftClearOfNote` + optional `stepNoteBelow`),
 * and dismiss/link-click handlers with fallback focus restoration.
 */
export function createLanguageNoteController(
  options: LanguageNoteControllerOptions,
): LanguageNoteController {
  const {
    win,
    getCard,
    fallbackFocusIds,
    curtainAttribute,
    allowStepBelow = false,
    ignoredFocusSelector = '.notch-shell',
    onOfferChange,
    onEvent,
  } = options
  const doc = options.doc ?? win.document!
  const nav = options.nav ?? win.navigator ?? {}

  const storage = () => safeStorage(() => win.localStorage)
  const trackerWin = () => win as unknown as TrackerWindow

  let context: { page: Locale; hasTwin: boolean; ready: boolean } = {
    page: options.initialContext.page,
    hasTwin: options.initialContext.hasTwin ?? true,
    ready: options.initialContext.ready ?? true,
  }
  let started = false
  let person = false
  let curtainGone = curtainAttribute === undefined
  let closed = false
  let counted = false
  let visibleOffer: Locale | null = null

  const emitTelemetry = (event: LanguageNoteEventName, offer: Locale) => {
    const params = { page_language: context.page, offered: offer }
    onEvent?.(event, params)
    trackerEvent(trackerWin(), event, params)
  }

  const keepClear = (event: LanguageNoteEvent) => {
    const note = getCard()
    const targetEl = hasBoundingRect<LanguageNoteElement>(event.target) ? event.target : null
    if (!note || !targetEl || note.contains(targetEl)) return
    if (ignoredFocusSelector && targetEl.closest?.(ignoredFocusSelector)) return
    if (allowStepBelow && note.style) {
      // Back to its own place first, so both rules below measure the note where it rests.
      // ⚠️ WITH NO TRANSITION ON THE MOVE. Under reduced motion base.css gives every element
      // `transition-duration: 0.01ms !important`, so a changed margin is a transition that has not
      // started when the next line measures: on 24 Nov 2026 the inline style read 61px, the
      // computed margin 0px, and the focused link was still under the note for that frame.
      note.style.transitionProperty = 'none'
      note.style.marginBlockStart = ''
    }
    const noteBox = note.getBoundingClientRect()
    const targetBox = targetEl.getBoundingClientRect()
    if (allowStepBelow && note.style) {
      const step = stepNoteBelow(noteBox, targetBox, win.scrollY, win.innerHeight)
      if (step !== 0) {
        note.style.marginBlockStart = `${Math.ceil(step)}px`
        return
      }
    }
    const lift = liftClearOfNote(noteBox, targetBox, win.innerHeight)
    if (lift !== 0) win.scrollBy({ top: lift, behavior: 'instant' })
  }

  const syncFocusin = createFocusinBinder(doc, keepClear)

  const recompute = () => {
    if (!started) return
    const offer = person ? offeredLanguage(context.page, nav.languages, nav.language) : null
    const nextOffer =
      offer !== null && context.hasTwin && context.ready && curtainGone && !closed ? offer : null
    const shown = nextOffer !== null

    syncFocusin(shown)

    if (nextOffer !== null && !counted) {
      counted = true
      emitTelemetry(LANGUAGE_NOTE_EVENTS.shown, nextOffer)
    }

    if (visibleOffer !== nextOffer) {
      visibleOffer = nextOffer
      onOfferChange(nextOffer)
    }
  }

  const start = (): (() => void) => {
    started = true

    const stopNote = startLanguageNote({
      webdriver: Boolean(nav.webdriver),
      storage,
      nav,
      win,
      doc,
      onPerson: () => {
        person = true
        recompute()
      },
      onChoice: () => {
        closed = true
        recompute()
      },
    })

    let observer: AttributeObserver | null = null
    if (curtainAttribute !== undefined) {
      if (!doc.documentElement.hasAttribute(curtainAttribute)) {
        curtainGone = true
      } else if (win.MutationObserver) {
        curtainGone = false
        observer = new win.MutationObserver(() => {
          if (doc.documentElement.hasAttribute(curtainAttribute)) return
          observer?.disconnect()
          observer = null
          curtainGone = true
          recompute()
        })
        observer.observe(doc.documentElement, {
          attributes: true,
          attributeFilter: [curtainAttribute],
        })
      }
    }

    const elsewhere = (event: LanguageNoteEvent) => {
      if (event.key === LANGUAGE_NOTE_STORAGE_KEY && hasLanguageChoice(storage())) {
        closed = true
        recompute()
      }
    }
    const restored = (event: LanguageNoteEvent) => {
      if (event.persisted && hasLanguageChoice(storage())) {
        closed = true
        recompute()
      }
    }
    win.addEventListener('storage', elsewhere)
    win.addEventListener('pageshow', restored)

    recompute()

    return () => {
      started = false
      stopNote()
      observer?.disconnect()
      observer = null
      win.removeEventListener('storage', elsewhere)
      win.removeEventListener('pageshow', restored)
      syncFocusin(false)
    }
  }

  return {
    start,
    sync(next) {
      context = {
        page: next.page,
        hasTwin: next.hasTwin ?? true,
        ready: next.ready ?? true,
      }
      recompute()
    },
    dismiss() {
      const offer = visibleOffer
      if (!offer) return
      rememberLanguageChoice(storage())
      emitTelemetry(LANGUAGE_NOTE_EVENTS.closed, offer)
      if (getCard()?.contains(doc.activeElement)) {
        focusFallbackLandmark(doc, fallbackFocusIds)
      }
      closed = true
      recompute()
    },
    followLink() {
      const offer = visibleOffer
      if (!offer) return
      rememberLanguageChoice(storage())
      emitTelemetry(LANGUAGE_NOTE_EVENTS.used, offer)
    },
  }
}
