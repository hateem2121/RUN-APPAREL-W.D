'use client'

import {
  attachSiteMenuBehavior,
  CONSENT_ANSWERED_EVENT,
  type CONSENT_COPY,
  type ConsentBannerController,
  createConsentBannerController,
  createLanguageNoteController,
  LANGUAGE_NOTE_WORDS,
  type LanguageNoteController,
  type Locale,
  SITE_MENU_ID,
} from '@run-apparel/shared'
import { type ReactNode, useEffect, useRef, useState } from 'react'

/**
 * Wires the shared popover menu behaviors (`closeMenuOnLeave`, `markMenuClosing`, and
 * `holdPageWhileOpen`) for the site menu element in a single effect.
 */
export function useSiteMenuEffects(menuId: string = SITE_MENU_ID): void {
  useEffect(() => attachSiteMenuBehavior(document, menuId), [menuId])
}

type LanguageNoteEventHandler = NonNullable<
  Parameters<typeof createLanguageNoteController>[0]['onEvent']
>

export interface LanguageNoteProps {
  /** Current page locale. */
  page: Locale
  /** Whether the current page has a twin in the other language. Defaults to `true`. */
  hasTwin?: boolean
  /** Whether the page/opening screen is ready to show the note. Defaults to `true`. */
  ready?: boolean
  /** Destination href for the page's twin in the other language. */
  twinHref: string
  /** Ordered landmark IDs to receive focus when the note is dismissed from the keyboard. */
  fallbackFocusIds: readonly string[]
  /** Optional `<html>` attribute that hides the note while present (e.g. `data-preload` in CMS). */
  curtainAttribute?: string
  /** Whether `focusin` clearance may step the note downward at the top of the page. */
  allowStepBelow?: boolean
  /** Optional extra telemetry callback (e.g. viewer's own `track` alongside `trackerEvent`). */
  onEvent?: LanguageNoteEventHandler
}

/**
 * Shared language note overlay ("this page is also in your language") rendered by both the
 * website (`apps/cms`) and 3D garment pages (`apps/viewer`).
 */
export function LanguageNote({
  page,
  hasTwin,
  ready,
  twinHref,
  fallbackFocusIds,
  curtainAttribute,
  allowStepBelow,
  onEvent,
}: LanguageNoteProps) {
  const [offer, setOffer] = useState<Locale | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const controller = useRef<LanguageNoteController | null>(null)
  const contextRef = useRef({ page, hasTwin, ready })
  contextRef.current = { page, hasTwin, ready }
  const onEventRef = useRef(onEvent)
  onEventRef.current = onEvent
  const mountConfigRef = useRef({ fallbackFocusIds, curtainAttribute, allowStepBelow })
  mountConfigRef.current = { fallbackFocusIds, curtainAttribute, allowStepBelow }

  useEffect(() => {
    const initial = contextRef.current
    const config = mountConfigRef.current
    const instance = createLanguageNoteController({
      win: window,
      getCard: () => card.current,
      initialContext: {
        page: initial.page,
        ...(initial.hasTwin !== undefined ? { hasTwin: initial.hasTwin } : {}),
        ...(initial.ready !== undefined ? { ready: initial.ready } : {}),
      },
      fallbackFocusIds: config.fallbackFocusIds,
      ...(config.curtainAttribute !== undefined
        ? { curtainAttribute: config.curtainAttribute }
        : {}),
      ...(config.allowStepBelow !== undefined ? { allowStepBelow: config.allowStepBelow } : {}),
      onOfferChange: setOffer,
      onEvent: (event, params) => {
        onEventRef.current?.(event, params)
      },
    })
    controller.current = instance
    const stop = instance.start()
    return () => {
      stop()
      controller.current = null
    }
  }, [])

  useEffect(() => {
    controller.current?.sync({
      page,
      ...(hasTwin !== undefined ? { hasTwin } : {}),
      ...(ready !== undefined ? { ready } : {}),
    })
  }, [page, hasTwin, ready])

  if (!offer) return null
  const words = LANGUAGE_NOTE_WORDS[offer]

  return (
    <section
      className="language-note"
      aria-label={words.label}
      lang={words.lang}
      translate="no"
      data-nosnippet=""
    >
      <div className="language-note__card" ref={card}>
        <p className="language-note__text">{words.text}</p>
        <a
          className="btn btn--ghost language-note__action"
          href={twinHref}
          hrefLang={words.lang}
          onClick={() => controller.current?.followLink()}
        >
          {words.action}
        </a>
        <button
          type="button"
          className="language-note__close"
          aria-label={words.close}
          onClick={() => controller.current?.dismiss()}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>
    </section>
  )
}

type ConsentCopy = { readonly [K in keyof typeof CONSENT_COPY]: string }

export interface ConsentBannerProps {
  /** Localised copy for the consent banner. */
  copy: ConsentCopy
  /** Accessible label for the `<section>` landmark. Defaults to `copy.label`. */
  label?: string
  /** Destination href for the privacy policy link. */
  privacyHref: string
  /** Optional custom renderer for the privacy link (e.g. CMS `IntentLink`). */
  renderPrivacyLink?: (props: { href: string; children: ReactNode }) => ReactNode
  /** Ordered landmark IDs to receive focus on dismissal when no reopen trigger is available. */
  fallbackFocusIds: readonly string[]
  /** Optional selector for focused elements exempt from consent overlay clearance. */
  ignoredFocusSelector?: string
  /** Optional callback invoked whenever the banner's open state changes. */
  onOpenChange?: (open: boolean) => void
}

/**
 * Shared cookie consent banner rendered by both the website (`apps/cms`) and 3D garment pages
 * (`apps/viewer`).
 */
export function ConsentBanner({
  copy,
  label = copy.label,
  privacyHref,
  renderPrivacyLink,
  fallbackFocusIds,
  ignoredFocusSelector,
  onOpenChange,
}: ConsentBannerProps) {
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const controller = useRef<ConsentBannerController | null>(null)
  const onOpenChangeRef = useRef(onOpenChange)
  onOpenChangeRef.current = onOpenChange
  const mountConfigRef = useRef({ fallbackFocusIds, ignoredFocusSelector })
  mountConfigRef.current = { fallbackFocusIds, ignoredFocusSelector }

  useEffect(() => {
    const config = mountConfigRef.current
    const instance = createConsentBannerController({
      win: window,
      getCard: () => card.current,
      fallbackFocusIds: config.fallbackFocusIds,
      ...(config.ignoredFocusSelector !== undefined
        ? { ignoredFocusSelector: config.ignoredFocusSelector }
        : {}),
      onOpenChange: (nextOpen) => {
        setOpen(nextOpen)
        onOpenChangeRef.current?.(nextOpen)
      },
      onAnswered: () => {
        document.dispatchEvent(new Event(CONSENT_ANSWERED_EVENT))
      },
    })
    controller.current = instance
    const stop = instance.start()
    return () => {
      stop()
      controller.current = null
    }
  }, [])

  useEffect(() => {
    if (open) controller.current?.focusCardIfReopened()
  }, [open])

  if (!open) return null

  return (
    <section className="consent" aria-label={label}>
      <div className="consent__card" ref={card} tabIndex={-1}>
        <p className="consent__text">
          {copy.text}{' '}
          {renderPrivacyLink ? (
            renderPrivacyLink({ href: privacyHref, children: copy.more })
          ) : (
            <a href={privacyHref}>{copy.more}</a>
          )}
        </p>
        <div className="consent__actions">
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => controller.current?.decline()}
          >
            {copy.decline}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => controller.current?.accept()}
          >
            {copy.accept}
          </button>
        </div>
      </div>
    </section>
  )
}
