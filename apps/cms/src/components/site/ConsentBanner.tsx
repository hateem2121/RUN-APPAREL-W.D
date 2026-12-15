'use client'

import {
  CONSENT_ANSWERED_EVENT,
  CONSENT_COPY,
  CONSENT_VISIBILITY_EVENT,
  type ConsentController,
  startConsentController,
} from '@run-apparel/shared'
import { useEffect, useRef, useState } from 'react'
import { IntentLink as Link } from './IntentLink'

/**
 * The cookie choice, on every page of the website.
 *
 * ⚠️ THIS IS WHAT REPLACED "NO COOKIES, SO NO BANNER". Until 2026-09-30 the site stored
 * nothing and asked nothing (`Analytics.tsx` has that account). The owner then asked for
 * Google Analytics and Apollo's visitor tracker, and both keep an identifier in the
 * browser, which is exactly what the law requires a choice for. The logic, lifecycle
 * controller, focus restoration, focus clearance and words all live in `packages/shared/src/`
 * (`consent.ts` and `consentController.ts`), because the garment pages (`apps/viewer`) are
 * the same origin and must behave identically.
 *
 * Renders nothing on the server and on first paint, so the page's HTML is the same for
 * everyone and a crawler never reads the question as the page's content.
 */
export function ConsentBanner({
  copy = CONSENT_COPY,
  privacyHref = '/privacy#cookies',
  label = copy.label,
}: {
  /** The Russian section passes its own words and /ru link (lib/i18n/chrome.ts). */
  copy?: { readonly [K in keyof typeof CONSENT_COPY]: string }
  privacyHref?: string
  label?: string
} = {}) {
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLDivElement>(null)
  const controller = useRef<ConsentController | null>(null)

  useEffect(() => {
    const next = startConsentController({
      win: window,
      doc: document,
      getCard: () => card.current,
      fallbackIds: ['main'],
      onOpenChange: setOpen,
      onAnswered: () => document.dispatchEvent(new Event(CONSENT_ANSWERED_EVENT)),
      onVisibilityChange: (visible) =>
        document.dispatchEvent(
          new CustomEvent(CONSENT_VISIBILITY_EVENT, { detail: { open: visible } }),
        ),
    })
    controller.current = next
    return () => {
      next.stop()
      controller.current = null
    }
  }, [])

  useEffect(() => controller.current?.onOpenRendered(open), [open])

  if (!open) return null

  return (
    <section className="consent" aria-label={label}>
      <div className="consent__card" ref={card} tabIndex={-1}>
        <p className="consent__text">
          {copy.text} <Link href={privacyHref}>{copy.more}</Link>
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
